-- ============================================================
-- QIA — MIGRASI FITUR PEMBAYARAN & PAKET PRIVAT
-- File: supabase/add_fitur_pembayaran.sql
--
-- Jalankan di Supabase SQL Editor.
-- Idempotent & aman dijalankan berulang.
-- Hanya Administrator (public.is_admin()) yang dapat membaca
-- dan mengelola tabel public.pembayaran.
-- ============================================================

-- 1. Tambah kolom paket & skema pembayaran di peserta_didik
alter table public.peserta_didik
  add column if not exists paket_privat text,
  add column if not exists bayar_di_awal boolean not null default false,
  add column if not exists siklus_mulai date default current_date;

-- 2. Tabel Pembayaran (Khusus Admin)
create table if not exists public.pembayaran (
  id                  serial primary key,
  id_peserta          int not null references public.peserta_didik(id) on delete cascade,
  nomor_invoice       text unique,
  paket_kode          text not null,
  paket_nama          text not null,
  kuota_pertemuan     int not null default 4,
  jumlah_peserta      int not null default 1,
  nominal             numeric(12,2) not null default 0,
  tipe_pembayaran     text not null default 'siklus' check (tipe_pembayaran in ('awal','siklus')),
  status              text not null default 'belum_lunas' check (status in ('belum_lunas','lunas')),
  periode_bulan       text,
  pertemuan_terpakai  int default 0,
  tanggal_bayar       timestamptz,
  tanggal_jatuh_tempo date,
  catatan             text,
  created_at          timestamptz default now(),
  updated_at          timestamptz default now()
);

create index if not exists idx_pembayaran_peserta on public.pembayaran (id_peserta);
create index if not exists idx_pembayaran_status on public.pembayaran (status);

-- 3. Aktifkan RLS — HANYA ADMIN yang bisa mengakses data pembayaran
alter table public.pembayaran enable row level security;

drop policy if exists "pembayaran_admin_only" on public.pembayaran;
create policy "pembayaran_admin_only"
  on public.pembayaran for all
  using (public.is_admin())
  with check (public.is_admin());
