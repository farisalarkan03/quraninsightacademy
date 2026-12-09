// ============================================================
// QIA — Middleware Admin (Cloudflare Pages Functions)
// File: functions/api/admin/_middleware.js
//
// Memverifikasi JWT Supabase dan memastikan pemanggil ber-role admin.
// Service-role key HANYA dibaca dari environment server (Pages secret),
// tidak pernah dikirim ke browser.
// ============================================================

import { createClient } from '@supabase/supabase-js'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function cleanEnv(val) {
  return String(val || '').trim().replace(/^['"]+|['"]+$/g, '').trim()
}

export async function onRequest(context) {
  const { request, env, next } = context

  if (request.method !== 'POST') {
    return json({ error: 'Metode tidak diizinkan.' }, 405)
  }

  const authHeader = request.headers.get('Authorization') || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
  if (!token) {
    return json({ error: 'Sesi tidak ditemukan. Silakan login ulang.' }, 401)
  }

  const supabaseUrl = cleanEnv(
    env.SUPABASE_URL || env.VITE_SUPABASE_URL || env.PUBLIC_SUPABASE_URL
  )
  const serviceRoleKey = cleanEnv(env.SUPABASE_SERVICE_ROLE_KEY)

  if (!supabaseUrl || !serviceRoleKey) {
    const missing = []
    if (!supabaseUrl) missing.push('SUPABASE_URL')
    if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY')
    return json(
      {
        error: `Server admin belum dikonfigurasi (${missing.join(' & ')} belum diatur di Environment Variables Cloudflare Pages).`,
      },
      500
    )
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  let user
  try {
    const { data, error } = await admin.auth.getUser(token)
    if (error || !data?.user) {
      return json({ error: 'Sesi tidak valid atau sudah kedaluwarsa.' }, 401)
    }
    user = data.user
  } catch (e) {
    return json({ error: 'Gagal memverifikasi sesi.' }, 401)
  }

  const { data: profile, error: profileErr } = await admin
    .from('profiles')
    .select('role, status')
    .eq('id', user.id)
    .single()

  if (profileErr || !profile || profile.role !== 'admin' || profile.status !== 'aktif') {
    return json({ error: 'Akses ditolak: akun ini bukan administrator aktif.' }, 403)
  }

  context.data.admin = admin
  context.data.adminUser = user
  return next()
}
