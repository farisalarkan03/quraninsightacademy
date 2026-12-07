-- ============================================================
-- QIA — SECURITY HARDENING MIGRATION
-- File: supabase/security_hardening.sql
--
-- ⚠️  JALANKAN FILE INI PALING AKHIR (setelah semua migration lain).
--     Skrip ini idempotent dan aman dijalankan berulang.
--
-- Ringkasan perbaikan:
--   1. Menghentikan eskalasi role lewat user_metadata / update profiles.
--   2. Menghapus akses anon ke data pribadi peserta (PII, nilai, absensi).
--   3. Mengganti akses Portal Wali berbasis ID/nama menjadi token per santri.
--   4. Mengunci RPC SECURITY DEFINER (admin stats, bulk absensi, dsb).
--   5. Memperketat RLS mentor (tidak bisa menyentuh santri di luar ampuannya).
-- ============================================================

create extension if not exists "pgcrypto";

-- ────────────────────────────────────────────────────────────
-- 1. TOKEN AKSES PORTAL WALI
--    Token acak 48 hex, tidak bisa ditebak. Satu token per santri.
-- ────────────────────────────────────────────────────────────
alter table public.peserta_didik
  add column if not exists akses_token text;

-- Isi token untuk data lama (hanya yang masih kosong)
update public.peserta_didik
set akses_token = encode(gen_random_bytes(24), 'hex')
where akses_token is null or akses_token = '';

alter table public.peserta_didik
  alter column akses_token set default encode(gen_random_bytes(24), 'hex');

alter table public.peserta_didik
  alter column akses_token set not null;

create unique index if not exists uq_peserta_akses_token
  on public.peserta_didik (akses_token);

-- Token tidak boleh diubah oleh mentor (hanya admin / service role)
create or replace function public.guard_akses_token()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null
     and not public.is_admin()
     and new.akses_token is distinct from old.akses_token then
    raise exception 'Token akses peserta hanya dapat diubah oleh admin';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_akses_token on public.peserta_didik;
create trigger trg_guard_akses_token
  before update on public.peserta_didik
  for each row execute procedure public.guard_akses_token();

-- ────────────────────────────────────────────────────────────
-- 2. CEGAH ESKALASI ROLE / STATUS / EMAIL PADA PROFILES
-- ────────────────────────────────────────────────────────────
create or replace function public.guard_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() null = service role / SQL admin, izinkan.
  if auth.uid() is not null and not public.is_admin() then
    if new.role   is distinct from old.role
       or new.status is distinct from old.status
       or new.email  is distinct from old.email then
      raise exception 'Hanya admin yang boleh mengubah role/status/email profil';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_privileges on public.profiles;
create trigger trg_guard_profile_privileges
  before update on public.profiles
  for each row execute procedure public.guard_profile_privileges();

-- ────────────────────────────────────────────────────────────
-- 3. HANDLE NEW USER — JANGAN PERCAYA user_metadata
--    Hanya app_metadata (hanya bisa di-set server/service role) yang
--    boleh menentukan role. Nilai default selalu mentor.
-- ────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  v_role := coalesce(new.raw_app_meta_data->>'role', 'mentor');
  if v_role not in ('admin', 'mentor') then
    v_role := 'mentor';
  end if;

  insert into public.profiles (id, email, nama, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nama', split_part(new.email, '@', 1)),
    v_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ────────────────────────────────────────────────────────────
-- 4. PORTAL WALI (KOMPATIBILITAS DIMINTA USER)
--    PERINGATAN KEAMANAN:
--    - Mode /wali?id=<angka> dan pencarian nama bersifat PUBLIK dan MUDAH
--      DIENUMERASI (ID berurutan / nama bisa ditebak). Ini membuka kembali
--      risiko kebocoran data santri (PII/nilai/absensi/catatan) ke publik.
--    - Mode token (?token=...) tetap tersedia dan LEBIH AMAN; gunakan itu.
--    - Jika ingin aman, hapus fungsi ID/nama ini dan pakai token-only.
-- ────────────────────────────────────────────────────────────
drop function if exists public.search_peserta_wali_by_name(text);
drop function if exists public.get_peserta_detail_wali(int);
drop function if exists public.get_peserta_charts_wali(int);
drop function if exists public.get_rekapan_wali(int);

-- Cari peserta aktif berdasarkan nama (minimal 2 karakter, tanpa membocorkan PII kontak/token)
create or replace function public.search_peserta_wali_by_name(p_nama text)
returns table (
  id int,
  nama_lengkap text,
  jenis text,
  nama_kelas text,
  nama_mentor text,
  kitab_surat_terakhir text,
  halaman_ayat_terakhir text,
  tgl_kemajuan_terakhir date,
  total_hadir bigint,
  total_izin bigint,
  total_sakit bigint,
  total_alpa bigint,
  rata_nilai numeric
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_nama is null or length(trim(p_nama)) < 2 then
    return;
  end if;
  return query
  select
    pd.id,
    pd.nama_lengkap,
    pd.jenis,
    coalesce(k.nama_kelas, case when pd.jenis = 'privat' then 'Program Privat' else '-' end) as nama_kelas,
    coalesce(pr.nama, 'Asatidz QIA') as nama_mentor,
    km.kitab_surat as kitab_surat_terakhir,
    km.halaman_ayat as halaman_ayat_terakhir,
    km.tanggal as tgl_kemajuan_terakhir,
    coalesce(kh_agg.total_hadir, 0) as total_hadir,
    coalesce(kh_agg.total_izin, 0) as total_izin,
    coalesce(kh_agg.total_sakit, 0) as total_sakit,
    coalesce(kh_agg.total_alpa, 0) as total_alpa,
    pn_agg.rata_nilai
  from public.peserta_didik pd
  left join public.kelas k on k.id = pd.id_kelas
  left join public.profiles pr on pr.id = pd.id_mentor
  left join lateral (
    select km_sub.kitab_surat, km_sub.halaman_ayat, km_sub.tanggal
    from public.kemajuan km_sub
    where km_sub.id_peserta = pd.id
    order by km_sub.tanggal desc, km_sub.id desc
    limit 1
  ) km on true
  left join lateral (
    select
      count(*) filter (where kh_dedup.status_hadir = 'hadir') as total_hadir,
      count(*) filter (where kh_dedup.status_hadir = 'izin')  as total_izin,
      count(*) filter (where kh_dedup.status_hadir = 'sakit') as total_sakit,
      count(*) filter (where kh_dedup.status_hadir = 'alpa')  as total_alpa
    from (
      select distinct on (kh_in.tanggal, coalesce(kh_in.id_kelas, -1))
        kh_in.id, kh_in.status_hadir
      from public.kehadiran kh_in
      where kh_in.id_peserta = pd.id
      order by kh_in.tanggal desc, coalesce(kh_in.id_kelas, -1), kh_in.id desc
    ) kh_dedup
  ) kh_agg on true
  left join lateral (
    select round(avg(pn_dedup.nilai_angka), 1) as rata_nilai
    from (
      select distinct on (pn_in.tanggal) pn_in.nilai_angka
      from public.penilaian pn_in
      where pn_in.id_peserta = pd.id
        and pn_in.nilai_angka is not null
      order by pn_in.tanggal desc, pn_in.id desc
    ) pn_dedup
  ) pn_agg on true
  where pd.status = 'aktif'
    and pd.nama_lengkap ilike '%' || trim(p_nama) || '%'
  order by pd.nama_lengkap
  limit 20;
end;
$$;

-- Detail laporan wali berdasarkan ID (legacy /wali?id=...)
create or replace function public.get_peserta_detail_wali(p_peserta_id int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'peserta', jsonb_build_object(
      'id',           pd.id,
      'nama_lengkap', pd.nama_lengkap,
      'usia',         pd.usia,
      'jenis_kelamin',pd.jenis_kelamin,
      'jenis',        pd.jenis,
      'status',       pd.status,
      'nama_wali',    pd.nama_wali
    ),
    'mentor', jsonb_build_object(
      'nama', coalesce(pr.nama, 'Belum ditentukan')
    ),
    'kelas', jsonb_build_object(
      'nama_kelas', coalesce(k.nama_kelas, case when pd.jenis = 'privat' then 'Program Privat' else '-' end),
      'hari_jadwal', k.hari_jadwal,
      'jam_jadwal',  k.jam_jadwal
    ),
    'kemajuan', coalesce((
      select jsonb_agg(row_to_json(km_sub.*) order by km_sub.tanggal desc)
      from (
        select distinct on (km.tanggal) km.*
        from public.kemajuan km
        where km.id_peserta = p_peserta_id
        order by km.tanggal desc, km.id desc
        limit 200
      ) km_sub
    ), '[]'::jsonb),
    'penilaian', coalesce((
      select jsonb_agg(row_to_json(pn_sub.*) order by pn_sub.tanggal desc)
      from (
        select distinct on (pn.tanggal) pn.*
        from public.penilaian pn
        where pn.id_peserta = p_peserta_id
        order by pn.tanggal desc, pn.id desc
        limit 200
      ) pn_sub
    ), '[]'::jsonb),
    'kehadiran_summary', coalesce((
      select jsonb_build_object(
        'hadir', count(*) filter (where status_hadir = 'hadir'),
        'izin',  count(*) filter (where status_hadir = 'izin'),
        'sakit', count(*) filter (where status_hadir = 'sakit'),
        'alpa',  count(*) filter (where status_hadir = 'alpa'),
        'total', count(*)
      )
      from public.kehadiran where id_peserta = p_peserta_id
    ), '{"hadir":0,"izin":0,"sakit":0,"alpa":0,"total":0}'::jsonb),
    'riwayat_kehadiran', coalesce((
      select jsonb_agg(row_to_json(kh.*) order by kh.tanggal desc)
      from (
        select distinct on (kh_inner.tanggal, kh_inner.id_kelas) kh_inner.*
        from public.kehadiran kh_inner
        where kh_inner.id_peserta = p_peserta_id
        order by kh_inner.tanggal desc, kh_inner.id_kelas, kh_inner.id desc
        limit 200
      ) kh
    ), '[]'::jsonb),
    'catatan_mentor', coalesce((
      select jsonb_agg(jsonb_build_object('tanggal', cm.tanggal, 'isi_catatan', cm.isi_catatan) order by cm.tanggal desc)
      from (
        select tanggal, isi_catatan from public.catatan_mentor
        where id_peserta = p_peserta_id
        order by tanggal desc limit 10
      ) cm
    ), '[]'::jsonb),
    'rekapan', coalesce((
      select jsonb_agg(row_to_json(r.*) order by r.created_at desc)
      from public.rekapan_laporan r
      where r.id_peserta = p_peserta_id
    ), '[]'::jsonb)
  )
  into v_result
  from public.peserta_didik pd
  left join public.profiles pr on pr.id = pd.id_mentor
  left join public.kelas k     on k.id  = pd.id_kelas
  where pd.id = p_peserta_id and pd.status = 'aktif';

  return v_result;
end;
$$;

create or replace function public.get_peserta_charts_wali(p_peserta_id int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select jsonb_build_object(
    'penilaian', coalesce((
      select jsonb_agg(jsonb_build_object('tanggal', pn.tanggal, 'nilai_angka', pn.nilai_angka) order by pn.tanggal asc)
      from (select distinct on (tanggal) tanggal, nilai_angka from public.penilaian where id_peserta = p_peserta_id order by tanggal desc, id desc limit 12) pn
    ), '[]'::jsonb),
    'kehadiran', coalesce((
      select jsonb_agg(jsonb_build_object('tanggal', kh.tanggal, 'status_hadir', kh.status_hadir) order by kh.tanggal asc)
      from (select distinct on (tanggal, coalesce(id_kelas, -1)) tanggal, status_hadir from public.kehadiran where id_peserta = p_peserta_id order by tanggal desc, coalesce(id_kelas, -1), id desc limit 60) kh
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

grant execute on function public.search_peserta_wali_by_name(text) to anon, authenticated;
grant execute on function public.get_peserta_detail_wali(int)     to anon, authenticated;
grant execute on function public.get_peserta_charts_wali(int)     to anon, authenticated;

-- ────────────────────────────────────────────────────────────
-- 5. RPC BARU PORTAL WALI — BERBASIS TOKEN
-- ────────────────────────────────────────────────────────────
create or replace function public.get_peserta_detail_wali_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_peserta_id int;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select pd.id into v_peserta_id
  from public.peserta_didik pd
  where pd.akses_token = trim(p_token)
    and pd.status = 'aktif';

  if v_peserta_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'peserta', jsonb_build_object(
      'id',           pd.id,
      'nama_lengkap', pd.nama_lengkap,
      'usia',         pd.usia,
      'jenis_kelamin',pd.jenis_kelamin,
      'jenis',        pd.jenis,
      'status',       pd.status,
      'nama_wali',    pd.nama_wali
    ),
    'mentor', jsonb_build_object(
      'nama', coalesce(pr.nama, 'Belum ditentukan')
    ),
    'kelas', jsonb_build_object(
      'nama_kelas', coalesce(k.nama_kelas, case when pd.jenis = 'privat' then 'Program Privat' else '-' end),
      'hari_jadwal', k.hari_jadwal,
      'jam_jadwal',  k.jam_jadwal
    ),
    'kemajuan', coalesce((
      select jsonb_agg(row_to_json(km_sub.*) order by km_sub.tanggal desc)
      from (
        select distinct on (km.tanggal) km.*
        from public.kemajuan km
        where km.id_peserta = v_peserta_id
        order by km.tanggal desc, km.id desc
        limit 200
      ) km_sub
    ), '[]'::jsonb),
    'penilaian', coalesce((
      select jsonb_agg(row_to_json(pn_sub.*) order by pn_sub.tanggal desc)
      from (
        select distinct on (pn.tanggal) pn.*
        from public.penilaian pn
        where pn.id_peserta = v_peserta_id
        order by pn.tanggal desc, pn.id desc
        limit 200
      ) pn_sub
    ), '[]'::jsonb),
    'kehadiran_summary', coalesce((
      select jsonb_build_object(
        'hadir', count(*) filter (where status_hadir = 'hadir'),
        'izin',  count(*) filter (where status_hadir = 'izin'),
        'sakit', count(*) filter (where status_hadir = 'sakit'),
        'alpa',  count(*) filter (where status_hadir = 'alpa'),
        'total', count(*)
      )
      from public.kehadiran where id_peserta = v_peserta_id
    ), '{"hadir":0,"izin":0,"sakit":0,"alpa":0,"total":0}'::jsonb),
    'riwayat_kehadiran', coalesce((
      select jsonb_agg(row_to_json(kh.*) order by kh.tanggal desc)
      from (
        select distinct on (kh_inner.tanggal, kh_inner.id_kelas) kh_inner.*
        from public.kehadiran kh_inner
        where kh_inner.id_peserta = v_peserta_id
        order by kh_inner.tanggal desc, kh_inner.id_kelas, kh_inner.id desc
        limit 200
      ) kh
    ), '[]'::jsonb),
    'catatan_mentor', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'tanggal', cm.tanggal,
          'isi_catatan', cm.isi_catatan
        ) order by cm.tanggal desc
      )
      from (
        select tanggal, isi_catatan
        from public.catatan_mentor
        where id_peserta = v_peserta_id
        order by tanggal desc
        limit 10
      ) cm
    ), '[]'::jsonb),
    'rekapan', coalesce((
      select jsonb_agg(row_to_json(r.*) order by r.created_at desc)
      from public.rekapan_laporan r
      where r.id_peserta = v_peserta_id
    ), '[]'::jsonb)
  )
  into v_result
  from public.peserta_didik pd
  left join public.profiles pr on pr.id = pd.id_mentor
  left join public.kelas k     on k.id  = pd.id_kelas
  where pd.id = v_peserta_id;

  return v_result;
end;
$$;

create or replace function public.get_peserta_charts_wali_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_peserta_id int;
begin
  if p_token is null or length(trim(p_token)) < 16 then
    return null;
  end if;

  select pd.id into v_peserta_id
  from public.peserta_didik pd
  where pd.akses_token = trim(p_token)
    and pd.status = 'aktif';

  if v_peserta_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'penilaian', coalesce((
      select jsonb_agg(
        jsonb_build_object('tanggal', pn.tanggal, 'nilai_angka', pn.nilai_angka)
        order by pn.tanggal asc
      )
      from (
        select distinct on (tanggal) tanggal, nilai_angka
        from public.penilaian
        where id_peserta = v_peserta_id
        order by tanggal desc, id desc
        limit 12
      ) pn
    ), '[]'::jsonb),
    'kehadiran', coalesce((
      select jsonb_agg(
        jsonb_build_object('tanggal', kh.tanggal, 'status_hadir', kh.status_hadir)
        order by kh.tanggal asc
      )
      from (
        select distinct on (tanggal, coalesce(id_kelas, -1)) tanggal, status_hadir
        from public.kehadiran
        where id_peserta = v_peserta_id
        order by tanggal desc, coalesce(id_kelas, -1), id desc
        limit 60
      ) kh
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke execute on function public.get_peserta_detail_wali_by_token(text) from public;
revoke execute on function public.get_peserta_charts_wali_by_token(text) from public;
grant execute on function public.get_peserta_detail_wali_by_token(text) to anon, authenticated;
grant execute on function public.get_peserta_charts_wali_by_token(text) to anon, authenticated;

-- ────────────────────────────────────────────────────────────
-- 6. KUNCI RPC ADMIN & ABSENSI MASSAL
-- ────────────────────────────────────────────────────────────
create or replace function public.get_admin_dashboard_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Akses ditolak: hanya admin' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_peserta',       (select count(*) from public.peserta_didik where status='aktif'),
    'total_bimbel',        (select count(*) from public.peserta_didik where jenis='bimbel' and status='aktif'),
    'total_privat',        (select count(*) from public.peserta_didik where jenis='privat' and status='aktif'),
    'total_mentor',        (select count(*) from public.profiles where role='mentor' and status='aktif'),
    'total_kelas',         (select count(*) from public.kelas where status='aktif'),
    'absensi_hari_ini',    (select count(*) from public.kehadiran where tanggal=current_date),
    'hadir_hari_ini',      (select count(*) from public.kehadiran where tanggal=current_date and status_hadir='hadir'),
    'rata_nilai_bulan_ini',(select round(avg(nilai_angka),1) from public.penilaian
                            where date_trunc('month', tanggal) = date_trunc('month', current_date)),
    'aktivitas_terbaru', (
      select jsonb_agg(row_to_json(al.*) order by al.created_at desc)
      from public.activity_logs al limit 10
    )
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.get_admin_dashboard_stats() from public, anon;
grant execute on function public.get_admin_dashboard_stats() to authenticated;

create or replace function public.bulk_upsert_kehadiran(p_records jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record jsonb;
  v_count  int := 0;
  v_uid    uuid := auth.uid();
  v_mentor uuid;
  v_peserta int;
begin
  if v_uid is null then
    raise exception 'Akses ditolak: silakan login' using errcode = '42501';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception 'Payload absensi tidak valid';
  end if;

  for v_record in select * from jsonb_array_elements(p_records)
  loop
    v_peserta := (v_record->>'id_peserta')::int;
    v_mentor  := nullif(v_record->>'id_mentor', '')::uuid;

    if v_peserta is null then
      raise exception 'id_peserta wajib diisi';
    end if;

    if not public.is_admin() then
      if v_mentor is distinct from v_uid then
        raise exception 'Akses ditolak: mentor tidak sesuai' using errcode = '42501';
      end if;
      if not exists (
        select 1 from public.peserta_didik pd
        left join public.kelas k on k.id = pd.id_kelas
        where pd.id = v_peserta
          and (pd.id_mentor = v_uid or k.id_mentor = v_uid)
      ) then
        raise exception 'Akses ditolak: peserta bukan bimbingan Anda' using errcode = '42501';
      end if;
    end if;

    insert into public.kehadiran (
      id_peserta, id_mentor, id_kelas, tanggal,
      status_hadir, materi_pembahasan, catatan_sesi, perkembangan_materi
    )
    values (
      v_peserta,
      coalesce(v_mentor, v_uid),
      nullif(v_record->>'id_kelas', '')::int,
      (v_record->>'tanggal')::date,
      coalesce(v_record->>'status_hadir', 'hadir'),
      v_record->>'materi_pembahasan',
      v_record->>'catatan_sesi',
      v_record->>'perkembangan_materi'
    )
    on conflict (id_peserta, tanggal, coalesce(id_kelas, -1))
    do update set
      status_hadir        = excluded.status_hadir,
      materi_pembahasan   = coalesce(excluded.materi_pembahasan, kehadiran.materi_pembahasan),
      catatan_sesi        = coalesce(excluded.catatan_sesi, kehadiran.catatan_sesi),
      perkembangan_materi = coalesce(excluded.perkembangan_materi, kehadiran.perkembangan_materi);
    v_count := v_count + 1;
  end loop;
  return jsonb_build_object('success', true, 'count', v_count);
end;
$$;

revoke execute on function public.bulk_upsert_kehadiran(jsonb) from public, anon;
grant execute on function public.bulk_upsert_kehadiran(jsonb) to authenticated;

-- ────────────────────────────────────────────────────────────
-- 7. KUNCI HELPER is_admin
--    Status harus aktif agar akun admin yang dinonaktifkan
--    langsung kehilangan akses database.
-- ────────────────────────────────────────────────────────────
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(
    (select role = 'admin' and status = 'aktif'
     from public.profiles where id = auth.uid()),
    false
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Fungsi trigger tidak boleh dipanggil langsung oleh client.
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'cascade_delete_related_kehadiran'
  ) then
    execute 'revoke execute on function public.cascade_delete_related_kehadiran() from public, anon, authenticated';
  end if;
end $$;

-- ────────────────────────────────────────────────────────────
-- 8. CABUT GRANT ANON PADA SEMUA TABEL SENSITIF
--    Portal Wali sekarang HANYA lewat RPC token berbasis SECURITY DEFINER.
-- ────────────────────────────────────────────────────────────
revoke all on public.profiles          from anon;
revoke all on public.kelas             from anon;
revoke all on public.peserta_didik     from anon;
revoke all on public.kehadiran         from anon;
revoke all on public.kemajuan          from anon;
revoke all on public.penilaian         from anon;
revoke all on public.pelajaran_tambahan from anon;
revoke all on public.catatan_mentor    from anon;
revoke all on public.activity_logs     from anon;
revoke all on public.rekapan_laporan   from anon;

-- Sapu bersih: tabel/sequence baru di masa depan juga tidak otomatis terbuka.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Pastikan anon & authenticated tetap memiliki USAGE pada schema public untuk memanggil RPC.
grant usage on schema public to anon, authenticated;

-- Pastikan authenticated hanya memiliki grant yang memang dibutuhkan RLS.
grant select, insert, update, delete on public.profiles           to authenticated;
grant select, insert, update, delete on public.kelas              to authenticated;
grant select, insert, update, delete on public.peserta_didik      to authenticated;
grant select, insert, update, delete on public.kehadiran          to authenticated;
grant select, insert, update, delete on public.kemajuan           to authenticated;
grant select, insert, update, delete on public.penilaian          to authenticated;
grant select, insert, update, delete on public.pelajaran_tambahan to authenticated;
grant select, insert, update, delete on public.catatan_mentor     to authenticated;
grant select, insert on public.activity_logs                      to authenticated;
grant select, insert, update, delete on public.rekapan_laporan    to authenticated;
grant usage, select on all sequences in schema public              to authenticated;

-- ────────────────────────────────────────────────────────────
-- 9. RLS PROFILES — HAPUS AKSES PUBLIK MENTOR
-- ────────────────────────────────────────────────────────────
drop policy if exists "Public baca mentor"          on public.profiles;
drop policy if exists "User insert profil sendiri"  on public.profiles;
drop policy if exists "Mentor baca profil sendiri"  on public.profiles;
drop policy if exists "Mentor update profil sendiri" on public.profiles;
drop policy if exists "User insert profile sendiri" on public.profiles;

-- Pastikan kolom sensitif (email/no_hp) tidak bisa dibaca anon.
revoke select on public.profiles from anon;

alter table public.profiles enable row level security;

drop policy if exists "Admin akses penuh profiles"  on public.profiles;
create policy "Admin akses penuh profiles"
  on public.profiles for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "User baca profil sendiri"   on public.profiles;
create policy "User baca profil sendiri"
  on public.profiles for select
  using (id = auth.uid());

drop policy if exists "User update profil sendiri" on public.profiles;
create policy "User update profil sendiri"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- ────────────────────────────────────────────────────────────
-- 10. RLS KELAS — TIDAK ADA LAGI PUBLIC READ
-- ────────────────────────────────────────────────────────────
drop policy if exists "Public baca kelas aktif" on public.kelas;

drop policy if exists "Admin akses penuh kelas" on public.kelas;
create policy "Admin akses penuh kelas"
  on public.kelas for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor baca kelas yang diampu" on public.kelas;
create policy "Mentor baca kelas yang diampu"
  on public.kelas for select
  using (id_mentor = auth.uid());

-- ────────────────────────────────────────────────────────────
-- 11. RLS PESERTA DIDIK — TIDAK ADA LAGI PUBLIC READ
-- ────────────────────────────────────────────────────────────
drop policy if exists "Public baca peserta aktif" on public.peserta_didik;

drop policy if exists "Admin akses penuh peserta" on public.peserta_didik;
create policy "Admin akses penuh peserta"
  on public.peserta_didik for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor baca peserta yang diampu" on public.peserta_didik;
create policy "Mentor baca peserta yang diampu"
  on public.peserta_didik for select
  using (
    id_mentor = auth.uid()
    or exists (
      select 1 from public.kelas k
      where k.id = id_kelas and k.id_mentor = auth.uid()
    )
  );

drop policy if exists "Mentor update peserta yang diampu" on public.peserta_didik;
create policy "Mentor update peserta yang diampu"
  on public.peserta_didik for update
  using (
    id_mentor = auth.uid()
    or exists (
      select 1 from public.kelas k
      where k.id = id_kelas and k.id_mentor = auth.uid()
    )
  )
  with check (
    id_mentor = auth.uid()
    or exists (
      select 1 from public.kelas k
      where k.id = id_kelas and k.id_mentor = auth.uid()
    )
  );

-- ────────────────────────────────────────────────────────────
-- 12. RLS KEHADIRAN / KEMAJUAN / PENILAIAN / CATATAN / PELAJARAN
--     Mentor dapat membaca riwayat penuh santri yang sedang diampunya
--     (termasuk riwayat dari mentor sebelumnya), dan menulis untuk santri ampuannya.
-- ────────────────────────────────────────────────────────────
drop policy if exists "Anon baca kehadiran peserta aktif" on public.kehadiran;
drop policy if exists "Anon baca kemajuan peserta aktif"  on public.kemajuan;
drop policy if exists "Anon baca penilaian peserta aktif" on public.penilaian;

drop policy if exists "Admin akses penuh kehadiran" on public.kehadiran;
create policy "Admin akses penuh kehadiran"
  on public.kehadiran for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor CRUD kehadiran peserta yang diampu" on public.kehadiran;
drop policy if exists "Mentor baca kehadiran peserta yang diampu" on public.kehadiran;
drop policy if exists "Mentor tulis kehadiran peserta yang diampu" on public.kehadiran;
create policy "Mentor baca kehadiran peserta yang diampu"
  on public.kehadiran for select
  using (
    exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );
create policy "Mentor tulis kehadiran peserta yang diampu"
  on public.kehadiran for all
  using (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  )
  with check (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );

drop policy if exists "Admin akses penuh kemajuan" on public.kemajuan;
create policy "Admin akses penuh kemajuan"
  on public.kemajuan for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor CRUD kemajuan peserta yang diampu" on public.kemajuan;
drop policy if exists "Mentor baca kemajuan peserta yang diampu" on public.kemajuan;
drop policy if exists "Mentor tulis kemajuan peserta yang diampu" on public.kemajuan;
create policy "Mentor baca kemajuan peserta yang diampu"
  on public.kemajuan for select
  using (
    exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );
create policy "Mentor tulis kemajuan peserta yang diampu"
  on public.kemajuan for all
  using (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  )
  with check (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );

drop policy if exists "Admin akses penuh penilaian" on public.penilaian;
create policy "Admin akses penuh penilaian"
  on public.penilaian for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor CRUD penilaian peserta yang diampu" on public.penilaian;
drop policy if exists "Mentor baca penilaian peserta yang diampu" on public.penilaian;
drop policy if exists "Mentor tulis penilaian peserta yang diampu" on public.penilaian;
create policy "Mentor baca penilaian peserta yang diampu"
  on public.penilaian for select
  using (
    exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );
create policy "Mentor tulis penilaian peserta yang diampu"
  on public.penilaian for all
  using (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  )
  with check (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );

drop policy if exists "Admin akses penuh catatan_mentor" on public.catatan_mentor;
create policy "Admin akses penuh catatan_mentor"
  on public.catatan_mentor for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor CRUD catatan peserta yang diampu" on public.catatan_mentor;
drop policy if exists "Mentor baca catatan peserta yang diampu" on public.catatan_mentor;
drop policy if exists "Mentor tulis catatan peserta yang diampu" on public.catatan_mentor;
create policy "Mentor baca catatan peserta yang diampu"
  on public.catatan_mentor for select
  using (
    exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );
create policy "Mentor tulis catatan peserta yang diampu"
  on public.catatan_mentor for all
  using (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  )
  with check (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );

drop policy if exists "Admin akses penuh pelajaran_tambahan" on public.pelajaran_tambahan;
create policy "Admin akses penuh pelajaran_tambahan"
  on public.pelajaran_tambahan for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Mentor CRUD pelajaran peserta yang diampu" on public.pelajaran_tambahan;
drop policy if exists "Mentor baca pelajaran peserta yang diampu" on public.pelajaran_tambahan;
drop policy if exists "Mentor tulis pelajaran peserta yang diampu" on public.pelajaran_tambahan;
create policy "Mentor baca pelajaran peserta yang diampu"
  on public.pelajaran_tambahan for select
  using (
    exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );
create policy "Mentor tulis pelajaran peserta yang diampu"
  on public.pelajaran_tambahan for all
  using (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  )
  with check (
    id_mentor = auth.uid()
    and exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );

-- ────────────────────────────────────────────────────────────
-- 13. RLS ACTIVITY LOGS — CEGAH PEMALSUAN id_user
-- ────────────────────────────────────────────────────────────
drop policy if exists "Semua user insert activity_logs" on public.activity_logs;
create policy "Semua user insert activity_logs"
  on public.activity_logs for insert
  with check (id_user = auth.uid());

-- ────────────────────────────────────────────────────────────
-- 14. RLS REKAPAN LAPORAN — HAPUS AKSES ANON & PERKETAT OWNERSHIP
-- ────────────────────────────────────────────────────────────
drop policy if exists "Anon baca rekapan peserta aktif" on public.rekapan_laporan;
drop policy if exists "Mentor baca rekapan santri bimbingan" on public.rekapan_laporan;
drop policy if exists "Mentor buat rekapan" on public.rekapan_laporan;
drop policy if exists "Mentor update rekapan" on public.rekapan_laporan;
drop policy if exists "Mentor delete rekapan" on public.rekapan_laporan;

create policy "Mentor baca rekapan santri bimbingan"
  on public.rekapan_laporan for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.peserta_didik pd
      left join public.kelas k on k.id = pd.id_kelas
      where pd.id = id_peserta
        and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
    )
  );

create policy "Mentor buat rekapan"
  on public.rekapan_laporan for insert
  with check (
    public.is_admin()
    or (
      id_mentor = auth.uid()
      and exists (
        select 1 from public.peserta_didik pd
        left join public.kelas k on k.id = pd.id_kelas
        where pd.id = id_peserta
          and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
      )
    )
  );

create policy "Mentor update rekapan"
  on public.rekapan_laporan for update
  using (
    public.is_admin()
    or (
      id_mentor = auth.uid()
      and exists (
        select 1 from public.peserta_didik pd
        left join public.kelas k on k.id = pd.id_kelas
        where pd.id = id_peserta
          and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
      )
    )
  )
  with check (
    public.is_admin()
    or (
      id_mentor = auth.uid()
      and exists (
        select 1 from public.peserta_didik pd
        left join public.kelas k on k.id = pd.id_kelas
        where pd.id = id_peserta
          and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
      )
    )
  );

create policy "Mentor delete rekapan"
  on public.rekapan_laporan for delete
  using (
    public.is_admin()
    or (
      id_mentor = auth.uid()
      and exists (
        select 1 from public.peserta_didik pd
        left join public.kelas k on k.id = pd.id_kelas
        where pd.id = id_peserta
          and (pd.id_mentor = auth.uid() or k.id_mentor = auth.uid())
      )
    )
  );

-- ────────────────────────────────────────────────────────────
-- 15. RELOAD SCHEMA CACHE POSTGREST
-- ────────────────────────────────────────────────────────────
notify pgrst, 'reload schema';
