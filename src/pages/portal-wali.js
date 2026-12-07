// ============================================================
// QIA — Portal Wali (Pencarian Nama Santri)
// src/pages/portal-wali.js
// ============================================================

import { waliService } from '@/lib/supabase.js'
import { printRaporPeserta } from '@/lib/export-utils.js'

export function renderWali(app, navigate, showToast) {
  document.title = 'Portal Wali — Quran Insight Academy'
  const params = new URLSearchParams(window.location.search)
  const directId = params.get('id') || params.get('santri')
  const token = params.get('token')
  const identifier = token || directId
  app.innerHTML = buildWaliHTML(identifier)
  setupWaliEvents(navigate, showToast, identifier)
}

function buildWaliHTML(identifier) {
  return `
<div style="min-height:100vh;background:#f3e9dc;font-family:'Plus Jakarta Sans',sans-serif;">

  <!-- Navbar -->
  <nav class="wali-nav">
    <div class="wali-nav-left">
      <button onclick="window.navigateTo('/')" class="wali-back-btn" title="Kembali ke Beranda">
        <i class="fa-solid fa-arrow-left"></i>
      </button>
      <div class="wali-logo-icon">
        <span class="ms" style="font-size:19px;color:#221104;">menu_book</span>
      </div>
      <div class="wali-nav-title-group">
        <div class="wali-nav-title">${identifier ? 'Laporan Santri' : 'Portal Wali'}</div>
        <div class="wali-nav-subtitle">Quran Insight Academy</div>
      </div>
    </div>
    ${identifier ? `
    <button onclick="window.navigateTo('/wali')" class="wali-search-other-btn" title="Cari Santri Lain">
      <i class="fa-solid fa-magnifying-glass"></i> <span class="wali-btn-label">Santri Lain</span>
    </button>
    ` : ''}
  </nav>

  <!-- Hero Header -->
  ${identifier ? `
  <div style="background:linear-gradient(135deg,#1a0a02 0%,#221104 60%,#3a1c08 100%);
    padding:32px 24px 36px;text-align:center;position:relative;overflow:hidden;">
    <div style="position:relative;z-index:1;">
      <div style="display:inline-flex;align-items:center;gap:8px;padding:4px 14px;border-radius:20px;
        background:rgba(240,175,67,0.15);border:1px solid rgba(240,175,67,0.35);color:#F0AF43;font-size:11.5px;font-weight:800;letter-spacing:1px;text-transform:uppercase;margin-bottom:10px;">
        <i class="fa-solid fa-graduation-cap"></i> Dokumen Resmi Perkembangan Santri
      </div>
      <h1 style="color:#fdf0e2;margin-bottom:6px;font-size:clamp(1.4rem,3.5vw,2rem);font-weight:800;">
        Laporan Perkembangan <span style="color:#F0AF43;">Peserta Didik</span>
      </h1>
      <p style="color:#c9a87a;max-width:540px;margin:0 auto;font-size:13px;line-height:1.6;">
        Pantau rekapan nilai, hafalan, kehadiran, dan catatan mentor ananda yang dapat dicetak atau disimpan sebagai PDF resmi.
      </p>
    </div>
  </div>
  ` : `
  <!-- Hero Search -->
  <div style="background:linear-gradient(135deg,#1a0a02 0%,#221104 60%,#3a1c08 100%);
    padding:56px 24px 64px;text-align:center;position:relative;overflow:hidden;">
    <div style="position:absolute;width:500px;height:500px;border-radius:50%;
      background:radial-gradient(circle,rgba(240,175,67,0.1),transparent 70%);
      top:-150px;right:-100px;pointer-events:none;"></div>
    <div style="position:relative;z-index:1;">
      <div style="font-size:13px;font-weight:700;color:#F0AF43;text-transform:uppercase;
        letter-spacing:2px;margin-bottom:16px;">
        <i class="fa-solid fa-magnifying-glass"></i> &nbsp;Cek Perkembangan
      </div>
      <h1 style="color:#fdf0e2;margin-bottom:12px;font-size:clamp(1.6rem,4vw,2.5rem);">
        Pantau Perkembangan<br>
        <span style="color:#F0AF43;">Peserta Didik Anda</span>
      </h1>
      <p style="color:#c9a87a;margin-bottom:36px;max-width:500px;margin-left:auto;margin-right:auto;">
        Ketik nama peserta didik untuk melihat rekap kemajuan hafalan, nilai, dan kehadiran.
      </p>

      <!-- Search Box -->
      <div style="max-width:560px;margin:0 auto;">
        <div style="position:relative;display:flex;gap:0;">
          <div style="position:relative;flex:1;">
            <i class="fa-solid fa-magnifying-glass" style="
              position:absolute;left:18px;top:50%;transform:translateY(-50%);
              color:#c9a87a;font-size:16px;pointer-events:none;"></i>
            <input type="text" id="wali-search-input" placeholder="Cari nama peserta didik…"
              autocomplete="off"
              style="width:100%;padding:16px 16px 16px 48px;
              border:2px solid rgba(240,175,67,0.25);
              border-right:none;
              border-radius:14px 0 0 14px;
              background:rgba(255,255,255,0.06);
              color:#fdf0e2;font-size:16px;font-family:inherit;outline:none;
              transition:all 0.25s;"
              onfocus="this.style.borderColor='rgba(240,175,67,0.7)';this.style.background='rgba(240,175,67,0.08)'"
              onblur="this.style.borderColor='rgba(240,175,67,0.25)';this.style.background='rgba(255,255,255,0.06)'" />
          </div>
          <button id="wali-search-btn"
            title="Cari Peserta Didik"
            style="padding:16px 20px;border-radius:0 14px 14px 0;border:2px solid rgba(240,175,67,0.25);
            border-left:none;
            background:linear-gradient(135deg,#d97706,#F0AF43);color:#1a0a02;
            font-size:18px;cursor:pointer;
            transition:all 0.25s;display:flex;align-items:center;justify-content:center;"
            onmouseover="this.style.opacity='0.85';this.style.transform='scale(1.05)'"
            onmouseout="this.style.opacity='1';this.style.transform='scale(1)'">
            <i class="fa-solid fa-magnifying-glass"></i>
          </button>
        </div>
        <p style="font-size:12px;color:#c9a87a;margin-top:10px;">
          <i class="fa-solid fa-shield-halved"></i> &nbsp;Data hanya dapat dilihat oleh orang tua / wali yang bersangkutan
        </p>
      </div>
    </div>
  </div>
  `}

  <!-- Results Area -->
  <div id="wali-results" style="max-width:960px;margin:0 auto;padding:28px 24px 60px;">
    <!-- Default: panduan -->
    ${!identifier ? `
    <div id="wali-guide" style="text-align:center;padding:48px 24px;">
      <div style="margin-bottom:16px;"><span class="ms" style="font-size:64px;color:#81511D;opacity:0.4;">search</span></div>
      <h3 style="color:#4F280C;font-size:1.1rem;margin-bottom:8px;">Cari Nama Peserta Didik</h3>
      <p style="color:#81511D;font-size:14px;max-width:360px;margin:0 auto;">
        Masukkan nama peserta didik Anda di kotak pencarian di atas untuk melihat perkembangan belajarnya.
      </p>
    </div>
    ` : ''}

    <div id="wali-loading" style="${identifier ? 'display:block;' : 'display:none;'}text-align:center;padding:48px;">
      <div style="width:40px;height:40px;border:3px solid rgba(240,175,67,0.2);
        border-top-color:#F0AF43;border-radius:50%;animation:spin 0.8s linear infinite;
        margin:0 auto 16px;"></div>
      <p style="color:#81511D;font-weight:600;">Memuat data laporan peserta didik…</p>
    </div>

    <div id="wali-content" style="display:none;"></div>
  </div>

</div>

<!-- Detail Modal -->
<div class="modal-backdrop" id="detail-modal">
  <div class="modal modal-xl" style="background:#f3e9dc;border:1px solid rgba(129,81,29,0.2);">
    <div class="modal-header" style="border-bottom:1px solid rgba(129,81,29,0.18);">
      <span class="modal-title" id="detail-modal-title" style="color:#1a0a02;font-size:1.1rem;"></span>
      <button class="modal-close" id="detail-modal-close" style="color:#81511D;">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
    <div id="detail-modal-body" style="overflow-y:auto;max-height:72vh;"></div>
  </div>
</div>

<style>
  @keyframes spin { to { transform: rotate(360deg); } }
  input::placeholder { color: rgba(201,168,122,0.5) !important; }

  /* Wali Portal Responsive Styles */
  .wali-nav {
    background: #1a0a02;
    border-bottom: 1px solid rgba(240,175,67,0.2);
    padding: 0 20px;
    height: 64px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: sticky;
    top: 0;
    z-index: 100;
    gap: 12px;
  }
  .wali-nav-left {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1;
  }
  .wali-back-btn {
    background: none;
    border: none;
    color: #c9a87a;
    cursor: pointer;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 15px;
    flex-shrink: 0;
    transition: color 0.2s;
  }
  .wali-back-btn:hover { color: #F0AF43; }
  .wali-logo-icon {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: linear-gradient(135deg, #d97706, #F0AF43);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .wali-nav-title-group {
    min-width: 0;
    overflow: hidden;
  }
  .wali-nav-title {
    font-weight: 800;
    color: #fdf0e2;
    font-size: 14.5px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wali-nav-subtitle {
    font-size: 11px;
    color: #F0AF43;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .wali-search-other-btn {
    background: rgba(240, 175, 67, 0.12);
    border: 1px solid rgba(240, 175, 67, 0.35);
    color: #F0AF43;
    padding: 7px 14px;
    border-radius: 10px;
    cursor: pointer;
    font-size: 12px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    transition: all 0.2s;
    white-space: nowrap;
  }
  .wali-search-other-btn:hover {
    background: rgba(240, 175, 67, 0.22);
  }

  /* Catatan multi-baris: pertahankan spasi baris & paragraf */
  .qia-note {
    white-space: pre-line;
    overflow-wrap: anywhere;
  }

  /* Student Card Responsive */
  .wali-student-card {
    background: linear-gradient(135deg, #221104, #3a1c08);
    border-radius: 16px;
    padding: 22px;
    margin-bottom: 20px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    box-shadow: 0 4px 20px rgba(26,10,2,0.25);
    border: 1px solid rgba(240,175,67,0.25);
  }
  .wali-student-info-row {
    display: flex;
    align-items: center;
    gap: 16px;
    flex: 1;
    min-width: 200px;
  }
  .wali-student-avatar {
    width: 60px;
    height: 60px;
    border-radius: 50%;
    flex-shrink: 0;
    background: linear-gradient(135deg, #4F280C, #D4934E);
    border: 2px solid #F0AF43;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 24px;
    font-weight: 800;
    color: #fdf0e2;
  }
  .wali-student-meta {
    flex: 1;
    min-width: 0;
  }
  .wali-student-name {
    color: #fdf0e2;
    font-size: 1.25rem;
    font-weight: 800;
    margin: 0 0 6px 0;
    line-height: 1.3;
  }
  .wali-student-tags {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .wali-tag {
    font-size: 12px;
    color: #c9a87a;
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }
  .wali-student-action-row {
    flex-shrink: 0;
  }
  .wali-print-btn {
    padding: 10px 20px;
    border-radius: 10px;
    border: none;
    background: linear-gradient(135deg, #d97706, #F0AF43);
    color: #1a0a02;
    font-size: 13.5px;
    font-weight: 800;
    cursor: pointer;
    box-shadow: 0 4px 16px rgba(240,175,67,0.35);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: all 0.2s;
    white-space: nowrap;
  }
  .wali-print-btn:hover {
    opacity: 0.92;
    transform: translateY(-1px);
  }

  /* Mobile Screen (< 640px) */
  @media (max-width: 640px) {
    .wali-nav {
      padding: 0 10px;
      height: 56px;
      gap: 6px;
    }
    .wali-logo-icon {
      width: 32px;
      height: 32px;
      border-radius: 8px;
    }
    .wali-nav-title {
      font-size: 13px;
    }
    .wali-nav-subtitle {
      font-size: 10px;
    }
    .wali-search-other-btn {
      padding: 6px 10px;
      font-size: 11px;
      border-radius: 8px;
    }
    .wali-student-card {
      padding: 16px;
      flex-direction: column;
      align-items: stretch;
      gap: 14px;
    }
    .wali-student-info-row {
      width: 100%;
      min-width: 0;
      gap: 12px;
    }
    .wali-student-avatar {
      width: 48px;
      height: 48px;
      font-size: 20px;
    }
    .wali-student-name {
      font-size: 1.15rem;
      word-break: break-word;
    }
    .wali-student-action-row {
      width: 100%;
    }
    .wali-print-btn {
      width: 100%;
      padding: 11px 16px;
      font-size: 13.5px;
    }
    #wali-results {
      padding: 16px 12px 48px !important;
    }
  }

  @media (max-width: 380px) {
    .wali-btn-label {
      display: none;
    }
    .wali-search-other-btn {
      padding: 6px 9px;
    }
  }
</style>
`
}

function setupWaliEvents(navigate, showToast, identifier = null) {
  window.navigateTo = (path) => navigate(path)

  const input   = document.getElementById('wali-search-input')
  const btn     = document.getElementById('wali-search-btn')
  const guide   = document.getElementById('wali-guide')
  const loading = document.getElementById('wali-loading')
  const content = document.getElementById('wali-content')

  // Close detail modal
  const modalClose = document.getElementById('detail-modal-close')
  if (modalClose) {
    modalClose.addEventListener('click', () => {
      document.getElementById('detail-modal').classList.remove('show')
    })
  }
  const detailModal = document.getElementById('detail-modal')
  if (detailModal) {
    detailModal.addEventListener('click', function(e) {
      if (e.target === this) this.classList.remove('show')
    })
  }

  // JIKA ADA ID/TOKEN: LANGSUNG LOAD DATA SANTRI KE HALAMAN
  if (identifier) {
    (async () => {
      try {
        const data = await waliService.getPesertaDetail(identifier)
        if (loading) loading.style.display = 'none'
        if (!data || !data.peserta) {
          if (content) {
            content.style.display = 'block'
            content.innerHTML = `
              <div style="text-align:center;padding:56px 24px;background:#ffffff;border:1.5px solid rgba(129,81,29,0.15);border-radius:16px;">
                <div style="font-size:54px;margin-bottom:14px;">🔍</div>
                <h3 style="color:#4F280C;font-size:1.25rem;font-weight:800;margin-bottom:8px;">Data Peserta Didik Tidak Ditemukan</h3>
                <p style="color:#81511D;font-size:14px;max-width:440px;margin:0 auto 20px;line-height:1.6;">
                  Laporan santri tidak ditemukan atau tautan sudah tidak aktif.
                </p>
                <button onclick="window.navigateTo('/wali')" style="display:inline-flex;align-items:center;gap:8px;padding:11px 22px;border-radius:10px;border:none;background:linear-gradient(135deg,#d97706,#F0AF43);color:#1a0a02;font-weight:800;font-size:14px;cursor:pointer;">
                  <i class="fa-solid fa-magnifying-glass"></i> Cari Santri di Portal Wali
                </button>
              </div>`
          }
          return
        }

        window._currentWaliData = data
        document.title = `Laporan — ${data.peserta?.nama_lengkap || ''} | Quran Insight Academy`
        if (content) {
          content.style.display = 'block'
          content.innerHTML = buildDetailHTML(data)
        }
        await renderDetailCharts(identifier, data)
      } catch (err) {
        if (loading) loading.style.display = 'none'
        if (content) {
          content.style.display = 'block'
          content.innerHTML = `<div style="text-align:center;padding:48px;color:#e05c4b;"><p>Gagal memuat laporan: ${escapeHtml(err.message || 'Terjadi kesalahan.')}</p></div>`
        }
      }
    })()
  }

  async function doSearch() {
    if (!input) return
    const q = input.value.trim()
    if (!q || q.length < 2) {
      showToast('Masukkan minimal 2 huruf nama peserta didik.', 'info')
      input.focus(); return
    }
    if (guide) guide.style.display   = 'none'
    if (loading) loading.style.display = 'block'
    if (content) {
      content.style.display = 'none'
      content.innerHTML     = ''
    }

    try {
      const results = await waliService.searchPeserta(q)
      if (loading) loading.style.display = 'none'
      if (content) {
        content.style.display = 'block'
        if (!results || results.length === 0) {
          content.innerHTML = `
            <div style="text-align:center;padding:48px;">
              <div style="font-size:52px;margin-bottom:16px;opacity:0.4;">🔍</div>
              <h3 style="color:#4F280C;">Peserta didik tidak ditemukan</h3>
              <p style="color:#81511D;font-size:14px;margin-top:8px;">
                Tidak ada peserta didik aktif dengan nama "<strong>${escapeHtml(q)}</strong>". Pastikan ejaan sudah benar.
              </p>
            </div>`
          return
        }
        renderResultCards(results, showToast)
      }
    } catch (err) {
      if (loading) loading.style.display = 'none'
      if (content) {
        content.style.display = 'block'
        content.innerHTML = `<div style="text-align:center;padding:48px;color:#e05c4b;">
          <i class="fa-solid fa-circle-exclamation" style="font-size:36px;margin-bottom:12px;"></i>
          <p>Gagal memuat data: ${escapeHtml(err?.message || 'Terjadi kesalahan koneksi.')}</p></div>`
      }
      showToast('Gagal memuat data. Periksa koneksi Anda.', 'error')
    }
  }

  if (btn) btn.addEventListener('click', doSearch)
  if (input) input.addEventListener('keydown', e => { if (e.key === 'Enter') doSearch() })

  // Expose global functions for onclick
  window.openDetailWali = async function(id) {
    document.getElementById('detail-modal').classList.add('show')
    document.getElementById('detail-modal-title').textContent = 'Memuat detail…'
    document.getElementById('detail-modal-body').innerHTML = `
      <div style="text-align:center;padding:48px;">
        <div style="width:40px;height:40px;border:3px solid rgba(240,175,67,0.2);
          border-top-color:#F0AF43;border-radius:50%;animation:spin 0.8s linear infinite;margin:0 auto;"></div>
      </div>`
    try {
      const data = await waliService.getPesertaDetail(id)
      if (!data || !data.peserta) {
        document.getElementById('detail-modal').classList.remove('show')
        showToast('Data peserta didik tidak ditemukan.', 'error')
        return
      }
      window._currentWaliData = data
      document.getElementById('detail-modal-title').textContent = `Profil — ${data.peserta?.nama_lengkap || ''}`
      document.getElementById('detail-modal-body').innerHTML = buildDetailHTML(data)
      // Render charts
      await renderDetailCharts(id, data)
    } catch (e) {
      document.getElementById('detail-modal').classList.remove('show')
      showToast('Gagal memuat detail: ' + e.message, 'error')
    }
  }

  window.openPrintOptionsWali = async function(id) {
    let data = window._currentWaliData
    if (!data || Number(data.peserta?.id) !== Number(id)) {
      data = await waliService.getPesertaDetail(id)
      window._currentWaliData = data
    }
    if (!data || !data.peserta) {
      showToast('Data peserta didik belum lengkap untuk dicetak.', 'error')
      return
    }

    const rekapanList = data.rekapan || []
    if (rekapanList.length === 0) {
      printRaporPeserta(data)
      return
    }

    // Modal pilihan cetak rapor
    const existing = document.getElementById('wali-print-choice-modal')
    if (existing) existing.remove()

    const modal = document.createElement('div')
    modal.className = 'modal-backdrop show'
    modal.id = 'wali-print-choice-modal'
    modal.style.zIndex = '99999'
    modal.innerHTML = `
      <div class="modal modal-md" style="background:#fdf8f3;border:1.5px solid #F0AF43;border-radius:14px;padding:24px;box-shadow:0 8px 32px rgba(0,0,0,0.25);max-width:500px;width:90%;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">
          <h3 style="margin:0;font-size:1.15rem;font-weight:800;color:#221104;display:flex;align-items:center;gap:8px;">
            <i class="fa-solid fa-file-pdf" style="color:#e05c4b;"></i> Pilih Rapor yang Ingin Dicetak
          </h3>
          <button onclick="document.getElementById('wali-print-choice-modal').remove()" style="background:none;border:none;color:#81511D;font-size:22px;cursor:pointer;padding:0;line-height:1;">&times;</button>
        </div>
        <p style="font-size:13px;color:#81511D;margin:0 0 16px;line-height:1.5;">
          Tersedia laporan sesi berjalan serta rekapan resmi untuk ananda <strong>${escapeHtml(data.peserta.nama_lengkap)}</strong>:
        </p>
        <div style="display:flex;flex-direction:column;gap:10px;max-height:320px;overflow-y:auto;padding-right:4px;">
          <!-- Cetak Sesi Berjalan -->
          <button onclick="document.getElementById('wali-print-choice-modal').remove();printRaporPeserta(window._currentWaliData)" style="display:flex;align-items:center;gap:12px;padding:12px 16px;background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);border-radius:10px;cursor:pointer;text-align:left;transition:all 0.2s;">
            <div style="width:38px;height:38px;border-radius:8px;background:#221104;display:flex;align-items:center;justify-content:center;color:#F0AF43;flex-shrink:0;">
              <i class="fa-solid fa-list-check"></i>
            </div>
            <div style="flex:1;">
              <div style="font-weight:800;font-size:13.5px;color:#221104;">Laporan Sesi Berjalan / Keseluruhan</div>
              <div style="font-size:11.5px;color:#81511D;">Cetak semua riwayat sesi aktif yang tercatat</div>
            </div>
          </button>

          <!-- List Rekapan Tersimpan -->
          ${rekapanList.map(rep => `
          <button onclick="document.getElementById('wali-print-choice-modal').remove();window.printRekapWali(${rep.id})" style="display:flex;align-items:center;gap:12px;padding:12px 16px;background:#ffffff;border:1.5px solid #10b981;border-radius:10px;cursor:pointer;text-align:left;transition:all 0.2s;">
            <div style="width:38px;height:38px;border-radius:8px;background:#064e3b;display:flex;align-items:center;justify-content:center;color:#a7f3d0;flex-shrink:0;">
              <i class="fa-solid fa-award"></i>
            </div>
            <div style="flex:1;min-width:0;">
              <div style="font-weight:800;font-size:13.5px;color:#065f46;">${escapeHtml(rep.judul_rekap)}</div>
              <div style="font-size:11.5px;color:#81511D;">${rep.total_sesi} Sesi • Rata Nilai: ${rep.rata_nilai || '-'}</div>
            </div>
            <i class="fa-solid fa-print" style="color:#10b981;"></i>
          </button>`).join('')}
        </div>
        <div style="margin-top:16px;text-align:right;">
          <button onclick="document.getElementById('wali-print-choice-modal').remove()" class="btn btn-secondary btn-sm" style="font-weight:700;">Tutup</button>
        </div>
      </div>
    `
    document.body.appendChild(modal)
  }

  window.printRapor = function(id, nama) {
    window.openPrintOptionsWali(id)
  }

  window.switchWaliTab = function(tabName) {
    const btnTerbaru = document.getElementById('wali-tab-btn-terbaru')
    const btnLampau = document.getElementById('wali-tab-btn-lampau')
    const contentTerbaru = document.getElementById('wali-tab-content-terbaru')
    const contentLampau = document.getElementById('wali-tab-content-lampau')

    if (tabName === 'terbaru') {
      if (btnTerbaru) {
        btnTerbaru.style.background = '#221104'
        btnTerbaru.style.color = '#F0AF43'
        btnTerbaru.style.borderColor = 'transparent'
      }
      if (btnLampau) {
        btnLampau.style.background = '#ffffff'
        btnLampau.style.color = '#4F280C'
        btnLampau.style.borderColor = 'rgba(129,81,29,0.3)'
      }
      if (contentTerbaru) contentTerbaru.style.display = 'block'
      if (contentLampau) contentLampau.style.display = 'none'
    } else {
      if (btnLampau) {
        btnLampau.style.background = '#221104'
        btnLampau.style.color = '#F0AF43'
        btnLampau.style.borderColor = 'transparent'
      }
      if (btnTerbaru) {
        btnTerbaru.style.background = '#ffffff'
        btnTerbaru.style.color = '#4F280C'
        btnTerbaru.style.borderColor = 'rgba(129,81,29,0.3)'
      }
      if (contentTerbaru) contentTerbaru.style.display = 'none'
      if (contentLampau) contentLampau.style.display = 'block'
    }
  }

  window.printRekapWali = function(rekapanId) {
    const data = window._currentWaliData
    if (!data) return
    const rep = (data.rekapan || []).find(r => Number(r.id) === Number(rekapanId))
    if (!rep) {
      alert('Data rekapan tidak ditemukan.')
      return
    }
    printRaporPeserta(data, { rekapan: rep })
  }

  window.toggleRekapSesiDetail = function(rekapanId) {
    const el = document.getElementById(`rekap-sesi-detail-${rekapanId}`)
    if (!el) return
    const isHidden = el.style.display === 'none'
    el.style.display = isHidden ? 'block' : 'none'
    const btnText = document.getElementById(`btn-toggle-text-${rekapanId}`)
    if (btnText) {
      btnText.textContent = isHidden ? 'Sembunyikan Rincian Sesi' : 'Lihat Rincian Sesi Rekapan Ini'
    }
  }
}

function renderResultCards(results, showToast) {
  const content = document.getElementById('wali-content')
  const total = results.length

  content.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;flex-wrap:wrap;gap:10px;">
      <h3 style="color:#1a0a02;font-size:1rem;font-weight:700;">
        <i class="fa-solid fa-users" style="color:#F0AF43;"></i> &nbsp;${total} Peserta Didik Ditemukan
      </h3>
    </div>
    <div style="display:flex;flex-direction:column;gap:16px;">
      ${results.map(p => buildResultCard(p)).join('')}
    </div>`
}

function buildResultCard(p) {
  const hasStats = p.total_hadir !== undefined && p.total_hadir !== null
  const totalHadir = Number(p.total_hadir || 0)
  const totalIzin  = Number(p.total_izin || 0)
  const totalSakit = Number(p.total_sakit || 0)
  const totalAlpa  = Number(p.total_alpa || 0)
  const totalSesi  = totalHadir + totalIzin + totalSakit + totalAlpa
  const pctHadir   = totalSesi > 0 ? Math.round((totalHadir / totalSesi) * 100) : 100

  const kelasLabel = p.nama_kelas || (p.jenis === 'privat' ? 'Program Privat' : '-')
  const statusHafalan = p.kitab_surat_terakhir
    ? `${p.kitab_surat_terakhir}${p.halaman_ayat_terakhir ? ' — ' + p.halaman_ayat_terakhir : ''}`
    : 'Belum ada catatan'
  const safeId = Number(p.id) || 0

  return `
  <div style="background:white;border:1px solid rgba(129,81,29,0.15);border-radius:16px;
    padding:20px 24px;box-shadow:0 4px 16px rgba(0,0,0,0.06);
    transition:all 0.25s;cursor:pointer;display:block;"
    onclick="openDetailWali(${safeId})"
    onmouseover="this.style.boxShadow='0 8px 32px rgba(240,175,67,0.2)';this.style.borderColor='rgba(240,175,67,0.4)'"
    onmouseout="this.style.boxShadow='0 4px 16px rgba(0,0,0,0.06)';this.style.borderColor='rgba(129,81,29,0.15)'">

    <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;">
      <!-- Profil -->
      <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:200px;">
        <div style="width:52px;height:52px;border-radius:50%;
          background:linear-gradient(135deg,#4F280C,#D4934E);flex-shrink:0;
          display:flex;align-items:center;justify-content:center;
          font-size:20px;font-weight:700;color:#fdf0e2;">
          ${escapeHtml((p.nama_lengkap || '?').charAt(0))}
        </div>
        <div>
          <div style="font-weight:700;color:#1a0a02;font-size:15px;">${escapeHtml(p.nama_lengkap || '-')}</div>
          <div style="font-size:12px;color:#81511D;margin-top:2px;">
            <i class="fa-solid fa-layer-group" style="color:#D4934E;"></i> ${escapeHtml(kelasLabel)}
          </div>
          <div style="font-size:12px;color:#81511D;margin-top:2px;">
            <i class="fa-solid fa-user-tie" style="color:#D4934E;"></i> ${escapeHtml(p.nama_mentor || 'Belum ditentukan')}
          </div>
        </div>
      </div>

      <!-- Stats -->
      <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center;">
        ${hasStats ? `
        <!-- Nilai -->
        <div style="text-align:center;min-width:72px;">
          <div style="font-size:22px;font-weight:800;color:${scoreColor(p.rata_nilai)};">${escapeHtml(p.rata_nilai || '-')}</div>
          <div style="font-size:10px;color:#81511D;text-transform:uppercase;letter-spacing:0.5px;">Rata Nilai</div>
        </div>
        <!-- Kehadiran -->
        <div style="text-align:center;min-width:72px;">
          <div style="font-size:22px;font-weight:800;color:${totalSesi === 0 ? '#81511D' : (pctHadir >= 80 ? '#10b981' : pctHadir >= 60 ? '#F0AF43' : '#e05c4b')};">
            ${totalSesi > 0 ? pctHadir + '%' : '-'}
          </div>
          <div style="font-size:10px;color:#81511D;text-transform:uppercase;letter-spacing:0.5px;">Kehadiran</div>
        </div>` : ''}
        <!-- Lihat Detail -->
        <button onclick="event.stopPropagation();openDetailWali(${safeId})"
          style="padding:9px 18px;border-radius:10px;border:none;cursor:pointer;
          background:linear-gradient(135deg,#d97706,#F0AF43);color:#1a0a02;
          font-weight:700;font-size:13px;white-space:nowrap;transition:all 0.2s;"
          onmouseover="this.style.opacity='0.85'" onmouseout="this.style.opacity='1'">
          <i class="fa-solid fa-eye"></i> Lihat Detail
        </button>
      </div>
    </div>

    ${hasStats ? `
    <!-- Bottom info -->
    <div style="margin-top:16px;padding-top:14px;border-top:1px solid rgba(129,81,29,0.1);
      display:flex;gap:20px;flex-wrap:wrap;">
      <div style="font-size:12.5px;color:#81511D;">
        <i class="fa-solid fa-book-quran" style="color:#F0AF43;"></i> 
        <strong style="color:#4F280C;">Hafalan Terakhir:</strong> ${escapeHtml(statusHafalan)}
      </div>
      <div style="font-size:12.5px;color:#81511D;">
        <i class="fa-regular fa-calendar-check" style="color:#10b981;"></i>
        <strong style="color:#4F280C;">Hadir:</strong> ${totalHadir}x 
        &nbsp;<i class="fa-regular fa-calendar-times" style="color:#F0AF43;"></i>
        <strong style="color:#4F280C;">Izin/Sakit:</strong> ${totalIzin + totalSakit}x
        &nbsp;<i class="fa-solid fa-triangle-exclamation" style="color:#e05c4b;font-size:11px;"></i>
        <strong style="color:#4F280C;">Alpa:</strong> ${totalAlpa}x
      </div>
    </div>` : ''}
  </div>`
}

function buildDetailHTML(data) {
  const { peserta, mentor, kelas, catatan_mentor } = data || {}

  // Deduplikasi data kemajuan, penilaian, dan kehadiran per tanggal agar aman dari dobel submit
  const dedupByDate = (list) => {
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

  const kemajuan = dedupByDate(data?.kemajuan)
  const penilaian = dedupByDate(data?.penilaian)
  const riwayat_kehadiran = dedupByDate(data?.riwayat_kehadiran)
  const rekapanList = data?.rekapan || []
  const latestRekapan = rekapanList[0] || null

  // Kumpulkan semua ID sesi yang sudah terekap di paket/bulan lampau
  const recappedSesiIds = new Set()
  rekapanList.forEach(r => {
    if (Array.isArray(r.sesi_ids)) {
      r.sesi_ids.forEach(sid => recappedSesiIds.add(Number(sid)))
    }
  })

  // Helper memeriksa apakah suatu sesi sudah masuk rekapan
  const isSesiInRekapan = (h) => {
    if (recappedSesiIds.has(Number(h.id))) return true
    for (const r of rekapanList) {
      if (Array.isArray(r.sesi_ids) && r.sesi_ids.length > 0) {
        if (r.sesi_ids.map(Number).includes(Number(h.id))) return true
      } else if (r.periode_bulan && String(h.tanggal || '').startsWith(r.periode_bulan)) {
        return true
      } else if (r.tanggal_mulai && r.tanggal_selesai && h.tanggal >= r.tanggal_mulai && h.tanggal <= r.tanggal_selesai) {
        return true
      }
    }
    return false
  }

  // Sesi Berjalan = Sesi yang BELUM masuk ke rekapan mana pun (mengulang dari paket baru)
  const sesiBerjalan = riwayat_kehadiran.filter(h => !isSesiInRekapan(h))
  const tanggalSesiBerjalan = new Set(sesiBerjalan.map(s => s.tanggal).filter(Boolean))

  const kemajuanBerjalan = kemajuan.filter(k => tanggalSesiBerjalan.has(k.tanggal))
  const penilaianBerjalan = penilaian.filter(n => tanggalSesiBerjalan.has(n.tanggal))

  // Simpan data sesi berjalan untuk digunakan di renderDetailCharts
  data._sesiBerjalan = sesiBerjalan
  data._penilaianBerjalan = penilaianBerjalan

  // Hitung metrik KHUSUS SESI BERJALAN (total hadir dikurangi sesi yang sudah terekap)
  const hadirCount = sesiBerjalan.filter(h => h.status_hadir === 'hadir').length
  const izinCount  = sesiBerjalan.filter(h => h.status_hadir === 'izin').length
  const sakitCount = sesiBerjalan.filter(h => h.status_hadir === 'sakit').length
  const alpaCount  = sesiBerjalan.filter(h => h.status_hadir === 'alpa' || (!['hadir','izin','sakit'].includes(h.status_hadir) && h.status_hadir)).length
  const totalKh    = hadirCount + izinCount + sakitCount + alpaCount
  const pctH       = totalKh > 0 ? Math.round((hadirCount / totalKh) * 100) : (sesiBerjalan.length === 0 ? 100 : 0)

  const validNilai = penilaianBerjalan.filter(n => n.nilai_angka !== null && n.nilai_angka !== undefined && !isNaN(parseFloat(n.nilai_angka)))
  const avgNilai = validNilai.length > 0
    ? (validNilai.reduce((s, n) => s + parseFloat(n.nilai_angka), 0) / validNilai.length).toFixed(1)
    : (sesiBerjalan.length === 0 && latestRekapan?.rata_nilai ? String(latestRekapan.rata_nilai) : '-')
  const kelasLabel = kelas?.nama_kelas || (peserta?.jenis === 'privat' ? 'Program Privat' : '-')

  return `
  <div style="padding:4px 0;color:#1a0a02;">
    <!-- Profile Header -->
    <div class="wali-student-card">
      <div class="wali-student-info-row">
        <div class="wali-student-avatar">
          ${escapeHtml(peserta?.nama_lengkap?.charAt(0) || '?')}
        </div>
        <div class="wali-student-meta">
          <h2 class="wali-student-name">${escapeHtml(peserta?.nama_lengkap || '-')}</h2>
          <div class="wali-student-tags">
            <span class="wali-tag"><i class="fa-solid fa-layer-group" style="color:#F0AF43;"></i> ${escapeHtml(kelasLabel)}</span>
            <span class="wali-tag"><i class="fa-solid fa-user-tie" style="color:#F0AF43;"></i> ${escapeHtml(mentor?.nama || 'Belum ditentukan')}</span>
            ${kelas?.hari_jadwal ? `<span class="wali-tag"><i class="fa-solid fa-calendar" style="color:#F0AF43;"></i> ${escapeHtml(kelas.hari_jadwal)} ${escapeHtml(kelas.jam_jadwal||'')}</span>` : ''}
          </div>
        </div>
      </div>
      <div class="wali-student-action-row">
        <button onclick="openPrintOptionsWali(${peserta?.id})" class="wali-print-btn">
          <i class="fa-solid fa-file-pdf"></i> Cetak / Simpan PDF
        </button>
      </div>
    </div>

    <!-- Tabs: Laporan Terbaru / Berjalan vs Arsip Rekapan Lampau -->
    <div style="display:flex;gap:10px;margin-bottom:20px;border-bottom:1.5px solid rgba(129,81,29,0.18);padding-bottom:12px;flex-wrap:wrap;">
      <button id="wali-tab-btn-terbaru" onclick="switchWaliTab('terbaru')" style="padding:10px 20px;border-radius:10px;border:none;font-weight:800;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:8px;background:#221104;color:#F0AF43;box-shadow:0 3px 10px rgba(0,0,0,0.15);transition:all 0.2s;">
        <i class="fa-solid fa-sparkles"></i> Laporan Terbaru / Berjalan
      </button>
      <button id="wali-tab-btn-lampau" onclick="switchWaliTab('lampau')" style="padding:10px 20px;border-radius:10px;border:1px solid rgba(129,81,29,0.3);font-weight:700;font-size:13.5px;cursor:pointer;display:inline-flex;align-items:center;gap:8px;background:#ffffff;color:#4F280C;transition:all 0.2s;">
        <i class="fa-solid fa-box-archive"></i> Riwayat Rekapan Lampau
        ${rekapanList.length > 0 ? `<span style="background:#F0AF43;color:#1a0a02;font-size:11px;font-weight:800;padding:2px 8px;border-radius:12px;">${rekapanList.length}</span>` : ''}
      </button>
    </div>

    <!-- TAB CONTENT 1: LAPORAN TERBARU / BERJALAN -->
    <div id="wali-tab-content-terbaru">
      <!-- Highlight Rekapan Terkini Jika Ada -->
      ${latestRekapan ? `
      <div style="background:#f0fdf4;border:1.5px solid #86efac;border-radius:12px;padding:16px 20px;margin-bottom:16px;box-shadow:0 4px 16px rgba(16,185,129,0.1);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
          <span style="font-weight:800;color:#166534;font-size:14.5px;display:inline-flex;align-items:center;gap:8px;">
            <i class="fa-solid fa-award" style="color:#10b981;"></i> Rekapan Terkini: ${escapeHtml(latestRekapan.judul_rekap)}
          </span>
          <button onclick="window.printRekapWali(${latestRekapan.id})" style="padding:6px 14px;background:#166534;color:#ffffff;border:none;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
            <i class="fa-solid fa-file-pdf"></i> Cetak Rapor Ini
          </button>
        </div>
        ${latestRekapan.catatan_evaluasi ? `<div class="qia-note" style="font-size:13px;color:#1e293b;line-height:1.6;margin-bottom:6px;"><strong>Evaluasi Mentor:</strong> ${escapeHtml(latestRekapan.catatan_evaluasi)}</div>` : ''}
        ${latestRekapan.rekomendasi ? `<div class="qia-note" style="font-size:13px;color:#166534;line-height:1.6;margin-bottom:4px;"><strong>Rekomendasi Kelanjutan:</strong> ${escapeHtml(latestRekapan.rekomendasi)}</div>` : ''}
        <div style="font-size:11.5px;color:#64748b;margin-top:6px;">
          ${latestRekapan.tanggal_mulai ? `Periode: ${formatDate(latestRekapan.tanggal_mulai)} s/d ${formatDate(latestRekapan.tanggal_selesai || latestRekapan.tanggal_mulai)} • ` : ''}Total ${latestRekapan.total_sesi} Sesi • Rata Nilai: <strong>${latestRekapan.rata_nilai || '-'}</strong>
        </div>
      </div>
      ` : ''}

      <!-- Status Periode / Paket Berjalan -->
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;flex-wrap:wrap;padding:0 2px;">
        <div style="font-size:13px;font-weight:800;color:#221104;display:flex;align-items:center;gap:8px;">
          <i class="fa-solid fa-clock-rotate-left" style="color:#F0AF43;"></i>
          ${peserta?.jenis === 'privat' 
            ? (latestRekapan ? `Sesi Paket Baru Berjalan: ${sesiBerjalan.length} Pertemuan` : `Sesi Paket Berjalan: ${sesiBerjalan.length} Pertemuan`)
            : `Sesi Periode Berjalan: ${sesiBerjalan.length} Pertemuan`}
        </div>
        ${rekapanList.length > 0 ? `
        <span style="font-size:11.5px;color:#81511D;background:#fdf0e2;border:1px solid rgba(129,81,29,0.2);padding:3px 10px;border-radius:12px;">
          <i class="fa-solid fa-check-double" style="color:#10b981;"></i> ${latestRekapan?.total_sesi || 0} sesi lampau telah selesai direkap
        </span>` : ''}
      </div>

      <!-- Stats Row (Khusus Sesi Berjalan) -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:12px;margin-bottom:20px;">
        ${[
          [avgNilai, 'Rata Nilai', scoreColor(parseFloat(avgNilai)), 'fa-star'],
          [pctH+'%', 'Kehadiran', pctH>=80?'#10b981':pctH>=60?'#F0AF43':'#e05c4b', 'fa-calendar-check'],
          [hadirCount, 'Total Hadir', '#10b981', 'fa-circle-check'],
          [(izinCount)+(sakitCount), 'Izin/Sakit', '#60a5fa', 'fa-memo-circle-info'],
          [alpaCount, 'Alpa', '#e05c4b', 'fa-circle-exclamation'],
          [validNilai.length, 'Total Penilaian', '#F0AF43', 'fa-clipboard-check'],
        ].map(([val,lbl,clr,icon]) => `
        <div style="background:white;border:1px solid rgba(129,81,29,0.12);border-radius:12px;padding:14px 16px;text-align:center;">
          <div style="font-size:24px;font-weight:800;color:${clr};margin-bottom:4px;">${val}</div>
          <div style="font-size:11px;color:#81511D;text-transform:uppercase;letter-spacing:0.5px;">${lbl}</div>
        </div>`).join('')}
      </div>

      <!-- Charts -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px;margin-bottom:20px;">
        <div style="background:white;border:1px solid rgba(129,81,29,0.12);border-radius:12px;padding:16px;">
          <div style="font-size:13px;font-weight:700;color:#1a0a02;margin-bottom:12px;">
            <i class="fa-solid fa-chart-line" style="color:#F0AF43;"></i> Tren Nilai
          </div>
          <canvas id="chart-nilai" height="160"></canvas>
        </div>
        <div style="background:white;border:1px solid rgba(129,81,29,0.12);border-radius:12px;padding:16px;">
          <div style="font-size:13px;font-weight:700;color:#1a0a02;margin-bottom:12px;">
            <i class="fa-solid fa-chart-pie" style="color:#10b981;"></i> Rekap Kehadiran Sesi Berjalan
          </div>
          <canvas id="chart-kehadiran" height="160"></canvas>
        </div>
      </div>

      <!-- Kemajuan Hafalan Sesi Berjalan -->
      <div style="background:white;border:1px solid rgba(129,81,29,0.12);border-radius:12px;padding:16px;margin-bottom:16px;">
        <h4 style="color:#1a0a02;margin-bottom:14px;font-size:14px;">
          <i class="fa-solid fa-book-quran" style="color:#F0AF43;"></i> Riwayat Kemajuan Hafalan
        </h4>
        ${kemajuanBerjalan.length === 0 ? `
          <div style="padding:12px 14px;background:#fdf8f3;border-radius:8px;font-size:13px;color:#81511D;line-height:1.6;">
            ${latestRekapan?.capaian_hafalan 
              ? `<strong>Capaian hafalan terakhir paket lalu:</strong> <span class="qia-note" style="display:inline-block;vertical-align:top;">${escapeHtml(latestRekapan.capaian_hafalan)}</span> <span style="display:block;font-size:11.5px;color:#81511D;margin-top:2px;">(Belum ada catatan hafalan baru di sesi berjalan ini)</span>` 
              : 'Belum ada catatan kemajuan hafalan pada sesi berjalan.'}
          </div>` :
          `<div style="display:flex;flex-direction:column;gap:0;">
            ${kemajuanBerjalan.slice(0,10).map((k,i) => `
            <div style="display:flex;align-items:flex-start;gap:14px;padding:12px 0;
              border-bottom:${i<(kemajuanBerjalan.length-1)?'1px solid rgba(129,81,29,0.1)':'none'};">
              <div style="width:32px;height:32px;border-radius:50%;
                background:${k.status_kelancaran==='lancar'?'rgba(16,185,129,0.15)':k.status_kelancaran==='cukup'?'rgba(240,175,67,0.15)':'rgba(239,68,68,0.15)'};
                display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                <span class="ms" style="font-size:18px;color:${k.status_kelancaran==='lancar'?'#10b981':k.status_kelancaran==='cukup'?'#F0AF43':'#ef4444'};">
                  ${k.status_kelancaran==='lancar'?'check_circle':k.status_kelancaran==='cukup'?'help':'replay'}
                </span>
              </div>
              <div style="flex:1;">
                <div style="font-weight:600;color:#1a0a02;font-size:13.5px;">
                  ${k.kitab_surat} ${k.halaman_ayat ? '— '+k.halaman_ayat : ''}
                </div>
                ${k.catatan_hafalan ? `<div class="qia-note" style="font-size:12px;color:#81511D;margin-top:2px;font-style:italic;">"${escapeHtml(k.catatan_hafalan)}"</div>` : ''}
              </div>
              <div style="font-size:11px;color:#81511D;white-space:nowrap;">${formatDate(k.tanggal)}</div>
            </div>`).join('')}
          </div>`}
      </div>

      <!-- Riwayat Kehadiran & Materi Sesi Berjalan -->
      <div style="background:white;border:1px solid rgba(129,81,29,0.12);border-radius:12px;padding:16px;margin-bottom:16px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
          <h4 style="color:#1a0a02;margin:0;font-size:14px;">
            <i class="fa-solid fa-calendar-days" style="color:#10b981;"></i> Riwayat Sesi Kehadiran & Materi (Sesi Berjalan)
          </h4>
          <span style="font-size:12px;color:#81511D;font-weight:700;background:#fdf0e2;padding:2px 8px;border-radius:10px;">
            ${sesiBerjalan.length} Sesi Aktif
          </span>
        </div>
        ${sesiBerjalan.length === 0 ? `
          <div style="text-align:center;padding:24px 16px;background:#fdf8f3;border:1px dashed rgba(129,81,29,0.25);border-radius:10px;color:#81511D;font-size:13px;line-height:1.6;">
            <i class="fa-solid fa-circle-check" style="color:#10b981;margin-right:6px;font-size:16px;"></i>
            Semua pertemuan pada paket sebelumnya (${latestRekapan?.judul_rekap || 'Paket'}) telah selesai direkap.<br>
            Belum ada sesi baru untuk paket berikutnya. Rincian sesi lampau dapat dilihat pada tab <strong>Riwayat Rekapan Lampau</strong> di atas.
          </div>
        ` : `
          <div style="overflow-x:auto;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
              <thead>
                <tr style="background:#f8f4ee;">
                  <th style="padding:9px 12px;text-align:left;color:#4F280C;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;border-bottom:1px solid rgba(129,81,29,0.12);">Tanggal</th>
                  <th style="padding:9px 12px;text-align:left;color:#4F280C;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;border-bottom:1px solid rgba(129,81,29,0.12);">Status</th>
                  <th style="padding:9px 12px;text-align:left;color:#4F280C;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;border-bottom:1px solid rgba(129,81,29,0.12);">Materi Pembahasan</th>
                  <th style="padding:9px 12px;text-align:left;color:#4F280C;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;font-weight:700;border-bottom:1px solid rgba(129,81,29,0.12);">Catatan</th>
                </tr>
              </thead>
              <tbody>
                ${sesiBerjalan.slice(0,20).map((kh,i) => `
                <tr style="border-bottom:1px solid rgba(129,81,29,0.07);${i%2===1?'background:#fdf8f3;':''}">
                  <td style="padding:9px 12px;color:#1a0a02;">${formatDate(kh.tanggal)}</td>
                  <td style="padding:9px 12px;">${statusBadge(kh.status_hadir)}</td>
                  <td style="padding:9px 12px;color:#4F280C;">${kh.materi_pembahasan||'-'}</td>
                  <td class="qia-note" style="padding:9px 12px;color:#81511D;font-size:12px;font-style:italic;">${escapeHtml(kh.catatan_sesi||kh.perkembangan_materi||'-')}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>`}
      </div>

      <!-- Catatan Mentor -->
      ${(catatan_mentor||[]).length > 0 ? `
      <div style="background:white;border:1px solid rgba(129,81,29,0.12);border-radius:12px;padding:16px;">
        <h4 style="color:#1a0a02;margin-bottom:14px;font-size:14px;">
          <i class="fa-solid fa-comment-dots" style="color:#60a5fa;"></i> Catatan Ustadz/Ustadzah
        </h4>
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${(catatan_mentor||[]).slice(0,5).map(c => `
          <div style="background:#f8f4ee;border-left:3px solid #F0AF43;border-radius:0 10px 10px 0;padding:12px 16px;">
            <div style="font-size:11px;color:#81511D;margin-bottom:4px;">${formatDate(c.tanggal)}</div>
            <div class="qia-note" style="font-size:13.5px;color:#1a0a02;line-height:1.7;">${escapeHtml(c.isi_catatan)}</div>
          </div>`).join('')}
        </div>
      </div>` : ''}
    </div>

    <!-- TAB CONTENT 2: RIWAYAT REKAPAN LAMPAU -->
    <div id="wali-tab-content-lampau" style="display:none;">
      ${rekapanList.length === 0 ? `
      <div style="text-align:center;padding:48px 20px;background:white;border:1.5px dashed rgba(129,81,29,0.25);border-radius:14px;">
        <div style="font-size:44px;margin-bottom:12px;">📚</div>
        <h4 style="margin:0 0 8px;color:#221104;font-size:16px;font-weight:800;">Belum Ada Arsip Rekapan Lampau</h4>
        <p style="margin:0 auto;font-size:13px;color:#81511D;line-height:1.6;max-width:440px;">
          Seluruh aktivitas ananda saat ini masih tercatat di <strong>Laporan Terbaru / Berjalan</strong>. Rekapan bulanan atau rekapan paket yang telah selesai akan diarsipkan di sini setelah mentor menerbitkan rekapan resmi.
        </p>
      </div>
      ` : `
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div style="font-size:13px;color:#81511D;">
          Berikut arsip rekapan resmi perkembangan ananda <strong>${escapeHtml(peserta?.nama_lengkap || '')}</strong>:
        </div>
        ${rekapanList.map(rep => {
          // Cari sesi-sesi yang masuk rekapan ini
          const sesiIds = Array.isArray(rep.sesi_ids) ? rep.sesi_ids.map(Number) : []
          let matchingSesi = []
          if (sesiIds.length > 0) {
            matchingSesi = riwayat_kehadiran.filter(h => sesiIds.includes(Number(h.id)))
          } else if (rep.periode_bulan) {
            matchingSesi = riwayat_kehadiran.filter(h => String(h.tanggal || '').startsWith(rep.periode_bulan))
          } else if (rep.tanggal_mulai && rep.tanggal_selesai) {
            matchingSesi = riwayat_kehadiran.filter(h => h.tanggal >= rep.tanggal_mulai && h.tanggal <= rep.tanggal_selesai)
          }

          return `
          <div style="background:white;border:1.5px solid rgba(129,81,29,0.18);border-radius:14px;padding:20px;box-shadow:0 4px 16px rgba(0,0,0,0.05);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid rgba(129,81,29,0.12);">
              <div>
                <span style="font-size:16px;font-weight:800;color:#221104;display:inline-flex;align-items:center;gap:8px;">
                  <i class="fa-solid fa-award" style="color:#10b981;"></i> ${escapeHtml(rep.judul_rekap)}
                </span>
                <div style="font-size:12px;color:#81511D;margin-top:2px;">
                  ${rep.tanggal_mulai ? `Periode: ${formatDate(rep.tanggal_mulai)} s/d ${formatDate(rep.tanggal_selesai || rep.tanggal_mulai)} • ` : ''}Total ${rep.total_sesi} Sesi
                </div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button onclick="window.printRekapWali(${rep.id})" style="padding:8px 14px;background:#221104;color:#F0AF43;border:none;border-radius:8px;font-size:12px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
                  <i class="fa-solid fa-file-pdf"></i> Cetak PDF Rapor
                </button>
              </div>
            </div>

            <!-- Stats Ringkas -->
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:10px;margin:14px 0;">
              <div style="background:#f8f4ee;padding:10px;border-radius:8px;text-align:center;">
                <div style="font-size:18px;font-weight:800;color:#10b981;">${rep.total_hadir || 0}</div>
                <div style="font-size:10px;color:#81511D;text-transform:uppercase;">Hadir</div>
              </div>
              <div style="background:#f8f4ee;padding:10px;border-radius:8px;text-align:center;">
                <div style="font-size:18px;font-weight:800;color:#F0AF43;">${(rep.total_izin||0)+(rep.total_sakit||0)}</div>
                <div style="font-size:10px;color:#81511D;text-transform:uppercase;">Izin/Sakit</div>
              </div>
              <div style="background:#f8f4ee;padding:10px;border-radius:8px;text-align:center;">
                <div style="font-size:18px;font-weight:800;color:#e05c4b;">${rep.total_alpa || 0}</div>
                <div style="font-size:10px;color:#81511D;text-transform:uppercase;">Alpa</div>
              </div>
              <div style="background:#f8f4ee;padding:10px;border-radius:8px;text-align:center;">
                <div style="font-size:18px;font-weight:800;color:#221104;">${rep.rata_nilai || '-'}</div>
                <div style="font-size:10px;color:#81511D;text-transform:uppercase;">Rata Nilai</div>
              </div>
            </div>

            ${rep.capaian_hafalan ? `
            <div class="qia-note" style="font-size:12.5px;color:#4F280C;margin-bottom:8px;">
              <strong>Capaian Hafalan Terakhir:</strong> ${escapeHtml(rep.capaian_hafalan)}
            </div>` : ''}

            ${rep.catatan_evaluasi ? `
            <div class="qia-note" style="background:#fdf8f3;border-left:3px solid #10b981;border-radius:0 8px 8px 0;padding:10px 14px;font-size:13px;color:#1a0a02;line-height:1.6;margin-bottom:8px;">
              <strong>Evaluasi Mentor:</strong> ${escapeHtml(rep.catatan_evaluasi)}
            </div>` : ''}

            ${rep.rekomendasi ? `
            <div class="qia-note" style="background:#f0fdf4;border-left:3px solid #059669;border-radius:0 8px 8px 0;padding:10px 14px;font-size:13px;color:#166534;line-height:1.6;margin-bottom:12px;">
              <strong>Rekomendasi Kelanjutan:</strong> ${escapeHtml(rep.rekomendasi)}
            </div>` : ''}

            <!-- Tombol Toggle Rincian Sesi -->
            <div style="margin-top:10px;">
              <button onclick="window.toggleRekapSesiDetail(${rep.id})" style="background:none;border:none;color:#81511D;font-weight:800;font-size:12.5px;cursor:pointer;padding:0;text-decoration:underline;">
                <span id="btn-toggle-text-${rep.id}">Lihat Rincian Sesi Rekapan Ini</span>
              </button>
            </div>

            <!-- Rincian Sesi (Collapsible) -->
            <div id="rekap-sesi-detail-${rep.id}" style="display:none;margin-top:12px;padding-top:12px;border-top:1px dashed rgba(129,81,29,0.2);">
              <h5 style="margin:0 0 10px;font-size:12px;color:#4F280C;text-transform:uppercase;letter-spacing:0.5px;">Daftar Sesi Rekapan:</h5>
              ${matchingSesi.length === 0 ? '<div style="font-size:12px;color:#81511D;">Tidak ada data detail sesi.</div>' : `
              <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;font-size:12px;">
                  <thead>
                    <tr style="background:#f8f4ee;">
                      <th style="padding:6px 10px;text-align:left;color:#4F280C;">Tanggal</th>
                      <th style="padding:6px 10px;text-align:left;color:#4F280C;">Status</th>
                      <th style="padding:6px 10px;text-align:left;color:#4F280C;">Materi</th>
                      <th style="padding:6px 10px;text-align:left;color:#4F280C;">Catatan Sesi</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${matchingSesi.map(s => `
                    <tr style="border-bottom:1px solid rgba(129,81,29,0.08);">
                      <td style="padding:6px 10px;">${formatDate(s.tanggal)}</td>
                      <td style="padding:6px 10px;">${statusBadge(s.status_hadir)}</td>
                      <td style="padding:6px 10px;">${escapeHtml(s.materi_pembahasan || '-')}</td>
                      <td class="qia-note" style="padding:6px 10px;color:#81511D;font-style:italic;">${escapeHtml(s.catatan_sesi || s.perkembangan_materi || '-')}</td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>`}
            </div>
          </div>`
        }).join('')}
      </div>`}
    </div>
  </div>`
}

async function renderDetailCharts(pesertaId, data) {
  try {
    const charts = await waliService.getChartDataPeserta(pesertaId)
    // Chart Nilai (gunakan sesi berjalan jika ada)
    const rawNilai = Array.isArray(data?._penilaianBerjalan)
      ? data._penilaianBerjalan
      : (charts.penilaian || [])
    const nilaiData = rawNilai.filter(n => n.nilai_angka !== null && n.nilai_angka !== undefined && !isNaN(parseFloat(n.nilai_angka))).slice(-12)
    const chartNilaiEl = document.getElementById('chart-nilai')
    if (nilaiData.length > 0 && chartNilaiEl) {
      new Chart(chartNilaiEl, {
        type: 'line',
        data: {
          labels: nilaiData.map(n => formatDateShort(n.tanggal)),
          datasets: [{
            label: 'Nilai',
            data: nilaiData.map(n => n.nilai_angka),
            borderColor: '#F0AF43', backgroundColor: 'rgba(240,175,67,0.15)',
            tension: 0.4, fill: true, pointRadius: 4,
          }]
        },
        options: {
          responsive: true, plugins: { legend: { display: false } },
          scales: {
            y: { min: 0, max: 100, grid: { color: 'rgba(0,0,0,0.05)' } },
            x: { grid: { display: false } }
          }
        }
      })
    } else if (chartNilaiEl && chartNilaiEl.parentElement) {
      chartNilaiEl.parentElement.innerHTML = `
        <div style="font-size:13px;font-weight:700;color:#1a0a02;margin-bottom:12px;">
          <i class="fa-solid fa-chart-line" style="color:#F0AF43;"></i> Tren Nilai
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:140px;color:#81511D;opacity:0.75;font-size:12.5px;">
          <i class="fa-solid fa-chart-line" style="font-size:26px;margin-bottom:8px;color:#d97706;"></i>
          Belum ada riwayat penilaian di sesi berjalan
        </div>`
    }

    // Chart Kehadiran (gunakan sesi berjalan jika ada)
    let hadir = 0, izin = 0, sakit = 0, alpa = 0
    if (Array.isArray(data?._sesiBerjalan)) {
      hadir = data._sesiBerjalan.filter(h => h.status_hadir === 'hadir').length
      izin  = data._sesiBerjalan.filter(h => h.status_hadir === 'izin').length
      sakit = data._sesiBerjalan.filter(h => h.status_hadir === 'sakit').length
      alpa  = data._sesiBerjalan.filter(h => h.status_hadir === 'alpa' || (!['hadir','izin','sakit'].includes(h.status_hadir) && h.status_hadir)).length
    } else {
      const kh = data?.kehadiran_summary || {}
      hadir = kh.hadir || 0
      izin  = kh.izin || 0
      sakit = kh.sakit || 0
      alpa  = kh.alpa || 0
    }
    const totalKh = hadir + izin + sakit + alpa
    const chartKehadiranEl = document.getElementById('chart-kehadiran')
    if (totalKh > 0 && chartKehadiranEl) {
      new Chart(chartKehadiranEl, {
        type: 'doughnut',
        data: {
          labels: ['Hadir', 'Izin', 'Sakit', 'Alpa'],
          datasets: [{
            data: [hadir, izin, sakit, alpa],
            backgroundColor: ['#10b981','#F0AF43','#60a5fa','#e05c4b'],
          }]
        },
        options: {
          responsive: true, cutout: '65%',
          plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, padding: 12, font: { size: 12 } } } }
        }
      })
    } else if (chartKehadiranEl && chartKehadiranEl.parentElement) {
      chartKehadiranEl.parentElement.innerHTML = `
        <div style="font-size:13px;font-weight:700;color:#1a0a02;margin-bottom:12px;">
          <i class="fa-solid fa-chart-pie" style="color:#10b981;"></i> Rekap Kehadiran
        </div>
        <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:140px;color:#81511D;opacity:0.75;font-size:12.5px;">
          <i class="fa-solid fa-calendar-check" style="font-size:26px;margin-bottom:8px;color:#10b981;"></i>
          Belum ada sesi pada paket berjalan
        </div>`
    }
  } catch(e) { /* chart tidak critical */ }
}

// ── Helpers ─────────────────────────────────────────────────
function scoreColor(v) {
  v = parseFloat(v)
  if (isNaN(v)) return '#81511D'
  if (v >= 80) return '#10b981'
  if (v >= 65) return '#F0AF43'
  return '#e05c4b'
}

function statusBadge(status) {
  const map = {
    hadir: ['check_circle', '#10b981', 'rgba(16,185,129,0.12)', 'Hadir'],
    izin:  ['description',  '#F0AF43',  'rgba(240,175,67,0.12)', 'Izin'],
    sakit: ['sick',         '#60a5fa',  'rgba(59,130,246,0.12)', 'Sakit'],
    alpa:  ['cancel',       '#e05c4b',  'rgba(239,68,68,0.12)',  'Alpa'],
  }
  const [icon, clr, bg, label] = map[status] || ['help', '#81511D', 'rgba(0,0,0,0.06)', status]
  return `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px;
    border-radius:20px;background:${bg};color:${clr};font-size:12px;font-weight:600;">
    <span class="ms" style="font-size:15px;">${icon}</span> ${label}</span>`
}

function formatDate(d) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('id-ID', { day:'numeric', month:'short', year:'numeric' })
}

function formatDateShort(d) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('id-ID', { day:'numeric', month:'short' })
}

function escapeHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
