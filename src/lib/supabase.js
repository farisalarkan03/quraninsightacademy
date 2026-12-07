// ============================================================
// QIA — Supabase Client & API Services
// src/lib/supabase.js
// ============================================================

import { createClient } from '@supabase/supabase-js'

function cleanEnvValue(val) {
  return String(val || '').trim().replace(/^['"]+|['"]+$/g, '').trim()
}

// Konfigurasi Supabase — mendukung build-time VITE_* maupun runtime /api/public-config
let SUPABASE_URL  = cleanEnvValue(import.meta.env.VITE_SUPABASE_URL)
let SUPABASE_ANON = cleanEnvValue(import.meta.env.VITE_SUPABASE_ANON_KEY)

function createSupabaseClient(url, anonKey) {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    }
  })
}

export let isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON)

export let supabase = isConfigured
  ? createSupabaseClient(SUPABASE_URL, SUPABASE_ANON)
  : null

let _configInitPromise = null

export async function ensureSupabase() {
  if (supabase) return supabase
  if (_configInitPromise) return _configInitPromise

  _configInitPromise = (async () => {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 5000)
      try {
        const res = await fetch('/api/public-config', {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          signal: controller.signal,
        })
        if (res.ok) {
          const cfg = await res.json()
          if (cfg?.configured && cfg?.supabaseUrl && cfg?.supabaseAnonKey) {
            SUPABASE_URL = cfg.supabaseUrl
            SUPABASE_ANON = cfg.supabaseAnonKey
            supabase = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON)
            isConfigured = true
            return supabase
          }
        }
      } finally {
        clearTimeout(timer)
      }
    } catch (e) {
      // Abaikan bila endpoint runtime tidak tersedia (mis. dev server lokal)
    } finally {
      if (!supabase) _configInitPromise = null
    }

    if (!supabase) {
      console.error(
        'Konfigurasi Supabase belum lengkap. Set VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY ' +
        'di environment Cloudflare Pages / file .env.local.'
      )
    }
    return supabase
  })()

  return _configInitPromise
}

function isLocalDemoAllowed() {
  try {
    if (localStorage.getItem('qia_mock_peserta')) return true
    const host = typeof window !== 'undefined' ? window.location.hostname : ''
    return host === 'localhost' || host === '127.0.0.1'
  } catch (e) {
    return false
  }
}

// ────────────────────────────────────────────────────────────
// SERVER-SIDE ADMIN API
// Operasi istimewa (buat user, reset password) TIDAK boleh memakai
// service-role key di browser. Endpoint Cloudflare Pages Functions
// memverifikasi JWT admin lalu memakai secret server-side.
// ────────────────────────────────────────────────────────────
async function callAdminApi(path, payload) {
  const session = await authService.getSession()
  if (!session?.access_token) {
    throw new Error('Sesi login tidak valid. Silakan login ulang.')
  }

  let res
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(payload),
    })
  } catch (e) {
    throw new Error('Tidak dapat menghubungi server admin. Pastikan situs di-deploy di Cloudflare Pages.')
  }

  let body = null
  try { body = await res.json() } catch (e) { /* ignore */ }

  if (!res.ok) {
    throw new Error(body?.error || `Operasi admin gagal (HTTP ${res.status}).`)
  }
  return body
}


// ────────────────────────────────────────────────────────────
// DEMO MOCK STORE (Untuk pengujian & fallback saat offline / belum konek Supabase)
// ────────────────────────────────────────────────────────────

// ── Production Mode: No demo data. All data comes from Supabase. ──
const DEMO_PROFILES = [
  { id: 'admin-prod', nama: 'Administrator QIA', email: 'portalqia@gmail.com', role: 'admin', jenis_mentor: null, no_hp: '', status: 'aktif' }
]

const DEMO_KELAS      = []
const DEMO_PESERTA    = []
const DEMO_KEMAJUAN   = []
const DEMO_PENILAIAN  = []
const DEMO_KEHADIRAN  = []

function getLocalStore(key, defaultVal) {
  try {
    const raw = localStorage.getItem('qia_mock_' + key)
    if (raw) return JSON.parse(raw)
  } catch (e) { /* ignore */ }
  return defaultVal
}

function setLocalStore(key, val) {
  try {
    localStorage.setItem('qia_mock_' + key, JSON.stringify(val))
  } catch (e) { /* ignore */ }
}

// ────────────────────────────────────────────────────────────
// AUTH SERVICES
// ────────────────────────────────────────────────────────────

export const authService = {
  async login(email, password) {
    await ensureSupabase()
    if (!supabase) throw new Error('Koneksi database belum dikonfigurasi pada server.')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  },

  async logout() {
    localStorage.removeItem('qia_demo_session')
    try { if (supabase) await supabase.auth.signOut() } catch(e) {}
  },

  async getSession() {
    await ensureSupabase()
    if (!supabase) return null
    try {
      const { data: { session } } = await supabase.auth.getSession()
      return session || null
    } catch (e) {
      return null
    }
  },

  async getProfile() {
    await ensureSupabase()
    if (!supabase) return null
    const session = await this.getSession()
    if (!session?.user?.id) return null
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single()
      if (!error && data) return data
    } catch(e) {}
    return null
  },

  onAuthStateChange(callback) {
    if (!supabase) return { data: { subscription: { unsubscribe() {} } } }
    return supabase.auth.onAuthStateChange(callback)
  },
}

// ────────────────────────────────────────────────────────────
// ADMIN SERVICES
// ────────────────────────────────────────────────────────────

export const adminService = {
  async getDashboardStats() {
    if (isConfigured) {
      try {
        const { data, error } = await supabase.rpc('get_admin_dashboard_stats')
        if (!error && data) {
          return {
            ...data,
            total_santri_aktif: data.total_peserta,
            total_santri_bimbel: data.total_bimbel,
            total_santri_privat: data.total_privat,
            total_mentor_aktif: data.total_mentor,
            total_kelas_aktif: data.total_kelas,
          }
        }
      } catch(e) {}
    }
    const peserta = await this.getPesertaDidik()
    const mentors = await this.getMentors()
    const kelas   = await this.getKelas()
    const totalPeserta = peserta.filter(p => p.status === 'aktif').length
    const totalBimbel  = peserta.filter(p => p.jenis === 'bimbel' && p.status === 'aktif').length
    const totalPrivat  = peserta.filter(p => p.jenis === 'privat' && p.status === 'aktif').length
    const totalMentor  = mentors.filter(m => m.status === 'aktif').length
    const totalKelas   = kelas.filter(k => k.status === 'aktif').length
    return {
      total_peserta: totalPeserta,
      total_bimbel: totalBimbel,
      total_privat: totalPrivat,
      total_mentor: totalMentor,
      total_kelas: totalKelas,
      hadir_hari_ini: 0,
      absensi_hari_ini: 0,
      rata_nilai_bulan_ini: 0,
      aktivitas_terbaru: [],
      // Alias
      total_santri_aktif: totalPeserta,
      total_santri_bimbel: totalBimbel,
      total_santri_privat: totalPrivat,
      total_mentor_aktif: totalMentor,
      total_kelas_aktif: totalKelas,
      persentase_kehadiran_bulan_ini: 100
    }
  },

  async getMentors(filter = {}) {
    if (isConfigured) {
      try {
        let q = supabase.from('profiles').select('*').eq('role', 'mentor').order('nama')
        if (filter.status) q = q.eq('status', filter.status)
        if (filter.jenis)  q = q.eq('jenis_mentor', filter.jenis)
        const { data, error } = await q
        if (!error && data) return data
      } catch(e) {}
    }
    const list = getLocalStore('profiles', DEMO_PROFILES).filter(p => p.role === 'mentor')
    return filter.jenis ? list.filter(m => m.jenis_mentor === filter.jenis || m.jenis_mentor === 'keduanya') : list
  },

  async createMentor(email, password, profile) {
    // Pembuatan akun auth hanya dapat dilakukan di server (service role).
    // Endpoint memverifikasi bahwa pemanggil benar-benar admin.
    return callAdminApi('/api/admin/create-mentor', {
      email,
      password,
      nama: profile?.nama || '',
      no_hp: profile?.no_hp || '',
      jenis_mentor: profile?.jenis_mentor || 'keduanya',
    })
  },

  async updateMentor(id, updates) {
    const { data, error } = await supabase.from('profiles').update(updates).eq('id', id).select().single()
    if (error) throw new Error('Gagal update mentor: ' + error.message)
    return data
  },

  async resetMentorPassword(userId, newPassword) {
    return callAdminApi('/api/admin/reset-password', {
      userId,
      newPassword,
    })
  },

  async getKelas(filter = {}) {
    if (isConfigured) {
      try {
        let q = supabase.from('kelas').select('*, mentor:profiles(id, nama, email, jenis_mentor)').order('nama_kelas')
        if (filter.status)    q = q.eq('status', filter.status)
        if (filter.id_mentor) q = q.eq('id_mentor', filter.id_mentor)
        const { data, error } = await q
        if (!error && data) return data
      } catch(e) {}
    }
    const kelasList = getLocalStore('kelas', DEMO_KELAS)
    const mentorList = getLocalStore('profiles', DEMO_PROFILES)
    return kelasList.map(k => ({
      ...k,
      mentor: mentorList.find(m => m.id === k.id_mentor) || { nama: 'Asatidz' }
    }))
  },

  async createKelas(kelasData) {
    const { data, error } = await supabase.from('kelas').insert(kelasData).select().single()
    if (error) throw new Error('Gagal membuat kelas: ' + error.message)
    return data
  },

  async updateKelas(id, updates) {
    const { data, error } = await supabase.from('kelas').update(updates).eq('id', id).select().single()
    if (error) throw new Error('Gagal update kelas: ' + error.message)
    return data
  },

  async deleteKelas(id) {
    const { error } = await supabase.from('kelas').delete().eq('id', id)
    if (error) throw new Error('Gagal hapus kelas: ' + error.message)
  },

  async getPesertaDidik(filter = {}) {
    if (isConfigured) {
      try {
        let q = supabase.from('peserta_didik').select('*, mentor:profiles(id, nama), kelas(id, nama_kelas)').order('nama_lengkap')
        if (filter.jenis)     q = q.eq('jenis', filter.jenis)
        if (filter.id_kelas)  q = q.eq('id_kelas', filter.id_kelas)
        if (filter.id_mentor) q = q.eq('id_mentor', filter.id_mentor)
        if (filter.status)    q = q.eq('status', filter.status)
        const { data, error } = await q
        if (!error && data) return data
      } catch(e) {}
    }
    const list = getLocalStore('peserta', DEMO_PESERTA)
    const kelas = getLocalStore('kelas', DEMO_KELAS)
    const mentors = getLocalStore('profiles', DEMO_PROFILES)
    return list.map(p => ({
      ...p,
      kelas: kelas.find(k => k.id === p.id_kelas) || null,
      mentor: mentors.find(m => m.id === p.id_mentor) || null
    }))
  },

  async createPeserta(pesertaData) {
    const { data, error } = await supabase.from('peserta_didik').insert(pesertaData).select().single()
    if (error) throw new Error('Gagal mendaftarkan peserta: ' + error.message)
    return data
  },

  async updatePeserta(id, updates) {
    const { data, error } = await supabase.from('peserta_didik').update(updates).eq('id', id).select().single()
    if (error) throw new Error('Gagal update peserta: ' + error.message)
    return data
  },

  async bulkUpdatePeserta(records) {
    const { error } = await supabase.from('peserta_didik').upsert(records)
    if (error) throw new Error('Gagal simpan massal: ' + error.message)
  },

  async deletePeserta(id) {
    if (isConfigured) {
      const { error } = await supabase.from('peserta_didik').delete().eq('id', id)
      if (error) throw new Error('Gagal menghapus peserta: ' + error.message)
      return true
    }
    const list = getLocalStore('peserta', DEMO_PESERTA)
    setLocalStore('peserta', list.filter(p => p.id !== id && p.id !== parseInt(id)))
    return true
  },

  async getPesertaDetail(pesertaId) {
    const pId = Number(pesertaId)
    if (isConfigured) {
      try {
        const [pRes, hRes, kRes, nRes] = await Promise.all([
          supabase.from('peserta_didik').select('*, mentor:profiles(nama), kelas(nama_kelas)').eq('id', pId).single(),
          supabase.from('kehadiran').select('*').eq('id_peserta', pId).order('tanggal', { ascending: false }),
          supabase.from('kemajuan').select('*').eq('id_peserta', pId).order('tanggal', { ascending: false }),
          supabase.from('penilaian').select('*').eq('id_peserta', pId).order('tanggal', { ascending: false }),
        ])
        if (pRes.data) {
          const kehadiran = hRes.data || []
          const kemajuan = kRes.data || []
          const penilaian = nRes.data || []
          const hadirCount = kehadiran.filter(h => h.status_hadir === 'hadir').length
          const izinCount  = kehadiran.filter(h => h.status_hadir === 'izin').length
          const sakitCount = kehadiran.filter(h => h.status_hadir === 'sakit').length
          const alpaCount  = kehadiran.filter(h => h.status_hadir === 'alpa').length
          return {
            peserta: pRes.data,
            mentor: pRes.data.mentor || { nama: 'Belum ditentukan' },
            kelas: pRes.data.kelas || { nama_kelas: pRes.data.jenis === 'privat' ? 'Program Privat' : '-' },
            kemajuan,
            penilaian,
            kehadiran_summary: {
              hadir: hadirCount,
              izin: izinCount,
              sakit: sakitCount,
              alpa: alpaCount,
              total: kehadiran.length
            },
            riwayat_kehadiran: kehadiran
          }
        }
      } catch(e) {
        console.error('adminService.getPesertaDetail error:', e)
      }
    }
    // Fallback demo mode tidak lagi memakai ID publik.
    return null
  },

  async deleteRow(table, id) {
    if (isConfigured) {
      const { error } = await supabase.from(table).delete().eq('id', id)
      if (error) throw new Error(`Gagal menghapus data dari ${table}: ` + error.message)
      return true
    }
    const list = getLocalStore(table, [])
    setLocalStore(table, list.filter(item => item.id !== id && item.id !== parseInt(id)))
    return true
  },

  async updateRow(table, id, updates) {
    if (isConfigured) {
      const { error } = await supabase.from(table).update(updates).eq('id', id)
      if (error) throw new Error(`Gagal memperbarui data ${table}: ` + error.message)
      return true
    }
    const list = getLocalStore(table, [])
    const idx = list.findIndex(item => item.id === id || item.id === parseInt(id))
    if (idx !== -1) { list[idx] = { ...list[idx], ...updates }; setLocalStore(table, list) }
    return true
  },


  async exportAllData(table, columns = '*') {
    if (isConfigured) {
      try {
        const { data, error } = await supabase.from(table).select(columns).order('id')
        if (!error && data) return data
      } catch(e) {}
    }
    if (table === 'peserta_didik') return getLocalStore('peserta', DEMO_PESERTA)
    if (table === 'profiles') return getLocalStore('profiles', DEMO_PROFILES)
    if (table === 'kelas') return getLocalStore('kelas', DEMO_KELAS)
    if (table === 'kehadiran') return getLocalStore('kehadiran', DEMO_KEHADIRAN)
    if (table === 'kemajuan') return getLocalStore('kemajuan', DEMO_KEMAJUAN)
    if (table === 'penilaian') return getLocalStore('penilaian', DEMO_PENILAIAN)
    return []
  },

  async exportAllTables() {
    if (isConfigured) {
      try {
        const [peserta, mentor, kelas, kehadiran, kemajuan, penilaian] = await Promise.all([
          supabase.from('peserta_didik').select('*, kelas(nama_kelas), mentor:profiles(nama)'),
          supabase.from('profiles').select('*').eq('role', 'mentor'),
          supabase.from('kelas').select('*, mentor:profiles(nama)'),
          supabase.from('kehadiran').select('*, peserta:peserta_didik(nama_lengkap), kelas(nama_kelas)'),
          supabase.from('kemajuan').select('*, peserta:peserta_didik(nama_lengkap)'),
          supabase.from('penilaian').select('*, peserta:peserta_didik(nama_lengkap)'),
        ])
        if (peserta.data) {
          return {
            peserta: peserta.data, mentor: mentor.data, kelas: kelas.data,
            kehadiran: kehadiran.data, kemajuan: kemajuan.data, penilaian: penilaian.data
          }
        }
      } catch(e) {}
    }
    return {
      peserta: getLocalStore('peserta', DEMO_PESERTA),
      mentor: getLocalStore('profiles', DEMO_PROFILES).filter(p => p.role === 'mentor'),
      kelas: getLocalStore('kelas', DEMO_KELAS),
      kehadiran: getLocalStore('kehadiran', DEMO_KEHADIRAN),
      kemajuan: getLocalStore('kemajuan', DEMO_KEMAJUAN),
      penilaian: getLocalStore('penilaian', DEMO_PENILAIAN),
    }
  },

  async logActivity(action, entity_type, entity_id, detail = {}) {
    if (isConfigured) {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        await supabase.from('activity_logs').insert({ id_user: user?.id, action, entity_type, entity_id: String(entity_id), detail })
      } catch(e) {}
    }
  },
}

// ────────────────────────────────────────────────────────────
// MENTOR SERVICES
// ────────────────────────────────────────────────────────────

export const mentorService = {
  async getMyKelas(mentorId) {
    await ensureSupabase()
    if (isConfigured && supabase) {
      try {
        const { data, error } = await supabase.from('kelas').select('*').eq('id_mentor', mentorId).eq('status', 'aktif').order('nama_kelas')
        if (!error && data) return data
      } catch(e) {}
    }
    const all = getLocalStore('kelas', DEMO_KELAS)
    return all.filter(k => k.id_mentor === mentorId || !mentorId)
  },

  async getMyPeserta(mentorId, kelasId = null) {
    await ensureSupabase()
    if (isConfigured && supabase) {
      try {
        let q = supabase.from('peserta_didik').select('*, kelas(id, nama_kelas, id_mentor)').eq('status', 'aktif').order('nama_lengkap')
        if (kelasId) q = q.eq('id_kelas', kelasId)
        const { data, error } = await q
        if (!error && Array.isArray(data)) {
          return mentorId
            ? data.filter(p => p.id_mentor === mentorId || p.kelas?.id_mentor === mentorId)
            : data
        }
      } catch(e) {}
    }
    const all = getLocalStore('peserta', DEMO_PESERTA)
    const kelasList = getLocalStore('kelas', DEMO_KELAS)
    return all
      .filter(p => (!mentorId || p.id_mentor === mentorId) && (!kelasId || p.id_kelas === kelasId))
      .map(p => ({ ...p, kelas: kelasList.find(k => k.id === p.id_kelas) }))
  },

  async bulkSimpanAbsensi(records) {
    if (isConfigured) {
      // Coba via RPC khusus dulu
      try {
        const { data, error } = await supabase.rpc('bulk_upsert_kehadiran', { p_records: records })
        if (!error) return data
      } catch(e) {}
      // Fallback: upsert langsung ke tabel kehadiran
      const { error } = await supabase.from('kehadiran').upsert(
        records.map(r => ({ ...r })),
        { onConflict: 'id_peserta,id_kelas,tanggal' }
      )
      if (error) throw new Error('Gagal simpan absensi: ' + error.message)
      return { success: true, count: records.length }
    }
    // Demo fallback (tidak seharusnya tercapai jika Supabase dikonfigurasi)
    const all = getLocalStore('kehadiran', DEMO_KEHADIRAN)
    records.forEach(r => {
      all.unshift({ id: Date.now() + Math.random(), ...r })
    })
    setLocalStore('kehadiran', all)
    return { success: true, count: records.length }
  },

  async addKehadiran(record) {
    return this.bulkSimpanAbsensi([record])
  },

  async updateKehadiran(id, updates) {
    if (isConfigured) {
      const { data, error } = await supabase
        .from('kehadiran')
        .update(updates)
        .eq('id', id)
        .select()
        .single()
      if (error) throw new Error('Gagal update kehadiran: ' + error.message)
      return data
    }
    const all = getLocalStore('kehadiran', DEMO_KEHADIRAN)
    const idx = all.findIndex(k => Number(k.id) === Number(id))
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates }
      setLocalStore('kehadiran', all)
      return all[idx]
    }
    return updates
  },

  async deleteKehadiran(id) {
    if (isConfigured) {
      const { error } = await supabase
        .from('kehadiran')
        .delete()
        .eq('id', id)
      if (error) throw new Error('Gagal hapus kehadiran: ' + error.message)
      return true
    }
    const all = getLocalStore('kehadiran', DEMO_KEHADIRAN).filter(k => Number(k.id) !== Number(id))
    setLocalStore('kehadiran', all)
    return true
  },

  async getRiwayatKehadiran(pesertaId, limit = 30) {
    if (isConfigured) {
      try {
        const { data, error } = await supabase.from('kehadiran').select('*').eq('id_peserta', pesertaId).order('tanggal', { ascending: false }).limit(limit)
        if (!error && data) return data
      } catch(e) {}
    }
    const all = getLocalStore('kehadiran', DEMO_KEHADIRAN)
    return all.filter(k => k.id_peserta === Number(pesertaId)).slice(0, limit)
  },

  async getKemajuan(pesertaId, limit = 20) {
    let rows = []
    if (isConfigured) {
      try {
        const { data, error } = await supabase.from('kemajuan').select('*').eq('id_peserta', pesertaId).order('tanggal', { ascending: false }).limit(limit * 2)
        if (!error && data) rows = data
      } catch(e) {}
    }
    if (!rows.length) {
      rows = getLocalStore('kemajuan', DEMO_KEMAJUAN).filter(k => k.id_peserta === Number(pesertaId))
    }
    const map = new Map()
    rows.forEach(r => {
      if (!r || !r.tanggal) return
      const ex = map.get(r.tanggal)
      if (!ex || (Number(r.id) || 0) > (Number(ex.id) || 0)) {
        map.set(r.tanggal, r)
      }
    })
    return Array.from(map.values()).sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || ''))).slice(0, limit)
  },

  async addKemajuan(kemajuanData) {
    const { data, error } = await supabase.from('kemajuan').insert(kemajuanData).select().single()
    if (error) throw new Error('Gagal simpan kemajuan: ' + error.message)
    return data
  },

  async updateKemajuan(id, updates) {
    if (isConfigured) {
      const { data, error } = await supabase
        .from('kemajuan')
        .update(updates)
        .eq('id', id)
        .select()
        .single()
      if (error) throw new Error('Gagal update kemajuan: ' + error.message)
      return data
    }
    const all = getLocalStore('kemajuan', DEMO_KEMAJUAN)
    const idx = all.findIndex(k => Number(k.id) === Number(id))
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates }
      setLocalStore('kemajuan', all)
      return all[idx]
    }
    return updates
  },

  async deleteKemajuan(id) {
    if (isConfigured) {
      const { error } = await supabase
        .from('kemajuan')
        .delete()
        .eq('id', id)
      if (error) throw new Error('Gagal hapus kemajuan: ' + error.message)
      return true
    }
    const all = getLocalStore('kemajuan', DEMO_KEMAJUAN).filter(k => Number(k.id) !== Number(id))
    setLocalStore('kemajuan', all)
    return true
  },

  async getPenilaian(pesertaId, limit = 20) {
    let rows = []
    if (isConfigured) {
      try {
        const { data, error } = await supabase.from('penilaian').select('*').eq('id_peserta', pesertaId).order('tanggal', { ascending: false }).limit(limit * 2)
        if (!error && data) rows = data
      } catch(e) {}
    }
    if (!rows.length) {
      rows = getLocalStore('penilaian', DEMO_PENILAIAN).filter(p => p.id_peserta === Number(pesertaId))
    }
    const map = new Map()
    rows.forEach(r => {
      if (!r || !r.tanggal) return
      const ex = map.get(r.tanggal)
      if (!ex || (Number(r.id) || 0) > (Number(ex.id) || 0)) {
        map.set(r.tanggal, r)
      }
    })
    return Array.from(map.values()).sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || ''))).slice(0, limit)
  },

  async addPenilaian(penilaianData) {
    const { data, error } = await supabase.from('penilaian').insert(penilaianData).select().single()
    if (error) throw new Error('Gagal simpan penilaian: ' + error.message)
    return data
  },

  async updatePenilaian(id, updates) {
    if (isConfigured) {
      const { data, error } = await supabase
        .from('penilaian')
        .update(updates)
        .eq('id', id)
        .select()
        .single()
      if (error) throw new Error('Gagal update penilaian: ' + error.message)
      return data
    }
    const all = getLocalStore('penilaian', DEMO_PENILAIAN)
    const idx = all.findIndex(p => Number(p.id) === Number(id))
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates }
      setLocalStore('penilaian', all)
      return all[idx]
    }
    return updates
  },

  async deletePenilaian(id) {
    if (isConfigured) {
      const { error } = await supabase
        .from('penilaian')
        .delete()
        .eq('id', id)
      if (error) throw new Error('Gagal hapus penilaian: ' + error.message)
      return true
    }
    const all = getLocalStore('penilaian', DEMO_PENILAIAN).filter(p => Number(p.id) !== Number(id))
    setLocalStore('penilaian', all)
    return true
  },

  async getCatatan(pesertaId) {
    return []
  },

  async addCatatan(catatanData) {
    return { id: Date.now(), ...catatanData }
  },

  async getPelajaranTambahan(pesertaId) {
    return []
  },

  async addPelajaranTambahan(data_) {
    return { id: Date.now(), ...data_ }
  },

  async updatePeserta(pesertaId, updates) {
    const pId = Number(pesertaId)
    if (isConfigured) {
      try {
        const { data, error } = await supabase.from('peserta_didik').update(updates).eq('id', pId).select().single()
        if (!error && data) return data
      } catch(e) {
        console.error('mentorService.updatePeserta error:', e)
      }
    }
    const all = getLocalStore('peserta', DEMO_PESERTA)
    const idx = all.findIndex(p => Number(p.id) === pId)
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates }
      setLocalStore('peserta', all)
      return all[idx]
    }
    return { id: pId, ...updates }
  },

  async updatePassword(newPassword) {
    if (isConfigured) {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
    }
  },

  async getChartData(pesertaId) {
    const kemajuan = await this.getKemajuan(pesertaId, 30)
    const penilaian = await this.getPenilaian(pesertaId, 30)
    const kehadiran = await this.getRiwayatKehadiran(pesertaId, 60)
    return { kemajuan, penilaian, kehadiran }
  },

  // Hapus semua kemajuan untuk peserta pada tanggal tertentu
  async deleteKemajuanByPesertaTanggal(pesertaId, tanggal) {
    if (isConfigured) {
      const { error } = await supabase
        .from('kemajuan')
        .delete()
        .eq('id_peserta', Number(pesertaId))
        .eq('tanggal', tanggal)
      if (error) throw new Error('Gagal hapus kemajuan terkait: ' + error.message)
      return true
    }
    const all = getLocalStore('kemajuan', DEMO_KEMAJUAN)
      .filter(k => !(Number(k.id_peserta) === Number(pesertaId) && k.tanggal === tanggal))
    setLocalStore('kemajuan', all)
    return true
  },

  // Hapus semua penilaian untuk peserta pada tanggal tertentu
  async deletePenilaianByPesertaTanggal(pesertaId, tanggal) {
    if (isConfigured) {
      const { error } = await supabase
        .from('penilaian')
        .delete()
        .eq('id_peserta', Number(pesertaId))
        .eq('tanggal', tanggal)
      if (error) throw new Error('Gagal hapus penilaian terkait: ' + error.message)
      return true
    }
    const all = getLocalStore('penilaian', DEMO_PENILAIAN)
      .filter(p => !(Number(p.id_peserta) === Number(pesertaId) && p.tanggal === tanggal))
    setLocalStore('penilaian', all)
    return true
  },

  // Hapus semua data terkait kehadiran (kemajuan + penilaian) pada tanggal yang sama
  async deleteRelatedByKehadiran(pesertaId, tanggal) {
    const results = await Promise.allSettled([
      this.deleteKemajuanByPesertaTanggal(pesertaId, tanggal),
      this.deletePenilaianByPesertaTanggal(pesertaId, tanggal),
    ])
    // Log errors but don't throw — partial cleanup is better than none
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        console.warn(`deleteRelatedByKehadiran: partial failure [${i}]:`, r.reason)
      }
    })
    return true
  },

  // ── REKAPAN LAPORAN SERVICES (BIMBEL BULANAN & PRIVAT PAKET) ──
  async getRekapanList(pesertaId) {
    const pId = Number(pesertaId)
    if (isConfigured) {
      try {
        const { data, error } = await supabase
          .from('rekapan_laporan')
          .select('*')
          .eq('id_peserta', pId)
          .order('created_at', { ascending: false })
        if (!error && data) return data
      } catch(e) {
        console.warn('getRekapanList supabase error:', e)
      }
    }
    const all = getLocalStore('rekapan_laporan', [])
    return all.filter(r => Number(r.id_peserta) === pId)
  },

  async createRekapan(record) {
    if (isConfigured) {
      try {
        const { data, error } = await supabase
          .from('rekapan_laporan')
          .insert(record)
          .select()
          .single()
        if (!error && data) return data
        if (error) console.warn('createRekapan remote error, fallback local:', error.message)
      } catch(e) {
        console.warn('createRekapan exception:', e)
      }
    }
    const all = getLocalStore('rekapan_laporan', [])
    const newRec = { id: Date.now(), created_at: new Date().toISOString(), ...record }
    all.unshift(newRec)
    setLocalStore('rekapan_laporan', all)
    return newRec
  },

  async updateRekapan(id, updates) {
    if (isConfigured) {
      try {
        const { data, error } = await supabase
          .from('rekapan_laporan')
          .update(updates)
          .eq('id', id)
          .select()
          .single()
        if (!error && data) return data
      } catch(e) {}
    }
    const all = getLocalStore('rekapan_laporan', [])
    const idx = all.findIndex(r => Number(r.id) === Number(id))
    if (idx !== -1) {
      all[idx] = { ...all[idx], ...updates, updated_at: new Date().toISOString() }
      setLocalStore('rekapan_laporan', all)
      return all[idx]
    }
    return updates
  },

  async deleteRekapan(id) {
    if (isConfigured) {
      try {
        const { error } = await supabase
          .from('rekapan_laporan')
          .delete()
          .eq('id', id)
        if (!error) return true
      } catch(e) {}
    }
    const all = getLocalStore('rekapan_laporan', []).filter(r => Number(r.id) !== Number(id))
    setLocalStore('rekapan_laporan', all)
    return true
  },
}

// ────────────────────────────────────────────────────────────
// PORTAL WALI SERVICES
// ────────────────────────────────────────────────────────────

export const waliService = {
  // Cari peserta berdasarkan nama (untuk Portal Wali). Minimal 2 karakter.
  async searchPeserta(nama) {
    const q = String(nama || '').trim()
    if (q.length < 2) return []

    await ensureSupabase()

    if (isConfigured && supabase) {
      let rpcErr = null
      try {
        const { data, error } = await supabase.rpc('search_peserta_wali_by_name', { p_nama: q })
        if (!error && Array.isArray(data)) return data
        rpcErr = error
      } catch (e) {
        rpcErr = e
      }

      // Fallback query langsung (bila RPC belum dipasang dan policy mengizinkan)
      try {
        const { data, error } = await supabase
          .from('peserta_didik')
          .select('id, nama_lengkap, jenis, kelas(nama_kelas), mentor:profiles(nama)')
          .eq('status', 'aktif')
          .ilike('nama_lengkap', `%${q}%`)
          .order('nama_lengkap')
          .limit(20)
        if (!error && Array.isArray(data)) {
          return data.map(p => ({
            id: p.id,
            nama_lengkap: p.nama_lengkap,
            jenis: p.jenis,
            nama_kelas: p.kelas?.nama_kelas || (p.jenis === 'privat' ? 'Program Privat' : '-'),
            nama_mentor: p.mentor?.nama || 'Asatidz QIA',
          }))
        }
      } catch (e) { /* abaikan fallback error */ }

      console.error('waliService.searchPeserta RPC error:', rpcErr)
      throw new Error('Tidak dapat mengakses data peserta didik saat ini. Silakan coba lagi.')
    }

    if (!isLocalDemoAllowed()) {
      throw new Error('Koneksi database belum aktif di server deployment (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY belum terpasang).')
    }

    // Demo/local fallback (khusus pengembangan lokal)
    const all = getLocalStore('peserta', DEMO_PESERTA)
    const kelasList = getLocalStore('kelas', DEMO_KELAS)
    const mentorList = getLocalStore('profiles', DEMO_PROFILES)
    return all
      .filter(p => p.status === 'aktif' && String(p.nama_lengkap || '').toLowerCase().includes(q.toLowerCase()))
      .slice(0, 20)
      .map(p => {
        const k = kelasList.find(c => c.id === p.id_kelas)
        const m = mentorList.find(x => x.id === p.id_mentor)
        return {
          id: p.id,
          nama_lengkap: p.nama_lengkap,
          jenis: p.jenis,
          nama_kelas: k?.nama_kelas || (p.jenis === 'privat' ? 'Program Privat' : '-'),
          nama_mentor: m?.nama || 'Asatidz QIA',
        }
      })
  },

  /**
   * Ambil detail laporan peserta.
   * - Jika identifier numerik: mode lama /wali?id=...
   * - Jika string token panjang: mode token /wali?token=...
   */
  async getPesertaDetail(identifier) {
    const raw = String(identifier || '').trim()
    if (!raw) return null
    const isId = /^\d+$/.test(raw)
    if (!isId && raw.length < 16) return null

    await ensureSupabase()

    if (!isConfigured || !supabase) {
      if (!isLocalDemoAllowed()) {
        throw new Error('Koneksi database belum aktif di server deployment (VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY belum terpasang).')
      }
      // Demo fallback hanya untuk ID lokal
      if (!isId) return null
      return this._getDemoDetail(Number(raw))
    }

    const rpcName = isId ? 'get_peserta_detail_wali' : 'get_peserta_detail_wali_by_token'
    const rpcArg = isId ? { p_peserta_id: Number(raw) } : { p_token: raw }
    const { data, error } = await supabase.rpc(rpcName, rpcArg)
    if (error) {
      // Fallback: jika mode ID dan RPC lama belum ada, coba query langsung
      if (isId) return this._getDetailByIdFallback(Number(raw))
      throw new Error('Gagal memuat laporan. Tautan mungkin sudah tidak berlaku.')
    }
    if (!data || !data.peserta) return isId ? this._getDetailByIdFallback(Number(raw)) : null

    const dedup = (list) => {
      if (!Array.isArray(list)) return []
      const m = new Map()
      list.forEach(item => {
        if (!item || !item.tanggal) return
        const k = String(item.tanggal).trim()
        const ex = m.get(k)
        if (!ex || (Number(item.id) || 0) > (Number(ex.id) || 0)) {
          m.set(k, item)
        }
      })
      return Array.from(m.values()).sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')))
    }

    data.kemajuan = dedup(data.kemajuan)
    data.penilaian = dedup(data.penilaian)
    data.riwayat_kehadiran = dedup(data.riwayat_kehadiran)
    data.rekapan = Array.isArray(data.rekapan) ? data.rekapan : []
    return data
  },

  async _getDetailByIdFallback(pId) {
    try {
      const [pd, kh, km, pn] = await Promise.all([
        supabase.from('peserta_didik').select('*, mentor:profiles(nama), kelas(nama_kelas, hari_jadwal, jam_jadwal)').eq('id', pId).single(),
        supabase.from('kehadiran').select('*').eq('id_peserta', pId).order('tanggal', { ascending: false }).limit(60),
        supabase.from('kemajuan').select('*').eq('id_peserta', pId).order('tanggal', { ascending: false }).limit(30),
        supabase.from('penilaian').select('*').eq('id_peserta', pId).order('tanggal', { ascending: false }).limit(30),
      ])
      if (pd.error || !pd.data) return null
      const dedup = (list) => {
        if (!Array.isArray(list)) return []
        const m = new Map(); list.forEach(item => { if (!item?.tanggal) return; const k=String(item.tanggal).trim(); const ex=m.get(k); if(!ex || (Number(item.id)||0)>(Number(ex.id)||0)) m.set(k,item); });
        return Array.from(m.values()).sort((a,b)=>String(b.tanggal||'').localeCompare(String(a.tanggal||'')));
      }
      const khList = dedup(kh.data || [])
      const kmList = dedup(km.data || [])
      const pnList = dedup(pn.data || [])
      return {
        peserta: pd.data,
        mentor: pd.data.mentor || { nama: 'Belum ditentukan' },
        kelas: pd.data.kelas || { nama_kelas: pd.data.jenis === 'privat' ? 'Program Privat' : '-' },
        kemajuan: kmList,
        penilaian: pnList,
        kehadiran_summary: {
          hadir: khList.filter(h => h.status_hadir === 'hadir').length,
          izin:  khList.filter(h => h.status_hadir === 'izin').length,
          sakit: khList.filter(h => h.status_hadir === 'sakit').length,
          alpa:  khList.filter(h => h.status_hadir === 'alpa').length,
          total: khList.length,
        },
        riwayat_kehadiran: khList,
        rekapan: [],
        catatan_mentor: [],
      }
    } catch (e) { return null }
  },

  _getDemoDetail(pId) {
    const all = getLocalStore('peserta', DEMO_PESERTA)
    const p = all.find(x => Number(x.id) === Number(pId))
    if (!p) return null
    const kelasList = getLocalStore('kelas', DEMO_KELAS)
    const mentorList = getLocalStore('profiles', DEMO_PROFILES)
    const k = kelasList.find(c => c.id === p.id_kelas)
    const m = mentorList.find(x => x.id === p.id_mentor)
    const dedup = (list) => {
      const mm = new Map(); (list||[]).forEach(item=>{ if(!item?.tanggal) return; const kk=String(item.tanggal); const ex=mm.get(kk); if(!ex||(Number(item.id)||0)>(Number(ex.id)||0)) mm.set(kk,item); });
      return Array.from(mm.values()).sort((a,b)=>String(b.tanggal||'').localeCompare(String(a.tanggal||'')));
    }
    const kemajuan = dedup(getLocalStore('kemajuan', DEMO_KEMAJUAN).filter(x => Number(x.id_peserta) === Number(pId)))
    const kehadiran = dedup(getLocalStore('kehadiran', DEMO_KEHADIRAN).filter(x => Number(x.id_peserta) === Number(pId)))
    const penilaian = dedup(getLocalStore('penilaian', DEMO_PENILAIAN).filter(x => Number(x.id_peserta) === Number(pId)))
    return {
      peserta: p, mentor: m || { nama: 'Belum ditentukan' },
      kelas: k || { nama_kelas: p.jenis === 'privat' ? 'Program Privat' : '-' },
      kemajuan, penilaian,
      kehadiran_summary: { hadir: kehadiran.filter(h=>h.status_hadir==='hadir').length, izin: kehadiran.filter(h=>h.status_hadir==='izin').length, sakit: kehadiran.filter(h=>h.status_hadir==='sakit').length, alpa: kehadiran.filter(h=>h.status_hadir==='alpa').length, total: kehadiran.length },
      riwayat_kehadiran: kehadiran, rekapan: [], catatan_mentor: [],
    }
  },

  // Data chart nilai & kehadiran untuk Portal Wali (token atau ID)
  async getChartDataPeserta(identifier) {
    const raw = String(identifier || '').trim()
    if (!raw) return { penilaian: [], kehadiran: [], kemajuan: [] }
    const isId = /^\d+$/.test(raw)
    if (!isId && raw.length < 16) return { penilaian: [], kehadiran: [], kemajuan: [] }
    await ensureSupabase()
    if (!isConfigured || !supabase) return { penilaian: [], kehadiran: [], kemajuan: [] }

    const rpcName = isId ? 'get_peserta_charts_wali' : 'get_peserta_charts_wali_by_token'
    const rpcArg = isId ? { p_peserta_id: Number(raw) } : { p_token: raw }
    const { data, error } = await supabase.rpc(rpcName, rpcArg)
    if (error) throw error
    return {
      penilaian: data?.penilaian || [],
      kehadiran: data?.kehadiran || [],
      kemajuan: [],
    }
  },
}
