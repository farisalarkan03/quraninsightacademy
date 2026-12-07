// ============================================================
// QIA — Buat Akun Mentor (Cloudflare Pages Function)
// File: functions/api/admin/create-mentor.js
//
// Dipanggil oleh panel admin. Middleware sudah memastikan pemanggil
// adalah admin aktif dan menyediakan Supabase client service-role.
// ============================================================

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function onRequestPost(context) {
  const { request, data } = context
  const admin = data.admin

  let payload
  try {
    payload = await request.json()
  } catch (e) {
    return json({ error: 'Payload tidak valid.' }, 400)
  }

  const email = String(payload?.email || '').trim().toLowerCase()
  const password = String(payload?.password || '')
  const nama = String(payload?.nama || '').trim()
  const noHp = String(payload?.no_hp || '').trim()
  const jenisMentor = ['bimbel', 'privat', 'keduanya'].includes(payload?.jenis_mentor)
    ? payload.jenis_mentor
    : 'keduanya'

  if (!EMAIL_RE.test(email)) {
    return json({ error: 'Format email tidak valid.' }, 400)
  }
  if (password.length < 8) {
    return json({ error: 'Password minimal 8 karakter.' }, 400)
  }
  if (!nama) {
    return json({ error: 'Nama mentor wajib diisi.' }, 400)
  }

  try {
    const { data: created, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { nama },
      // Role hanya boleh ditentukan lewat app_metadata (server-side).
      app_metadata: { role: 'mentor' },
    })

    if (authErr || !created?.user) {
      const msg = authErr?.message?.includes('already')
        ? 'Email sudah terdaftar.'
        : 'Gagal membuat akun mentor.'
      return json({ error: msg }, 400)
    }

    const userId = created.user.id

    const { data: profile, error: profileErr } = await admin
      .from('profiles')
      .upsert({
        id: userId,
        email,
        nama,
        no_hp: noHp || null,
        jenis_mentor: jenisMentor,
        role: 'mentor',
        status: 'aktif',
      }, { onConflict: 'id' })
      .select()
      .single()

    if (profileErr) {
      // Hindari akun auth yatim bila penyimpanan profil gagal.
      await admin.auth.admin.deleteUser(userId).catch(() => {})
      return json({ error: 'Gagal menyimpan profil mentor.' }, 500)
    }

    return json({ success: true, profile })
  } catch (e) {
    return json({ error: 'Terjadi kesalahan pada server.' }, 500)
  }
}
