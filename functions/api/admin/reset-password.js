// ============================================================
// QIA — Reset Password Mentor (Cloudflare Pages Function)
// File: functions/api/admin/reset-password.js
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function onRequestPost(context) {
  const { request, data } = context
  const admin = data.admin

  let payload
  try {
    payload = await request.json()
  } catch (e) {
    return json({ error: 'Payload tidak valid.' }, 400)
  }

  const userId = String(payload?.userId || '').trim()
  const newPassword = String(payload?.newPassword || '')

  if (!UUID_RE.test(userId)) {
    return json({ error: 'ID pengguna tidak valid.' }, 400)
  }
  if (newPassword.length < 8) {
    return json({ error: 'Password minimal 8 karakter.' }, 400)
  }

  try {
    // Pastikan target benar-benar mentor, bukan akun admin lain.
    const { data: target, error: targetErr } = await admin
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single()

    if (targetErr || !target || target.role !== 'mentor') {
      return json({ error: 'Pengguna bukan mentor yang dapat direset.' }, 404)
    }

    const { error } = await admin.auth.admin.updateUserById(userId, { password: newPassword })
    if (error) {
      return json({ error: 'Gagal mengubah password mentor.' }, 400)
    }

    return json({ success: true })
  } catch (e) {
    return json({ error: 'Terjadi kesalahan pada server.' }, 500)
  }
}
