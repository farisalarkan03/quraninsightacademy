// ============================================================
// QIA — Public Runtime Config (Cloudflare Pages Function)
// File: functions/api/public-config.js
//
// Mengirimkan URL & publishable anon key Supabase ke browser saat
// variabel VITE_SUPABASE_* belum ter-inject pada waktu build Vite
// (misal variabel baru ditambahkan di Cloudflare Pages Settings).
// TIDAK PERNAH membaca atau mengekspos SUPABASE_SERVICE_ROLE_KEY.
// ============================================================

function json(body, status = 200, cacheControl = 'public, max-age=60') {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  })
}

function isServiceRoleJwt(token) {
  try {
    const parts = String(token || '').split('.')
    if (parts.length !== 3) return false
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    const payload = JSON.parse(atob(padded))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

function isValidHttpsUrl(raw) {
  try {
    const u = new URL(raw)
    return u.protocol === 'https:'
  } catch {
    return false
  }
}

function cleanEnv(val) {
  return String(val || '').trim().replace(/^['"]+|['"]+$/g, '').trim()
}

export async function onRequest(context) {
  const { request, env } = context

  if (request.method !== 'GET') {
    return json({ error: 'Metode tidak diizinkan.' }, 405, 'no-store')
  }

  const rawUrl = cleanEnv(
    env.VITE_SUPABASE_URL || env.SUPABASE_URL || env.PUBLIC_SUPABASE_URL
  )
  const rawAnon = cleanEnv(
    env.VITE_SUPABASE_ANON_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.PUBLIC_SUPABASE_ANON_KEY
  )

  const supabaseUrl = isValidHttpsUrl(rawUrl) ? rawUrl : ''
  const serviceRole = cleanEnv(env.SUPABASE_SERVICE_ROLE_KEY)

  // Pastikan key yang dikirim BUKAN service_role key
  const isForbiddenKey =
    !rawAnon ||
    (serviceRole && rawAnon === serviceRole) ||
    isServiceRoleJwt(rawAnon)

  const supabaseAnonKey = isForbiddenKey ? '' : rawAnon
  const configured = Boolean(supabaseUrl && supabaseAnonKey)

  return json(
    {
      configured,
      hasUrl: Boolean(supabaseUrl),
      hasAnonKey: Boolean(supabaseAnonKey),
      supabaseUrl: configured ? supabaseUrl : '',
      supabaseAnonKey: configured ? supabaseAnonKey : '',
    },
    200,
    configured ? 'public, max-age=60' : 'no-store'
  )
}
