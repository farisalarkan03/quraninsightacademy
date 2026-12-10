// ============================================================
// QIA — Portal Admin (Dashboard + Kelas + Spreadsheet Editor + Export)
// src/pages/admin.js
// ============================================================

import '@/styles/main.css'
import '@/styles/spreadsheet.css'
import { authService, adminService, PAKET_PRIVAT_LIST, getPaketPrivat, REKENING_QIA } from '@/lib/supabase.js'
import { exportToCSV, exportToExcel, exportToJSON, exportAllToExcel } from '@/lib/export-utils.js'

// ── State ───────────────────────────────────────────────────
let state = {
  profile: null,
  stats: null,
  activeView: 'dashboard',
  // Spreadsheet
  ssActiveTab: 'peserta_bimbel',
  ssData: { peserta_bimbel: [], peserta_privat: [], mentor: [], kelas: [], kehadiran: [], kemajuan: [], penilaian: [] },
  ssDirtyRows: new Set(),
  ssNewRows: [],
  ssSortCol: null,
  ssSortDir: 'asc',
  ssFilter: '',
}

export async function renderAdmin(app, navigate, showToast) {
  document.title = 'Portal Admin — Quran Insight Academy'
  try {
    state.profile = await authService.getProfile()
    if (!state.profile || state.profile.role !== 'admin') {
      renderAdminLogin(app, navigate, showToast)
      return
    }
  } catch {
    renderAdminLogin(app, navigate, showToast)
    return
  }

  app.innerHTML = buildAdminShell()
  attachAdminEvents(navigate, showToast)
  await loadAdminStats(showToast)
  renderAdminView('dashboard', showToast)
}

function renderAdminLogin(app, navigate, showToast) {
  app.innerHTML = `
  <div class="login-page">
    <div class="login-card">
      <div class="login-logo">
        <div class="login-logo-icon"><span class="ms" style="font-size:36px;color:#221104;">menu_book</span></div>
        <h1>Portal Admin QIA</h1>
        <p>Manajemen Peserta Didik, Asatidz & Kelas</p>
      </div>

      <form id="admin-login-form">
        <div class="form-group">
          <label class="form-label">Email Administrator</label>
          <input type="email" id="admin-login-email" class="form-control" placeholder="admin@qia.id" required />
        </div>
        <div class="form-group">
          <label class="form-label">Password</label>
          <input type="password" id="admin-login-pwd" class="form-control" placeholder="••••••••" required />
        </div>
        <button type="submit" class="btn btn-primary" id="btn-submit-login" style="width:100%;margin-top:16px;padding:12px;">
          <i class="fa-solid fa-right-to-bracket mr-1"></i> Masuk Admin
        </button>
      </form>

      <div style="text-align:center;margin-top:20px;">
        <button onclick="window.navigate('/')" style="background:none;border:none;color:#c9a87a;font-size:13px;cursor:pointer;">
          <i class="fa-solid fa-arrow-left mr-1"></i> Kembali ke Beranda
        </button>
      </div>
    </div>
  </div>`

  const form = document.getElementById('admin-login-form')
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const email = document.getElementById('admin-login-email').value
    const pwd   = document.getElementById('admin-login-pwd').value
    const btn   = document.getElementById('btn-submit-login')
    btn.disabled = true
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Masuk…'
    try {
      const loginData = await authService.login(email, pwd)
      const user = loginData?.user
      if (!user) throw new Error('Login gagal, coba lagi.')

      // WAJIB verifikasi role dari database. Jangan pernah mengasumsikan admin
      // hanya karena login berhasil — user mentor juga bisa login.
      const dbProfile = await authService.getProfile()
      if (!dbProfile || dbProfile.role !== 'admin' || dbProfile.status !== 'aktif') {
        await authService.logout()
        throw new Error('Akun ini tidak memiliki akses administrator.')
      }
      state.profile = dbProfile

      showToast('Berhasil masuk sebagai Admin!', 'success')
      app.innerHTML = buildAdminShell()
      attachAdminEvents(navigate, showToast)
      await loadAdminStats(showToast)
      renderAdminView('dashboard', showToast)
    } catch (err) {
      showToast('Gagal masuk: ' + err.message, 'error')
      btn.disabled = false
      btn.innerHTML = '<i class="fa-solid fa-right-to-bracket mr-1"></i> Masuk Admin'
    }
  })

}


function buildAdminShell() {
  return `
<div class="portal-layout">
  <button class="sidebar-toggle" id="sidebar-toggle"><i class="fa-solid fa-bars"></i></button>
  <div class="sidebar-overlay" id="sidebar-overlay"></div>

  <aside class="sidebar" id="sidebar">
    <div class="sidebar-logo">
      <div class="sidebar-logo-icon"><span class="ms" style="font-size:20px;color:#221104;">menu_book</span></div>
      <div class="sidebar-logo-text"><h1>QIA Admin</h1><p>Portal Administrator</p></div>
    </div>
    <nav class="sidebar-nav">
      <div class="sidebar-nav-label">Dashboard</div>
      <div class="nav-item active" data-view="dashboard" id="nav-dashboard">
        <i class="fa-solid fa-chart-pie"></i> Dashboard
      </div>
      <div class="sidebar-nav-label">Manajemen</div>
      <div class="nav-item" data-view="mentor" id="nav-mentor">
        <i class="fa-solid fa-chalkboard-user"></i> Mentor
      </div>
      <div class="nav-item" data-view="kelas" id="nav-kelas">
        <i class="fa-solid fa-door-open"></i> Kelas (Bimbel)
      </div>
      <div class="nav-item" data-view="privat" id="nav-privat">
        <i class="fa-solid fa-user"></i> Peserta Privat
      </div>
      <div class="nav-item" data-view="bimbel" id="nav-bimbel">
        <i class="fa-solid fa-people-group"></i> Peserta Bimbel
      </div>
      <div class="nav-item" data-view="pembayaran" id="nav-pembayaran">
        <i class="fa-solid fa-money-bill-wave"></i> Pembayaran
      </div>
      <div class="sidebar-nav-label">Data & Ekspor</div>
      <div class="nav-item" data-view="spreadsheet" id="nav-spreadsheet">
        <i class="fa-solid fa-table"></i> Spreadsheet Editor
        <span class="nav-badge">Bulk</span>
      </div>
      <div class="nav-item" data-view="export" id="nav-export">
        <i class="fa-solid fa-file-export"></i> Export Data
      </div>
      <div class="sidebar-nav-label">Sistem</div>
      <div class="nav-item" data-view="activity" id="nav-activity">
        <i class="fa-solid fa-clock-rotate-left"></i> Log Aktivitas
      </div>
    </nav>
    <div class="sidebar-user">
      <div class="user-avatar" id="user-avatar">A</div>
      <div class="user-info">
        <div class="user-name" id="user-name">Admin</div>
        <div class="user-role" style="color:#F0AF43;">Administrator</div>
      </div>
      <button class="btn-logout" id="btn-logout"><i class="fa-solid fa-right-from-bracket"></i></button>
    </div>
  </aside>

  <main class="main-content" id="main-content"></main>
</div>

<!-- Generic Modal -->
<div class="modal-backdrop" id="admin-modal">
  <div class="modal" id="admin-modal-inner">
    <div class="modal-header">
      <span class="modal-title" id="admin-modal-title"></span>
      <button class="modal-close" id="admin-modal-close"><i class="fa-solid fa-xmark"></i></button>
    </div>
    <div id="admin-modal-body"></div>
    <div class="modal-footer" id="admin-modal-footer"></div>
  </div>
</div>`
}

function attachAdminEvents(navigate, showToast) {
  document.getElementById('sidebar-toggle').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open')
    document.getElementById('sidebar-overlay').classList.toggle('show')
  })
  document.getElementById('sidebar-overlay').addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open')
    document.getElementById('sidebar-overlay').classList.remove('show')
  })
  document.querySelectorAll('.nav-item[data-view]').forEach(item => {
    item.addEventListener('click', () => renderAdminView(item.dataset.view, showToast))
  })
  document.getElementById('btn-logout').addEventListener('click', async () => {
    await authService.logout(); navigate('/')
  })
  document.getElementById('admin-modal-close').addEventListener('click', closeModal)
  document.getElementById('admin-modal').addEventListener('click', function(e) { if (e.target===this) closeModal() })
}

function setActiveNav(view) {
  document.querySelectorAll('.nav-item[data-view]').forEach(el => el.classList.remove('active'))
  document.getElementById('nav-'+view)?.classList.add('active')
}

function renderAdminView(view, showToast) {
  state.activeView = view
  setActiveNav(view)
  const main = document.getElementById('main-content')
  document.getElementById('sidebar').classList.remove('open')
  document.getElementById('sidebar-overlay').classList.remove('show')

  switch(view) {
    case 'dashboard':
      renderAdminDashboard(main, showToast)
      loadAdminStats(showToast).then(() => {
        if (state.activeView === 'dashboard') renderAdminDashboard(main, showToast)
      })
      break
    case 'mentor':      renderMentorManage(main, showToast);            break
    case 'kelas':       renderKelasManage(main, showToast);             break
    case 'privat':      renderPesertaManage(main, showToast, 'privat'); break
    case 'bimbel':      renderPesertaManage(main, showToast, 'bimbel'); break
    case 'pembayaran':  renderPembayaranManage(main, showToast);          break
    case 'spreadsheet': renderSpreadsheet(main, showToast);      break
    case 'export':      renderExport(main, showToast);           break
    case 'activity':    renderActivity(main, showToast);         break
    default: renderAdminDashboard(main, showToast)
  }
  window.renderAdminView = (v) => renderAdminView(v, showToast)
}

async function loadAdminStats(showToast) {
  try {
    state.stats = await adminService.getDashboardStats()
    const nameEl = document.getElementById('user-name')
    if (nameEl) nameEl.textContent = state.profile?.nama || 'Admin'
    const avatarEl = document.getElementById('user-avatar')
    if (avatarEl) avatarEl.textContent = (state.profile?.nama||'A').charAt(0)
  } catch(e) {
    if (showToast) showToast('Gagal load stats: ' + e.message, 'error')
  }
}

// ── DASHBOARD ────────────────────────────────────────────────
function renderAdminDashboard(main, showToast) {
  const s = state.stats || {}
  main.innerHTML = `
  <div class="page-header">
    <div>
      <div class="page-title">Dashboard <span>Admin</span></div>
      <div class="page-breadcrumb">${new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</div>
    </div>
    <button class="btn btn-primary" onclick="renderAdminView('spreadsheet')">
      <i class="fa-solid fa-table"></i> Buka Spreadsheet Editor
    </button>
  </div>

  <div class="grid-4" style="margin-bottom:24px;">
    ${[
      [s.total_peserta||0, 'Total Peserta Didik', 'fa-users', 'stat-icon-gold'],
      [s.total_bimbel||0,  'Peserta Didik Bimbel', 'fa-chalkboard-user', 'stat-icon-emerald'],
      [s.total_privat||0,  'Peserta Didik Privat', 'fa-user-graduate', 'stat-icon-brown'],
      [s.total_mentor||0,  'Mentor Aktif', 'fa-person-chalkboard', 'stat-icon-blue'],
      [s.total_kelas||0,   'Kelas Aktif', 'fa-door-open', 'stat-icon-gold'],
      [s.hadir_hari_ini||0,'Hadir Hari Ini', 'fa-calendar-check', 'stat-icon-emerald'],
      [s.absensi_hari_ini||0,'Sesi Hari Ini','fa-clipboard-list','stat-icon-brown'],
      [s.rata_nilai_bulan_ini||0,'Rata Nilai Bulan Ini','fa-star','stat-icon-blue'],
    ].map(([val,lbl,icon,cls]) => `
    <div class="stat-card anim-fadeInUp">
      <div class="stat-icon ${cls}"><i class="fa-solid ${icon}" style="color:white;"></i></div>
      <div><div class="stat-value">${val}</div><div class="stat-label">${lbl}</div></div>
    </div>`).join('')}
  </div>

  <!-- Quick actions -->
  <div class="grid-3" style="margin-bottom:24px;">
    ${[
      ['fa-chalkboard-user','Tambah Mentor','Daftarkan ustadz/ustadzah baru','btn-gold','mentor'],
      ['fa-door-open','Buat Kelas Baru','Tambah kelas bimbel & assign mentor','btn-emerald','kelas'],
      ['fa-user-plus','Tambah Peserta Didik','Daftarkan peserta didik baru','btn-blue','peserta'],
      ['fa-table','Spreadsheet Editor','Edit data secara massal','btn-gold','spreadsheet'],
      ['fa-file-export','Export Data','Download data ke Excel/CSV','btn-brown','export'],
      ['fa-clock-rotate-left','Log Aktivitas','Lihat riwayat aksi admin & mentor','btn-gray','activity'],
    ].map(([icon,title,desc,cls,view])=>`
    <button onclick="renderAdminView('${view}')"
      style="background:var(--bg-card);border:1px solid var(--border-dark);border-radius:var(--radius);
      padding:20px;cursor:pointer;text-align:left;font-family:inherit;transition:all 0.25s;"
      onmouseover="this.style.borderColor='var(--gold-500)';this.style.transform='translateY(-2px)'"
      onmouseout="this.style.borderColor='var(--border-dark)';this.style.transform=''">
      <i class="fa-solid ${icon}" style="font-size:22px;color:#F0AF43;margin-bottom:10px;display:block;"></i>
      <div style="font-weight:700;color:var(--cream-100);font-size:14px;margin-bottom:4px;">${title}</div>
      <div style="font-size:12px;color:var(--text-card-muted);">${desc}</div>
    </button>`).join('')}
  </div>

  <!-- Charts Ringkasan & Analitik -->
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:20px;margin-bottom:24px;">
    <div class="card">
      <h3 style="color:var(--cream-100);font-size:14px;margin-bottom:14px;display:flex;align-items:center;gap:8px;">
        <i class="fa-solid fa-chart-pie" style="color:#F0AF43;"></i> Distribusi Peserta Didik
      </h3>
      <div style="position:relative;height:210px;display:flex;align-items:center;justify-content:center;">
        <canvas id="admin-chart-distribusi"></canvas>
      </div>
    </div>
    <div class="card">
      <h3 style="color:var(--cream-100);font-size:14px;margin-bottom:14px;display:flex;align-items:center;gap:8px;">
        <i class="fa-solid fa-chart-column" style="color:#10b981;"></i> Rangkuman Data Sistem
      </h3>
      <div style="position:relative;height:210px;display:flex;align-items:center;justify-content:center;">
        <canvas id="admin-chart-sistem"></canvas>
      </div>
    </div>
  </div>

  <!-- Activity -->
  <div class="card">
    <h3 style="color:var(--cream-100);font-size:14px;margin-bottom:14px;">
      <i class="fa-solid fa-clock-rotate-left" style="color:#F0AF43;"></i> Aktivitas Terbaru
    </h3>
    ${(s.aktivitas_terbaru||[]).length===0 ?
      '<p style="color:var(--text-card-muted);font-size:13px;">Belum ada aktivitas tercatat.</p>' :
      `<div style="display:flex;flex-direction:column;gap:8px;">
        ${(s.aktivitas_terbaru||[]).slice(0,6).map(a=>`
        <div style="padding:10px 14px;background:rgba(255,255,255,0.04);border-radius:10px;
          display:flex;align-items:center;justify-content:space-between;gap:12px;">
          <div>
            <div style="font-size:13px;font-weight:600;color:var(--cream-100);">${escapeHtml(a.action)}</div>
            <div style="font-size:11px;color:var(--text-card-muted);">${escapeHtml(a.entity_type||'')} ${a.entity_id?'#'+escapeHtml(a.entity_id):''}</div>
          </div>
          <div style="font-size:11px;color:var(--text-card-muted);white-space:nowrap;">${fmtDate(a.created_at)}</div>
        </div>`).join('')}
      </div>`}
  </div>`

  initAdminDashboardCharts(s)
}

function initAdminDashboardCharts(s) {
  setTimeout(() => {
    // 1. Chart Distribusi Peserta
    const distCanvas = document.getElementById('admin-chart-distribusi')
    if (distCanvas && typeof Chart !== 'undefined') {
      const bimbelCount = s.total_bimbel || 0
      const privatCount = s.total_privat || 0
      const total = bimbelCount + privatCount
      if (total === 0) {
        distCanvas.parentElement.innerHTML = `
          <div style="text-align:center;color:var(--text-card-muted);font-size:12.5px;">
            <i class="fa-solid fa-chart-pie" style="font-size:28px;opacity:0.35;margin-bottom:8px;color:#F0AF43;display:block;"></i>
            Belum ada data peserta didik
          </div>`
      } else {
        new Chart(distCanvas, {
          type: 'doughnut',
          data: {
            labels: ['Bimbel Kelompok', 'Program Privat'],
            datasets: [{
              data: [bimbelCount, privatCount],
              backgroundColor: ['#10b981', '#F0AF43'],
              borderWidth: 0
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '68%',
            plugins: {
              legend: { position: 'bottom', labels: { color: '#fdf0e2', boxWidth: 12, padding: 12, font: { size: 12 } } }
            }
          }
        })
      }
    }

    // 2. Chart Rangkuman Data Sistem
    const sistCanvas = document.getElementById('admin-chart-sistem')
    if (sistCanvas && typeof Chart !== 'undefined') {
      new Chart(sistCanvas, {
        type: 'bar',
        data: {
          labels: ['Peserta Bimbel', 'Peserta Privat', 'Mentor Aktif', 'Kelas Aktif'],
          datasets: [{
            label: 'Jumlah',
            data: [s.total_bimbel || 0, s.total_privat || 0, s.total_mentor || 0, s.total_kelas || 0],
            backgroundColor: ['rgba(16,185,129,0.75)', 'rgba(240,175,67,0.75)', 'rgba(59,130,246,0.75)', 'rgba(217,119,6,0.75)'],
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            y: {
              beginAtZero: true,
              ticks: { color: '#c9a87a', stepSize: 1, font: { size: 11 } },
              grid: { color: 'rgba(255,255,255,0.06)' }
            },
            x: {
              ticks: { color: '#c9a87a', font: { size: 11 } },
              grid: { display: false }
            }
          }
        }
      })
    }
  }, 50)
}

// ── MENTOR MANAJEMEN ─────────────────────────────────────────
async function renderMentorManage(main, showToast) {
  main.innerHTML = `<div class="page-header">
    <div><div class="page-title">Mentor / <span>Asatidz</span></div></div>
    <button class="btn btn-primary" id="btn-tambah-mentor">
      <i class="fa-solid fa-plus"></i> Tambah Mentor
    </button>
  </div>
  <div id="mentor-list-wrapper"><div style="text-align:center;padding:40px;"><div class="spinner" style="margin:0 auto;"></div></div></div>`
  try {
    const mentors = await adminService.getMentors()
    document.getElementById('mentor-list-wrapper').innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          <th>Nama</th><th>Email</th><th>Jenis</th><th>No HP</th><th>Status</th><th>Aksi</th>
        </tr></thead>
        <tbody>
          ${mentors.length===0?`<tr><td colspan="6" style="text-align:center;padding:28px;color:#81511D;">Belum ada mentor.</td></tr>`:
            mentors.map(m=>`<tr>
              <td><div style="font-weight:600;">${escapeHtml(m.nama)}</div></td>
              <td><span style="font-size:12px;">${escapeHtml(m.email)}</span></td>
              <td>${jenisChip(m.jenis_mentor)}</td>
              <td><span style="font-size:13px;">${escapeHtml(m.no_hp||'-')}</span></td>
              <td>${statusChip(m.status)}</td>
              <td>
                <div style="display:flex;gap:6px;">
                  <button class="btn btn-ghost btn-sm" onclick="editMentor('${escapeJsAttr(m.id)}')" title="Edit Mentor"><i class="fa-solid fa-pen"></i></button>
                  <button class="btn btn-warning btn-sm" onclick="changeMentorPassword('${escapeJsAttr(m.id)}','${escapeJsAttr(m.nama)}')" title="Ubah Password" style="background:linear-gradient(135deg,#d97706,#b45309);color:#fff;border:none;"><i class="fa-solid fa-key"></i></button>
                  ${m.status==='aktif'?
                    `<button class="btn btn-danger btn-sm" onclick="toggleMentorStatus('${m.id}','nonaktif')" title="Nonaktifkan"><i class="fa-solid fa-ban"></i></button>`:
                    `<button class="btn btn-success btn-sm" onclick="toggleMentorStatus('${m.id}','aktif')" title="Aktifkan"><i class="fa-solid fa-check"></i></button>`}
                </div>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`
    window.editMentor = (id) => {
      const m = mentors.find(x=>x.id===id)
      if (!m) return
      showModal('Edit Mentor', `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="form-group"><label class="form-label">Nama</label><input type="text" class="form-control" id="em-nama" value="${escapeHtml(m.nama)}" /></div>
        <div class="form-group"><label class="form-label">No HP</label><input type="text" class="form-control" id="em-nohp" value="${escapeHtml(m.no_hp||'')}" /></div>
        <div class="form-group"><label class="form-label">Jenis Mentor</label>
          <select class="form-control" id="em-jenis">
            <option value="bimbel" ${m.jenis_mentor==='bimbel'?'selected':''}>Bimbel</option>
            <option value="privat" ${m.jenis_mentor==='privat'?'selected':''}>Privat</option>
            <option value="keduanya" ${m.jenis_mentor==='keduanya'?'selected':''}>Keduanya</option>
          </select>
        </div>
      </div>`,
      async () => {
        await adminService.updateMentor(id, {
          nama: document.getElementById('em-nama').value,
          no_hp: document.getElementById('em-nohp').value,
          jenis_mentor: document.getElementById('em-jenis').value,
        })
        showToast('Mentor diperbarui!', 'success')
        closeModal(); renderMentorManage(main, showToast)
      })
    }
    window.toggleMentorStatus = async (id, status) => {
      await adminService.updateMentor(id, {status})
      showToast(`Mentor ${status==='aktif'?'diaktifkan':'dinonaktifkan'}!`, 'success')
      renderMentorManage(main, showToast)
    }
    window.changeMentorPassword = (id, nama) => {
      showModal(`Ubah Password — ${nama}`, `
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div style="background:linear-gradient(135deg,#fef3c7,#fde68a);border:1px solid #f59e0b;border-radius:10px;padding:14px;font-size:13px;color:#92400e;">
          <i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i>
          Password baru akan langsung aktif. Pastikan sudah memberitahu mentor terkait.
        </div>
        <div class="form-group">
          <label class="form-label">Password Baru</label>
          <div style="position:relative;">
            <input type="password" class="form-control" id="cp-pw" placeholder="Min. 8 karakter" style="padding-right:44px;" />
            <button type="button" onclick="document.getElementById('cp-pw').type=document.getElementById('cp-pw').type==='password'?'text':'password'" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;color:#81511D;font-size:16px;">
              <i class="fa-solid fa-eye" id="cp-eye-icon"></i>
            </button>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Konfirmasi Password</label>
          <input type="password" class="form-control" id="cp-pw2" placeholder="Ulangi password baru" />
        </div>
        <div id="cp-match-msg" style="font-size:12px;min-height:18px;"></div>
      </div>`,
      async () => {
        const pw  = document.getElementById('cp-pw').value
        const pw2 = document.getElementById('cp-pw2').value
        if (!pw || pw.length < 8)  { showToast('Password minimal 8 karakter.', 'info'); return }
        if (pw !== pw2)            { showToast('Konfirmasi password tidak cocok.', 'error'); return }
        try {
          await adminService.resetMentorPassword(id, pw)
          showToast(`Password ${nama} berhasil diubah!`, 'success')
          closeModal()
        } catch(e) { showToast('Gagal: ' + e.message, 'error') }
      })
      // Real-time match validation
      setTimeout(() => {
        const pw2El = document.getElementById('cp-pw2')
        const msgEl = document.getElementById('cp-match-msg')
        if (pw2El && msgEl) {
          pw2El.addEventListener('input', () => {
            const pw = document.getElementById('cp-pw').value
            if (!pw2El.value) { msgEl.textContent = ''; return }
            if (pw2El.value === pw) {
              msgEl.innerHTML = '<i class="fa-solid fa-circle-check" style="color:#16a34a;"></i> <span style="color:#16a34a;">Password cocok</span>'
            } else {
              msgEl.innerHTML = '<i class="fa-solid fa-circle-xmark" style="color:#dc2626;"></i> <span style="color:#dc2626;">Password tidak cocok</span>'
            }
          })
        }
      }, 100)
    }
  } catch(e) { showToast('Gagal memuat mentor: ' + e.message, 'error') }

  document.getElementById('btn-tambah-mentor').addEventListener('click', () => {
    showModal('Tambah Mentor Baru', `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="form-group"><label class="form-label">Nama Lengkap</label><input type="text" class="form-control" id="nm-nama" placeholder="Ust. Ahmad..." /></div>
      <div class="form-group"><label class="form-label">Email (Login)</label><input type="email" class="form-control" id="nm-email" placeholder="mentor@qia.id" /></div>
      <div class="form-group"><label class="form-label">Password Awal</label><input type="password" class="form-control" id="nm-pw" placeholder="Min 8 karakter" /></div>
      <div class="form-group"><label class="form-label">No HP</label><input type="text" class="form-control" id="nm-nohp" placeholder="08xx" /></div>
      <div class="form-group"><label class="form-label">Jenis Mentor</label>
        <select class="form-control" id="nm-jenis">
          <option value="bimbel">Bimbel Kelompok</option>
          <option value="privat">Privat</option>
          <option value="keduanya">Keduanya</option>
        </select>
      </div>
    </div>`,
    async () => {
      const nama  = document.getElementById('nm-nama').value.trim()
      const email = document.getElementById('nm-email').value.trim()
      const pw    = document.getElementById('nm-pw').value
      const noHp  = document.getElementById('nm-nohp').value.trim()
      const jenis = document.getElementById('nm-jenis').value

      if (!nama)            { showToast('Isi nama lengkap mentor.', 'info'); return }
      if (!email || !pw)    { showToast('Isi email dan password.', 'info'); return }
      if (pw.length < 8)    { showToast('Password minimal 8 karakter.', 'info'); return }

      const saveBtn = document.getElementById('modal-save-btn')
      const origHtml = saveBtn ? saveBtn.innerHTML : ''
      if (saveBtn) {
        saveBtn.disabled = true
        saveBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan...'
      }

      try {
        await adminService.createMentor(email, pw, {
          nama,
          no_hp: noHp,
          jenis_mentor: jenis,
        })
        showToast('Mentor berhasil ditambahkan!', 'success')
        closeModal(); renderMentorManage(main, showToast)
      } catch(e) {
        showToast('Gagal: ' + e.message, 'error')
      } finally {
        if (saveBtn && document.body.contains(saveBtn)) {
          saveBtn.disabled = false
          saveBtn.innerHTML = origHtml
        }
      }
    })
  })
}

// ── KELAS MANAJEMEN ──────────────────────────────────────────
async function renderKelasManage(main, showToast) {
  main.innerHTML = `<div class="page-header">
    <div><div class="page-title">Kelas <span>Bimbel</span></div></div>
    <button class="btn btn-primary" id="btn-tambah-kelas"><i class="fa-solid fa-plus"></i> Buat Kelas Baru</button>
  </div>
  <div id="kelas-wrapper"><div style="text-align:center;padding:40px;"><div class="spinner" style="margin:0 auto;"></div></div></div>`

  const [kelasList, mentors, pesertaAll] = await Promise.all([
    adminService.getKelas(),
    adminService.getMentors({status:'aktif'}),
    adminService.getPesertaDidik({jenis:'bimbel',status:'aktif'}),
  ]).catch(e => { showToast('Gagal memuat data.','error'); return [[],[],[]] })

  document.getElementById('kelas-wrapper').innerHTML = `
  <div class="grid-3">
    ${kelasList.length===0?`<div style="grid-column:1/-1;text-align:center;padding:40px;color:#81511D;">Belum ada kelas. Buat kelas pertama!</div>`:
      kelasList.map(k=>{
        const santriKelas = pesertaAll.filter(p=>p.id_kelas===k.id)
        return `
        <div class="card anim-fadeInUp" style="position:relative;">
          <div style="position:absolute;top:16px;right:16px;">${statusChip(k.status)}</div>
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
            <div style="width:44px;height:44px;border-radius:12px;
              background:linear-gradient(135deg,var(--gold-600),var(--gold-400));
              display:flex;align-items:center;justify-content:center;">
              <span class="ms" style="font-size:22px;color:#221104;">school</span>
            </div>
            <div>
              <h3 style="color:var(--cream-100);font-size:14px;">${escapeHtml(k.nama_kelas)}</h3>
              <div style="font-size:12px;color:var(--text-card-muted);">${escapeHtml(k.mentor?.nama || 'Belum ada mentor')}</div>
            </div>
          </div>
          ${k.hari_jadwal?`<div style="font-size:12px;color:var(--text-card-muted);margin-bottom:4px;"><i class="fa-solid fa-calendar" style="color:#F0AF43;"></i> ${escapeHtml(k.hari_jadwal)}</div>`:''}
          ${k.jam_jadwal?`<div style="font-size:12px;color:var(--text-card-muted);margin-bottom:10px;"><i class="fa-solid fa-clock" style="color:#F0AF43;"></i> ${escapeHtml(k.jam_jadwal)}</div>`:''}
          <div style="font-size:13px;color:var(--cream-100);margin-bottom:8px;"><i class="fa-solid fa-users" style="color:#10b981;"></i> ${santriKelas.length} / ${k.kapasitas||20} peserta didik</div>
          <!-- Santri list mini -->
          <div style="max-height:80px;overflow-y:auto;margin-bottom:12px;">
            ${santriKelas.map(p=>`<div style="font-size:12px;color:var(--text-card-muted);padding:2px 0;">• ${escapeHtml(p.nama_lengkap)}</div>`).join('')}
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-secondary btn-sm" onclick="editKelas(${k.id})"><i class="fa-solid fa-pen"></i> Edit</button>
            <button class="btn btn-ghost btn-sm" onclick="kelolaSantriKelas(${k.id},'${escapeJsAttr(k.nama_kelas)}')">
              <i class="fa-solid fa-user-plus"></i> Kelola Peserta Didik
            </button>
          </div>
        </div>`}).join('')}
  </div>`

  document.getElementById('btn-tambah-kelas').addEventListener('click', () => {
    showModal('Buat Kelas Baru', `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="form-group"><label class="form-label">Nama Kelas</label><input type="text" class="form-control" id="nk-nama" placeholder="cth: Tahsin Al-Jazari A" /></div>
      <div class="form-group"><label class="form-label">Deskripsi</label><textarea class="form-control" id="nk-desc" rows="2" placeholder="Deskripsi kelas…"></textarea></div>
      <div class="form-group"><label class="form-label">Assign Mentor</label>
        <select class="form-control" id="nk-mentor">
          <option value="">-- Pilih Mentor --</option>
          ${mentors.filter(m=>m.jenis_mentor==='bimbel'||m.jenis_mentor==='keduanya').map(m=>`<option value="${m.id}">${escapeHtml(m.nama)}</option>`).join('')}
        </select>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="form-group"><label class="form-label">Hari Jadwal</label><input type="text" class="form-control" id="nk-hari" placeholder="cth: Senin & Rabu" /></div>
        <div class="form-group"><label class="form-label">Jam</label><input type="text" class="form-control" id="nk-jam" placeholder="cth: 15:30 – 17:00" /></div>
      </div>
      <div class="form-group"><label class="form-label">Kapasitas Maksimal</label><input type="number" class="form-control" id="nk-kap" value="15" /></div>
    </div>`,
    async () => {
      const nama = document.getElementById('nk-nama').value.trim()
      if (!nama) { showToast('Isi nama kelas.','info'); return }
      try {
        await adminService.createKelas({
          nama_kelas: nama,
          deskripsi:  document.getElementById('nk-desc').value,
          id_mentor:  document.getElementById('nk-mentor').value || null,
          hari_jadwal:document.getElementById('nk-hari').value,
          jam_jadwal: document.getElementById('nk-jam').value,
          kapasitas:  parseInt(document.getElementById('nk-kap').value)||15,
        })
        showToast('Kelas berhasil dibuat!', 'success')
        closeModal(); renderKelasManage(main, showToast)
      } catch(e) { showToast('Gagal: ' + e.message, 'error') }
    })
  })

  window.editKelas = (id) => {
    const k = kelasList.find(x=>x.id===id)
    if (!k) return
    showModal('Edit Kelas', `
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="form-group"><label class="form-label">Nama Kelas</label><input type="text" class="form-control" id="ek-nama" value="${escapeHtml(k.nama_kelas)}" /></div>
      <div class="form-group"><label class="form-label">Deskripsi</label><textarea class="form-control" id="ek-desc" rows="2">${escapeHtml(k.deskripsi||'')}</textarea></div>
      <div class="form-group"><label class="form-label">Assign Mentor</label>
        <select class="form-control" id="ek-mentor">
          <option value="">-- Pilih Mentor --</option>
          ${mentors.filter(m=>m.jenis_mentor==='bimbel'||m.jenis_mentor==='keduanya').map(m=>`<option value="${m.id}" ${k.id_mentor===m.id?'selected':''}>${escapeHtml(m.nama)}</option>`).join('')}
        </select>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="form-group"><label class="form-label">Hari Jadwal</label><input type="text" class="form-control" id="ek-hari" value="${k.hari_jadwal||''}" /></div>
        <div class="form-group"><label class="form-label">Jam</label><input type="text" class="form-control" id="ek-jam" value="${k.jam_jadwal||''}" /></div>
      </div>
      <div class="form-group"><label class="form-label">Status</label>
        <select class="form-control" id="ek-status">
          <option value="aktif" ${k.status==='aktif'?'selected':''}>Aktif</option>
          <option value="nonaktif" ${k.status==='nonaktif'?'selected':''}>Nonaktif</option>
        </select>
      </div>
    </div>`,
    async () => {
      await adminService.updateKelas(id, {
        nama_kelas: document.getElementById('ek-nama').value,
        deskripsi:  document.getElementById('ek-desc').value,
        id_mentor:  document.getElementById('ek-mentor').value || null,
        hari_jadwal:document.getElementById('ek-hari').value,
        jam_jadwal: document.getElementById('ek-jam').value,
        status:     document.getElementById('ek-status').value,
      })
      showToast('Kelas diperbarui!', 'success')
      closeModal(); renderKelasManage(main, showToast)
    })
  }

  window.kelolaSantriKelas = (kelasId, namaKelas) => {
    const santriDiKelas = pesertaAll.filter(p=>p.id_kelas===kelasId)
    const santriLain    = pesertaAll.filter(p=>!p.id_kelas || p.id_kelas!==kelasId)
    showModal(`Kelola Peserta Didik — ${namaKelas}`, `
    <div>
      <div style="margin-bottom:16px;">
        <div style="font-size:12px;font-weight:700;color:var(--gold-400);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">
          Peserta Didik di Kelas Ini (${santriDiKelas.length})
        </div>
        ${santriDiKelas.length===0?`<p style="font-size:13px;color:var(--text-card-muted);">Belum ada peserta didik</p>`:
          santriDiKelas.map(p=>`
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;
            background:rgba(255,255,255,0.05);border-radius:8px;margin-bottom:6px;">
            <span style="font-size:13px;color:var(--cream-100);">${escapeHtml(p.nama_lengkap)}</span>
            <button class="btn btn-danger btn-sm" onclick="pindahSantriKelas(${p.id}, null, this.closest('.modal-backdrop'))">
              <i class="fa-solid fa-xmark"></i> Hapus dari Kelas
            </button>
          </div>`).join('')}
      </div>
      <div style="border-top:1px solid var(--border-dark);padding-top:16px;">
        <div style="font-size:12px;font-weight:700;color:var(--gold-400);text-transform:uppercase;letter-spacing:0.5px;margin-bottom:8px;">
          Tambah Peserta Didik ke Kelas
        </div>
        <select class="form-control" id="ss-add-santri" style="margin-bottom:10px;">
          <option value="">-- Pilih Peserta Didik --</option>
          ${santriLain.map(p=>`<option value="${p.id}">${escapeHtml(p.nama_lengkap)} ${p.id_kelas?'(sudah di kelas lain)':''}</option>`).join('')}
        </select>
        <button class="btn btn-primary btn-sm" onclick="tambahSantriKeKelas(${kelasId})">
          <i class="fa-solid fa-plus"></i> Tambahkan
        </button>
      </div>
    </div>`, null)
  }

  window.pindahSantriKelas = async (pesertaId, kelasId) => {
    try {
      await adminService.updatePeserta(pesertaId, { id_kelas: kelasId })
      showToast('Peserta didik berhasil dipindahkan!', 'success')
      closeModal(); renderKelasManage(main, showToast)
    } catch(e) { showToast('Gagal: '+e.message,'error') }
  }
  window.tambahSantriKeKelas = async (kelasId) => {
    const pesertaId = parseInt(document.getElementById('ss-add-santri')?.value)
    if (!pesertaId) { showToast('Pilih peserta didik.','info'); return }
    await window.pindahSantriKelas(pesertaId, kelasId)
  }
}

// ── PESERTA DIDIK MANAJEMEN ──────────────────────────────────
async function renderPesertaManage(main, showToast, jenisFilter = null) {
  const titleMap = {
    privat: 'Peserta <span>Privat</span>',
    bimbel: 'Peserta <span>Bimbel</span>',
  }
  const labelMap = {
    privat: 'peserta privat',
    bimbel: 'peserta bimbel',
  }
  const btnMap = {
    privat: 'Tambah Peserta Privat',
    bimbel: 'Tambah Peserta Bimbel',
  }
  const pageTitle = titleMap[jenisFilter] || 'Peserta <span>Didik</span>'
  const labelText = labelMap[jenisFilter] || 'peserta didik'
  const btnText = btnMap[jenisFilter] || 'Tambah Peserta Didik'

  main.innerHTML = `<div class="page-header">
    <div><div class="page-title">${pageTitle}</div></div>
    <div style="display:flex;gap:10px;">
      <div class="search-wrapper">
        <i class="fa-solid fa-magnifying-glass search-icon" style="color:#81511D;"></i>
        <input type="text" id="peserta-search" placeholder="Cari nama ${labelText}…"
          class="form-control search-input" style="min-width:240px;background:#ffffff!important;border:1.5px solid var(--cream-300)!important;color:#2b1406!important;font-weight:600!important;" />
      </div>
      <button class="btn btn-primary" id="btn-tambah-peserta"><i class="fa-solid fa-plus"></i> ${btnText}</button>
    </div>
  </div>
  <div id="peserta-wrapper"><div style="text-align:center;padding:40px;"><div class="spinner" style="margin:0 auto;"></div></div></div>`

  const [rawPeserta, mentors, kelasList] = await Promise.all([
    adminService.getPesertaDidik({ status: 'aktif', ...(jenisFilter ? { jenis: jenisFilter } : {}) }),
    adminService.getMentors({status:'aktif'}),
    adminService.getKelas({status:'aktif'}),
  ]).catch(e => { showToast('Gagal memuat data.','error'); return [[],[],[]] })

  const peserta = jenisFilter ? rawPeserta.filter(p => p.jenis === jenisFilter) : rawPeserta

  function renderPesertaTable(list) {
    const isPrivatView = jenisFilter === 'privat'
    document.getElementById('peserta-wrapper').innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          <th>Nama Lengkap</th><th>${isPrivatView ? 'Paket Privat' : 'Jenis'}</th><th>Mentor</th><th>Status</th><th>Aksi</th>
        </tr></thead>
        <tbody>
          ${list.length===0?`<tr><td colspan="5" style="text-align:center;padding:28px;color:#81511D;">Tidak ada ${labelText} ditemukan.</td></tr>`:
            list.map(p => {
              const paket = getPaketPrivat(p.paket_privat)
              const paketCol = isPrivatView
                ? (paket
                    ? `<span class="badge badge-gold" title="${escapeHtml(paket.label)}">${escapeHtml(paket.kategori)} ${paket.pertemuan}x (${paket.jumlahPeserta}P)</span>${p.bayar_di_awal ? ' <span class="badge badge-emerald" style="font-size:10px;">Bayar Awal</span>' : ''}`
                    : `<span class="badge badge-gray">Belum pilih paket</span>`)
                : jenisChip(p.jenis)
              return `<tr style="cursor:pointer;" onclick="editPeserta(${p.id})" title="Klik untuk lihat & edit data peserta">
              <td><div style="font-weight:600;">${escapeHtml(p.nama_lengkap)}</div><div style="font-size:11px;color:#81511D;">${escapeHtml(p.nama_wali||'')}</div></td>
              <td>${paketCol}</td>
              <td><span style="font-size:13px;">${escapeHtml(p.mentor?.nama||'-')}</span></td>
              <td>${statusChip(p.status)}</td>
              <td onclick="event.stopPropagation()">
                <div style="display:flex;gap:6px;">
                  <button class="btn btn-ghost btn-sm" title="Lihat Laporan" onclick="lihatLaporanPeserta(${p.id},'${escapeJsAttr(p.nama_lengkap)}')" style="color:#0ea5e9;"><i class="fa-solid fa-chart-line"></i></button>
                  <button class="btn btn-ghost btn-sm" title="Edit Peserta" onclick="editPeserta(${p.id})"><i class="fa-solid fa-pen"></i></button>
                  <button class="btn btn-ghost btn-sm" title="Nonaktifkan" onclick="nonaktifPeserta(${p.id})" style="color:#d97706;"><i class="fa-solid fa-ban"></i></button>
                  <button class="btn btn-danger btn-sm" title="Hapus Permanen" onclick="hapusPeserta(${p.id}, '${escapeJsAttr(p.nama_lengkap)}')"><i class="fa-solid fa-trash-can"></i></button>
                </div>
              </td>
            </tr>`
            }).join('')}
        </tbody>
      </table>
    </div>`
  }

  renderPesertaTable(peserta)

  document.getElementById('peserta-search').addEventListener('input', e => {

    const q = e.target.value.toLowerCase()
    renderPesertaTable(peserta.filter(p=>p.nama_lengkap.toLowerCase().includes(q)))
  })

  window.editPeserta = (id) => {
    const p = peserta.find(x=>x.id===id)
    if (!p) return
    showModal('Edit Peserta Didik', buildPesertaForm(p, mentors, kelasList),
    async () => {
      await adminService.updatePeserta(id, collectPesertaForm())
      showToast('Peserta didik diperbarui!', 'success')
      closeModal(); renderPesertaManage(main, showToast, jenisFilter)
    })
    handleJenisChange()
  }
  window.nonaktifPeserta = async (id) => {
    if (!confirm('Nonaktifkan peserta didik ini?')) return
    await adminService.updatePeserta(id, {status:'nonaktif'})
    showToast('Peserta didik dinonaktifkan.','info')
    renderPesertaManage(main, showToast, jenisFilter)
  }
  window.hapusPeserta = async (id, nama) => {
    if (!confirm(`Hapus "${nama}" secara permanen dari database?\n\nSemua riwayat nilai, kemajuan hafalan, dan absensi peserta didik ini juga akan ikut terhapus. Tindakan ini tidak dapat dibatalkan!`)) return
    try {
      await adminService.deletePeserta(id)
      showToast(`Peserta didik "${nama}" berhasil dihapus dari database!`, 'success')
      renderPesertaManage(main, showToast, jenisFilter)
    } catch(e) {
      showToast('Gagal menghapus: ' + e.message, 'error')
    }
  }

  window.lihatLaporanPeserta = async (pesertaId, namaPeserta, activeTab = 'kehadiran') => {
    // Tampilkan modal loading dulu
    showModal(`📊 Progress & Laporan: ${namaPeserta}`, `<div style="text-align:center;padding:40px;"><div class="spinner" style="margin:0 auto;"></div><p style="margin-top:12px;color:#81511D;font-weight:600;">Memuat data laporan…</p></div>`, null)
    try {
      const data = await adminService.getPesertaDetail(pesertaId)
      if (!data) { showToast('Data tidak ditemukan.', 'error'); closeModal(); return }
      const { kemajuan = [], penilaian = [], riwayat_kehadiran = [], kehadiran_summary = {} } = data
      const avgNilai = penilaian.length > 0 ? (penilaian.reduce((s,n)=>s+(n.nilai_angka||0),0)/penilaian.length).toFixed(1) : '-'

      const modalBody = `
      <div style="font-family:inherit;color:#1a0a02;">
        <!-- Stats ringkas dengan kontras tinggi -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:20px;">
          <div style="background:#ffffff;border:1.5px solid rgba(16,185,129,0.35);border-radius:12px;padding:12px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
            <div style="font-size:24px;font-weight:800;color:#059669;">${kehadiran_summary.hadir||0}</div>
            <div style="font-size:11px;font-weight:700;color:#047857;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px;">Hadir</div>
          </div>
          <div style="background:#ffffff;border:1.5px solid rgba(249,115,22,0.35);border-radius:12px;padding:12px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
            <div style="font-size:24px;font-weight:800;color:#ea580c;">${(kehadiran_summary.izin||0)+(kehadiran_summary.sakit||0)}</div>
            <div style="font-size:11px;font-weight:700;color:#c2410c;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px;">Izin/Sakit</div>
          </div>
          <div style="background:#ffffff;border:1.5px solid rgba(239,68,68,0.35);border-radius:12px;padding:12px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
            <div style="font-size:24px;font-weight:800;color:#dc2626;">${kehadiran_summary.alpa||0}</div>
            <div style="font-size:11px;font-weight:700;color:#b91c1c;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px;">Alpa</div>
          </div>
          <div style="background:#ffffff;border:1.5px solid rgba(240,175,67,0.45);border-radius:12px;padding:12px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,0.04);">
            <div style="font-size:24px;font-weight:800;color:#b45309;">${avgNilai}</div>
            <div style="font-size:11px;font-weight:700;color:#78350f;text-transform:uppercase;letter-spacing:0.5px;margin-top:2px;">Rata Nilai</div>
          </div>
        </div>

        <!-- Tabs laporan -->
        <div style="display:flex;gap:8px;margin-bottom:14px;border-bottom:2px solid rgba(129,81,29,0.15);padding-bottom:10px;">
          <button id="ltab-kehadiran" onclick="switchLaporanTab('kehadiran')" style="padding:7px 15px;border-radius:8px;font-weight:700;font-size:12.5px;cursor:pointer;transition:all 0.2s;">Kehadiran (${riwayat_kehadiran.length})</button>
          <button id="ltab-kemajuan" onclick="switchLaporanTab('kemajuan')" style="padding:7px 15px;border-radius:8px;font-weight:700;font-size:12.5px;cursor:pointer;transition:all 0.2s;">Kemajuan Hafalan (${kemajuan.length})</button>
          <button id="ltab-penilaian" onclick="switchLaporanTab('penilaian')" style="padding:7px 15px;border-radius:8px;font-weight:700;font-size:12.5px;cursor:pointer;transition:all 0.2s;">Penilaian (${penilaian.length})</button>
        </div>
        <div id="laporan-tab-content"></div>
      </div>`

      // Tampilkan konten laporan di modal
      const bodyEl = document.getElementById('admin-modal-body')
      if (bodyEl) bodyEl.innerHTML = modalBody
      const innerEl = document.getElementById('admin-modal-inner')
      if (innerEl) innerEl.className = 'modal modal-lg'
      const footerEl = document.getElementById('admin-modal-footer')
      if (footerEl) footerEl.innerHTML = `<button class="btn btn-primary" onclick="closeModal()" style="background:#2b1406;color:#fdf0e2;border:none;padding:8px 22px;font-weight:700;border-radius:8px;box-shadow:0 2px 8px rgba(43,20,6,0.2);">Tutup</button>`

      // State data laporan
      window._laporanData = { kehadiran: riwayat_kehadiran, kemajuan, penilaian, pesertaId, namaPeserta }

      window.switchLaporanTab = (tab) => {
        ;['kehadiran','kemajuan','penilaian'].forEach(t => {
          const btn = document.getElementById(`ltab-${t}`)
          if (btn) {
            if (t === tab) {
              btn.style.background = 'linear-gradient(135deg, #d97706, #F0AF43)'
              btn.style.color = '#1a0a02'
              btn.style.border = 'none'
              btn.style.fontWeight = '800'
              btn.style.boxShadow = '0 2px 8px rgba(240,175,67,0.3)'
            } else {
              btn.style.background = '#ffffff'
              btn.style.color = '#4F280C'
              btn.style.border = '1.5px solid rgba(129,81,29,0.22)'
              btn.style.fontWeight = '600'
              btn.style.boxShadow = 'none'
            }
          }
        })
        const { kehadiran, kemajuan, penilaian } = window._laporanData
        const container = document.getElementById('laporan-tab-content')
        if (!container) return

        const getStatusChip = (st) => {
          const s = String(st || '').toLowerCase()
          const safe = escapeHtml(st || '-')
          if (s === 'hadir' || s === 'lancar') {
            return `<span style="padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:rgba(16,185,129,0.15);color:#047857;border:1px solid rgba(16,185,129,0.35);">● ${safe}</span>`
          }
          if (s === 'alpa' || s === 'perlu_ulang' || s === 'perlu_latihan') {
            return `<span style="padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:rgba(239,68,68,0.15);color:#b91c1c;border:1px solid rgba(239,68,68,0.35);">● ${safe}</span>`
          }
          return `<span style="padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:rgba(249,115,22,0.15);color:#c2410c;border:1px solid rgba(249,115,22,0.35);">● ${safe}</span>`
        }

        if (tab === 'kehadiran') {
          container.innerHTML = kehadiran.length === 0
            ? `<p style="color:#81511D;font-weight:600;text-align:center;padding:32px;background:#ffffff;border:1.5px dashed rgba(129,81,29,0.2);border-radius:10px;">Belum ada data riwayat kehadiran.</p>`
            : `<div style="max-height:350px;overflow-y:auto;border:1.5px solid rgba(129,81,29,0.18);border-radius:10px;background:#ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.03);">
              <table style="width:100%;border-collapse:collapse;font-size:13px;background:#ffffff;">
                <thead style="position:sticky;top:0;z-index:2;"><tr style="background:#2b1406;">
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Tanggal</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Status</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Materi</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Catatan</th>
                  <th style="padding:10px 12px;text-align:center;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;width:80px;">Aksi</th>
                </tr></thead>
                <tbody>
                  ${kehadiran.map((h,i)=>`<tr id="lrow-kehadiran-${i}" style="background:${i%2===0?'#ffffff':'#fdfaf6'};border-bottom:1px solid rgba(129,81,29,0.1);">
                    <td style="padding:9px 12px;"><strong style="color:#2b1406;font-size:12.5px;">${h.tanggal||'-'}</strong></td>
                    <td style="padding:9px 12px;">${getStatusChip(h.status_hadir)}</td>
                    <td style="padding:9px 12px;"><span style="color:#2b1406;font-size:12.5px;font-weight:600;">${escapeHtml(h.materi_pembahasan||'-')}</span></td>
                    <td style="padding:9px 12px;"><span style="color:#4F280C;font-size:12px;line-height:1.45;">${escapeHtml(h.catatan_sesi||h.perkembangan_materi||'-')}</span></td>
                    <td style="padding:9px 12px;text-align:center;">
                      <div style="display:flex;gap:5px;justify-content:center;">
                        <button title="Edit" onclick="editLaporan('kehadiran',${i})" style="padding:4px 9px;border-radius:6px;background:#ffffff;border:1.5px solid rgba(240,175,67,0.6);color:#b45309;cursor:pointer;font-size:12px;transition:all 0.15s;" onmouseover="this.style.background='#fef3c7'" onmouseout="this.style.background='#ffffff'"><i class="fa-solid fa-pen"></i></button>
                        <button title="Hapus" onclick="hapusLaporan('kehadiran',${h.id||0},${i})" style="padding:4px 9px;border-radius:6px;background:#ffffff;border:1.5px solid rgba(239,68,68,0.5);color:#dc2626;cursor:pointer;font-size:12px;transition:all 0.15s;" onmouseover="this.style.background='#fee2e2'" onmouseout="this.style.background='#ffffff'"><i class="fa-solid fa-trash-can"></i></button>
                      </div>
                    </td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>`
        } else if (tab === 'kemajuan') {
          container.innerHTML = kemajuan.length === 0
            ? `<p style="color:#81511D;font-weight:600;text-align:center;padding:32px;background:#ffffff;border:1.5px dashed rgba(129,81,29,0.2);border-radius:10px;">Belum ada data kemajuan hafalan.</p>`
            : `<div style="max-height:350px;overflow-y:auto;border:1.5px solid rgba(129,81,29,0.18);border-radius:10px;background:#ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.03);">
              <table style="width:100%;border-collapse:collapse;font-size:13px;background:#ffffff;">
                <thead style="position:sticky;top:0;z-index:2;"><tr style="background:#2b1406;">
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Tanggal</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Kitab/Surah</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Halaman/Ayat</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Status</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Catatan</th>
                  <th style="padding:10px 12px;text-align:center;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;width:80px;">Aksi</th>
                </tr></thead>
                <tbody>
                  ${kemajuan.map((k,i)=>`<tr id="lrow-kemajuan-${i}" style="background:${i%2===0?'#ffffff':'#fdfaf6'};border-bottom:1px solid rgba(129,81,29,0.1);">
                    <td style="padding:9px 12px;"><strong style="color:#2b1406;font-size:12.5px;">${k.tanggal||'-'}</strong></td>
                    <td style="padding:9px 12px;"><strong style="color:#2b1406;font-size:13.5px;">${escapeHtml(k.kitab_surat||'-')}</strong></td>
                    <td style="padding:9px 12px;"><span style="color:#4F280C;font-size:12.5px;font-weight:600;">${escapeHtml(k.halaman_ayat||'-')}</span></td>
                    <td style="padding:9px 12px;">${getStatusChip(k.status_kelancaran)}</td>
                    <td style="padding:9px 12px;"><span style="color:#4F280C;font-size:12px;line-height:1.45;">${escapeHtml(k.catatan_hafalan||'-')}</span></td>
                    <td style="padding:9px 12px;text-align:center;">
                      <div style="display:flex;gap:5px;justify-content:center;">
                        <button title="Edit" onclick="editLaporan('kemajuan',${i})" style="padding:4px 9px;border-radius:6px;background:#ffffff;border:1.5px solid rgba(240,175,67,0.6);color:#b45309;cursor:pointer;font-size:12px;transition:all 0.15s;" onmouseover="this.style.background='#fef3c7'" onmouseout="this.style.background='#ffffff'"><i class="fa-solid fa-pen"></i></button>
                        <button title="Hapus" onclick="hapusLaporan('kemajuan',${k.id||0},${i})" style="padding:4px 9px;border-radius:6px;background:#ffffff;border:1.5px solid rgba(239,68,68,0.5);color:#dc2626;cursor:pointer;font-size:12px;transition:all 0.15s;" onmouseover="this.style.background='#fee2e2'" onmouseout="this.style.background='#ffffff'"><i class="fa-solid fa-trash-can"></i></button>
                      </div>
                    </td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>`
        } else if (tab === 'penilaian') {
          container.innerHTML = penilaian.length === 0
            ? `<p style="color:#81511D;font-weight:600;text-align:center;padding:32px;background:#ffffff;border:1.5px dashed rgba(129,81,29,0.2);border-radius:10px;">Belum ada data penilaian.</p>`
            : `<div style="max-height:350px;overflow-y:auto;border:1.5px solid rgba(129,81,29,0.18);border-radius:10px;background:#ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.03);">
              <table style="width:100%;border-collapse:collapse;font-size:13px;background:#ffffff;">
                <thead style="position:sticky;top:0;z-index:2;"><tr style="background:#2b1406;">
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Tanggal</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Nilai Angka</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Adab</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Tajwid</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Kelancaran</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;">Catatan</th>
                  <th style="padding:10px 12px;text-align:center;font-size:11px;font-weight:700;color:#F0AF43;letter-spacing:0.5px;text-transform:uppercase;width:80px;">Aksi</th>
                </tr></thead>
                <tbody>
                  ${penilaian.map((n,i)=>`<tr id="lrow-penilaian-${i}" style="background:${i%2===0?'#ffffff':'#fdfaf6'};border-bottom:1px solid rgba(129,81,29,0.1);">
                    <td style="padding:9px 12px;"><strong style="color:#2b1406;font-size:12.5px;">${n.tanggal||'-'}</strong></td>
                    <td style="padding:9px 12px;"><b style="color:#059669;font-size:16px;">${n.nilai_angka||'-'}</b></td>
                    <td style="padding:9px 12px;"><span style="color:#2b1406;font-weight:600;font-size:13px;">${n.nilai_adab||'-'}</span></td>
                    <td style="padding:9px 12px;"><span style="color:#2b1406;font-weight:600;font-size:13px;">${n.nilai_tajwid||'-'}</span></td>
                    <td style="padding:9px 12px;"><span style="color:#2b1406;font-weight:600;font-size:13px;">${n.nilai_kelancaran||'-'}</span></td>
                    <td style="padding:9px 12px;"><span style="color:#4F280C;font-size:12px;line-height:1.45;">${n.catatan||'-'}</span></td>
                    <td style="padding:9px 12px;text-align:center;">
                      <div style="display:flex;gap:5px;justify-content:center;">
                        <button title="Edit" onclick="editLaporan('penilaian',${i})" style="padding:4px 9px;border-radius:6px;background:#ffffff;border:1.5px solid rgba(240,175,67,0.6);color:#b45309;cursor:pointer;font-size:12px;transition:all 0.15s;" onmouseover="this.style.background='#fef3c7'" onmouseout="this.style.background='#ffffff'"><i class="fa-solid fa-pen"></i></button>
                        <button title="Hapus" onclick="hapusLaporan('penilaian',${n.id||0},${i})" style="padding:4px 9px;border-radius:6px;background:#ffffff;border:1.5px solid rgba(239,68,68,0.5);color:#dc2626;cursor:pointer;font-size:12px;transition:all 0.15s;" onmouseover="this.style.background='#fee2e2'" onmouseout="this.style.background='#ffffff'"><i class="fa-solid fa-trash-can"></i></button>
                      </div>
                    </td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>`
        }
      }

      window.hapusLaporan = async (tabel, rowId, idx) => {
        const tableMap = { kehadiran: 'kehadiran', kemajuan: 'kemajuan', penilaian: 'penilaian' }
        if (!rowId) { showToast('ID data tidak ditemukan, tidak bisa dihapus.', 'error'); return }
        if (!confirm('Hapus data laporan ini secara permanen?')) return
        try {
          await adminService.deleteRow(tableMap[tabel], rowId)
          showToast('Data laporan berhasil dihapus!', 'success')
          window.lihatLaporanPeserta(pesertaId, namaPeserta, tabel)
        } catch(e) { showToast('Gagal menghapus: ' + e.message, 'error') }
      }

      window.editLaporan = (tabel, idx) => {
        const row = window._laporanData[tabel][idx]
        if (!row) return
        let formHTML = ''
        if (tabel === 'kehadiran') {
          formHTML = `
            <div style="display:grid;gap:12px;color:#1a0a02;">
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Tanggal</label>
                <input type="date" id="el-tgl" value="${row.tanggal||''}" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Status Hadir</label>
                <select id="el-status" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;">
                  ${['hadir','izin','sakit','alpa'].map(s=>`<option value="${s}" ${row.status_hadir===s?'selected':''}>${s}</option>`).join('')}
                </select></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Materi</label>
                <input type="text" id="el-materi" value="${escapeHtml(row.materi_pembahasan||'')}" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Catatan Sesi</label>
                <textarea id="el-catatan" rows="2" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:500;">${escapeHtml(row.catatan_sesi||row.perkembangan_materi||'')}</textarea></div>
            </div>`
        } else if (tabel === 'kemajuan') {
          formHTML = `
            <div style="display:grid;gap:12px;color:#1a0a02;">
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Tanggal</label>
                <input type="date" id="el-tgl" value="${row.tanggal||''}" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Kitab/Surah</label>
                <input type="text" id="el-kitab" value="${escapeHtml(row.kitab_surat||'')}" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Halaman/Ayat</label>
                <input type="text" id="el-halaman" value="${escapeHtml(row.halaman_ayat||'')}" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Status Kelancaran</label>
                <select id="el-kelancaran" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;">
                  ${['lancar','cukup','perlu_latihan'].map(s=>`<option value="${s}" ${row.status_kelancaran===s?'selected':''}>${s}</option>`).join('')}
                </select></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Catatan Hafalan</label>
                <textarea id="el-catatan" rows="2" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:500;">${escapeHtml(row.catatan_hafalan||'')}</textarea></div>
            </div>`
        } else if (tabel === 'penilaian') {
          formHTML = `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;color:#1a0a02;">
              <div style="grid-column:1/-1"><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Tanggal</label>
                <input type="date" id="el-tgl" value="${row.tanggal||''}" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Nilai Angka</label>
                <input type="number" id="el-nilai" value="${row.nilai_angka||''}" class="form-control" min="0" max="100" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Nilai Adab (1-5)</label>
                <input type="number" id="el-adab" value="${row.nilai_adab||''}" class="form-control" min="1" max="5" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Nilai Tajwid (1-5)</label>
                <input type="number" id="el-tajwid" value="${row.nilai_tajwid||''}" class="form-control" min="1" max="5" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Nilai Kelancaran (1-5)</label>
                <input type="number" id="el-kelnilai" value="${row.nilai_kelancaran||''}" class="form-control" min="1" max="5" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:600;" /></div>
              <div style="grid-column:1/-1"><label style="font-size:12px;font-weight:700;color:#4F280C;display:block;margin-bottom:4px;">Catatan</label>
                <textarea id="el-catatan" rows="2" class="form-control" style="background:#ffffff;border:1.5px solid rgba(129,81,29,0.3);color:#2b1406;font-weight:500;">${escapeHtml(row.catatan||'')}</textarea></div>
            </div>`
        }

        showModal(`Edit ${tabel.charAt(0).toUpperCase()+tabel.slice(1)} #${idx+1}`, formHTML, async () => {
          let updates = {}
          const tableMap = { kehadiran: 'kehadiran', kemajuan: 'kemajuan', penilaian: 'penilaian' }
          if (tabel === 'kehadiran') {
            updates = {
              tanggal: document.getElementById('el-tgl')?.value,
              status_hadir: document.getElementById('el-status')?.value,
              materi_pembahasan: document.getElementById('el-materi')?.value || null,
              catatan_sesi: document.getElementById('el-catatan')?.value || null,
              perkembangan_materi: document.getElementById('el-catatan')?.value || null,
            }
          } else if (tabel === 'kemajuan') {
            updates = {
              tanggal: document.getElementById('el-tgl')?.value,
              kitab_surat: document.getElementById('el-kitab')?.value,
              halaman_ayat: document.getElementById('el-halaman')?.value,
              status_kelancaran: document.getElementById('el-kelancaran')?.value,
              catatan_hafalan: document.getElementById('el-catatan')?.value || null,
            }
          } else if (tabel === 'penilaian') {
            updates = {
              tanggal: document.getElementById('el-tgl')?.value,
              nilai_angka: parseFloat(document.getElementById('el-nilai')?.value) || null,
              nilai_adab: parseInt(document.getElementById('el-adab')?.value) || null,
              nilai_tajwid: parseInt(document.getElementById('el-tajwid')?.value) || null,
              nilai_kelancaran: parseInt(document.getElementById('el-kelnilai')?.value) || null,
              catatan: document.getElementById('el-catatan')?.value || null,
            }
          }
          if (!row.id) { showToast('ID tidak ditemukan, tidak bisa disimpan.','error'); return }
          try {
            await adminService.updateRow(tableMap[tabel], row.id, updates)
            showToast('Data laporan berhasil diperbarui!', 'success')
            window.lihatLaporanPeserta(pesertaId, namaPeserta, tabel)
          } catch(err) {
            showToast('Gagal update: ' + err.message, 'error')
          }
        })

        // Ganti tombol batal agar kembali ke laporan peserta bukan menutup modal
        const cancelBtn = document.querySelector('#admin-modal-footer .btn-ghost')
        if (cancelBtn) {
          cancelBtn.onclick = () => window.lihatLaporanPeserta(pesertaId, namaPeserta, tabel)
        }
      }

      // Aktifkan tab yang diminta
      window.switchLaporanTab(activeTab)
    } catch(e) {
      closeModal()
      showToast('Gagal memuat laporan: ' + e.message, 'error')
    }
  }

  document.getElementById('btn-tambah-peserta').addEventListener('click', () => {
    const defaultPeserta = jenisFilter ? { jenis: jenisFilter } : null
    showModal(btnText + ' Baru', buildPesertaForm(defaultPeserta, mentors, kelasList),
    async () => {
      const data = collectPesertaForm()
      if (!data.nama_lengkap) { showToast('Isi nama peserta didik.','info'); return }
      try {
        await adminService.createPeserta(data)
        showToast('Peserta didik berhasil didaftarkan!', 'success')
        closeModal(); renderPesertaManage(main, showToast, jenisFilter)
      } catch(e) { showToast('Gagal: '+e.message,'error') }
    })
    handleJenisChange()
  })
}

function buildPesertaForm(p, mentors, kelasList) {
  return `
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
    <div class="form-group" style="grid-column:1/-1"><label class="form-label">Nama Lengkap</label>
      <input type="text" class="form-control" id="pf-nama" value="${escapeHtml(p?.nama_lengkap||'')}" placeholder="Nama lengkap peserta didik" /></div>
    <div class="form-group"><label class="form-label">Jenis Kelamin</label>
      <select class="form-control" id="pf-jk">
        <option value="L" ${p?.jenis_kelamin==='L'?'selected':''}>Laki-laki</option>
        <option value="P" ${p?.jenis_kelamin==='P'?'selected':''}>Perempuan</option>
      </select></div>
    <div class="form-group"><label class="form-label">Jenis Program</label>
      <select class="form-control" id="pf-jenis" onchange="handleJenisChange()">
        <option value="bimbel" ${p?.jenis==='bimbel'?'selected':''}>Bimbel Kelompok</option>
        <option value="privat" ${p?.jenis==='privat'?'selected':''}>Privat</option>
      </select></div>
    <div class="form-group" id="pf-kelas-group"><label class="form-label">Kelas (Bimbel)</label>
      <select class="form-control" id="pf-kelas" onchange="handleKelasChange()">
        <option value="">-- Pilih Kelas --</option>
        ${kelasList.map(k=>`<option value="${k.id}" data-mentor="${k.id_mentor||k.mentor?.id||''}" ${p?.id_kelas===k.id?'selected':''}>${escapeHtml(k.nama_kelas)}${k.mentor?.nama ? ' (Mentor: ' + escapeHtml(k.mentor.nama) + ')' : ''}</option>`).join('')}
      </select></div>
    <div class="form-group" id="pf-paket-group" style="grid-column:1/-1;display:none;">
      <label class="form-label">Paket Privat (Harga per Bulan)</label>
      <select class="form-control" id="pf-paket">
        <option value="">-- Pilih Paket Privat --</option>
        ${PAKET_PRIVAT_LIST.map(pk => `<option value="${pk.kode}" ${p?.paket_privat===pk.kode?'selected':''}>${escapeHtml(pk.label)}</option>`).join('')}
      </select>
      <label style="display:flex;align-items:center;gap:8px;margin-top:10px;font-size:13px;cursor:pointer;color:#4a2508;">
        <input type="checkbox" id="pf-bayar-awal" ${p?.bayar_di_awal?'checked':''} style="width:16px;height:16px;accent-color:#d97706;" />
        <span><strong>Pembayaran di Awal</strong> (dibayar di muka sebelum pertemuan dimulai)</span>
      </label>
    </div>
    <div class="form-group"><label class="form-label">Assign Mentor</label>
      <select class="form-control" id="pf-mentor">
        <option value="">-- Pilih Mentor --</option>
        ${mentors.map(m=>`<option value="${m.id}" ${p?.id_mentor===m.id?'selected':''}>${escapeHtml(m.nama)} (${escapeHtml(m.jenis_mentor)})</option>`).join('')}
      </select></div>
    <div class="form-group"><label class="form-label">Nama Wali</label>
      <input type="text" class="form-control" id="pf-wali" value="${escapeHtml(p?.nama_wali||'')}" placeholder="Nama orang tua / wali" /></div>
    <div class="form-group" style="grid-column:1/-1"><label class="form-label">No. WhatsApp Wali</label>
      <input type="text" class="form-control" id="pf-nowa" value="${escapeHtml(p?.no_wa_wali||'')}" placeholder="08xxxxxxxxxx" /></div>
    <div class="form-group" style="grid-column:1/-1"><label class="form-label">Catatan Umum</label>
      <textarea class="form-control" id="pf-catatan" rows="2">${escapeHtml(p?.catatan_umum||'')}</textarea></div>
  </div>`
}

function collectPesertaForm() {
  const jenis = document.getElementById('pf-jenis')?.value
  return {
    nama_lengkap: document.getElementById('pf-nama')?.value?.trim(),
    jenis_kelamin:document.getElementById('pf-jk')?.value,
    jenis,
    id_kelas:     jenis === 'bimbel' ? (parseInt(document.getElementById('pf-kelas')?.value)||null) : null,
    paket_privat: jenis === 'privat' ? (document.getElementById('pf-paket')?.value||null) : null,
    bayar_di_awal:jenis === 'privat' ? Boolean(document.getElementById('pf-bayar-awal')?.checked) : false,
    id_mentor:    document.getElementById('pf-mentor')?.value||null,
    nama_wali:    document.getElementById('pf-wali')?.value?.trim()||null,
    no_wa_wali:   document.getElementById('pf-nowa')?.value?.trim()||null,
    catatan_umum: document.getElementById('pf-catatan')?.value,
  }
}

window.handleKelasChange = () => {
  const kelasSelect = document.getElementById('pf-kelas')
  const mentorSelect = document.getElementById('pf-mentor')
  if (!kelasSelect || !mentorSelect) return
  const selectedOpt = kelasSelect.options[kelasSelect.selectedIndex]
  const mentorId = selectedOpt?.getAttribute('data-mentor')
  if (mentorId) {
    mentorSelect.value = mentorId
  }
}

window.handleJenisChange = () => {
  const jenis = document.getElementById('pf-jenis')?.value
  const grp   = document.getElementById('pf-kelas-group')
  const pkt   = document.getElementById('pf-paket-group')
  if (grp) grp.style.display = jenis==='bimbel' ? '' : 'none'
  if (pkt) pkt.style.display = jenis==='privat' ? '' : 'none'
  if (jenis === 'bimbel') {
    window.handleKelasChange()
  }
}

// ── PEMBAYARAN PRIVAT MANAJEMEN (KHUSUS ADMIN) ──────────────
function formatRupiah(nominal) {
  const n = Number(nominal) || 0
  return 'Rp' + n.toLocaleString('id-ID')
}

function billingBadge(item) {
  switch (item.billing_status) {
    case 'tanpa_paket':
      return `<span class="badge badge-gray"><i class="fa-solid fa-circle-question"></i> Belum Pilih Paket</span>`
    case 'belum_lunas':
      return `<span class="badge badge-red"><i class="fa-solid fa-file-invoice-dollar"></i> Invoice Belum Lunas</span>`
    case 'jatuh_tempo':
      return `<span class="badge badge-red"><i class="fa-solid fa-triangle-exclamation"></i> Peringatan Bayar (${item.hadir_siklus}/${item.kuota_pertemuan}x)</span>`
    case 'lunas_awal':
      return `<span class="badge badge-emerald"><i class="fa-solid fa-circle-check"></i> Lunas (Bayar Awal)</span>`
    default:
      return `<span class="badge badge-blue"><i class="fa-solid fa-hourglass-half"></i> Berjalan (${item.hadir_siklus}/${item.kuota_pertemuan}x)</span>`
  }
}

async function renderPembayaranManage(main, showToast) {
  main.innerHTML = `<div class="page-header">
    <div>
      <div class="page-title">Manajemen <span>Pembayaran</span></div>
      <div class="page-breadcrumb">Pendataan pembayaran program Privat, peringatan kuota pertemuan &amp; Invoice (Khusus Admin)</div>
    </div>
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
      <select id="pay-filter-status" class="form-control" style="min-width:190px;background:#ffffff!important;border:1.5px solid var(--cream-300)!important;color:#2b1406!important;font-weight:600!important;">
        <option value="semua">Semua Peserta Privat</option>
        <option value="peringatan">Perlu Ditagih / Peringatan</option>
        <option value="lunas_awal">Lunas (Bayar Awal)</option>
        <option value="berjalan">Berjalan</option>
        <option value="tanpa_paket">Belum Pilih Paket</option>
      </select>
      <div class="search-wrapper">
        <i class="fa-solid fa-magnifying-glass search-icon" style="color:#81511D;"></i>
        <input type="text" id="pay-search" placeholder="Cari nama peserta privat…"
          class="form-control search-input" style="min-width:220px;background:#ffffff!important;border:1.5px solid var(--cream-300)!important;color:#2b1406!important;font-weight:600!important;" />
      </div>
    </div>
  </div>
  <div id="pembayaran-content"><div style="text-align:center;padding:40px;"><div class="spinner" style="margin:0 auto;"></div></div></div>`

  let dashboardData
  try {
    dashboardData = await adminService.getPembayaranDashboard()
  } catch (e) {
    document.getElementById('pembayaran-content').innerHTML = `
      <div class="card" style="padding:24px;border:1px solid rgba(220,38,38,0.4);">
        <div style="color:#f87171;font-weight:700;margin-bottom:6px;"><i class="fa-solid fa-triangle-exclamation"></i> Gagal memuat data pembayaran</div>
        <div style="font-size:13px;color:var(--text-card-muted);">${escapeHtml(e.message)}</div>
      </div>`
    return
  }

  const { items, pembayaranList } = dashboardData
  const warningItems = items.filter(i => i.needs_warning)
  const totalLunas = pembayaranList.filter(p => p.status === 'lunas').reduce((s, p) => s + (Number(p.nominal) || 0), 0)
  const totalUnpaidInvoices = pembayaranList.filter(p => p.status === 'belum_lunas').reduce((s, p) => s + (Number(p.nominal) || 0), 0)
  const totalJatuhTempoNominal = items
    .filter(i => i.billing_status === 'jatuh_tempo' && !i.unpaid_invoice && i.paket)
    .reduce((s, i) => s + i.paket.harga, 0)
  const totalTagihan = totalUnpaidInvoices + totalJatuhTempoNominal
  const countBayarAwal = items.filter(i => i.bayar_di_awal).length

  const contentEl = document.getElementById('pembayaran-content')
  contentEl.innerHTML = `
  ${warningItems.length > 0 ? `
  <div style="background:linear-gradient(135deg,rgba(220,38,38,0.16),rgba(245,158,11,0.14));border:1.5px solid rgba(239,68,68,0.45);border-radius:14px;padding:16px 20px;margin-bottom:20px;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
      <div style="font-weight:800;color:#fca5a5;font-size:15px;">
        <i class="fa-solid fa-bell" style="margin-right:8px;color:#fbbf24;"></i>
        Peringatan Pembayaran (${warningItems.length} Peserta Privat)
      </div>
      <span style="font-size:12px;color:#fde68a;">Klik nama peserta untuk buat invoice &amp; kirim PDF</span>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      ${warningItems.map(w => `
        <button class="btn btn-sm" onclick="openPembayaranPeserta(${w.id})"
          style="background:rgba(34,17,4,0.7);border:1px solid rgba(251,191,36,0.45);color:#fef3c7;border-radius:10px;padding:6px 12px;cursor:pointer;font-size:12px;">
          <strong>${escapeHtml(w.nama_lengkap)}</strong> — ${w.paket ? `${escapeHtml(w.paket.kategori)} ${w.hadir_siklus}/${w.kuota_pertemuan}x (${formatRupiah(w.paket.harga)})` : 'Belum pilih paket'}
        </button>`).join('')}
    </div>
  </div>` : ''}

  <div class="stats-grid" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:22px;">
    <div class="stat-card gold" style="padding:16px 18px;">
      <div class="stat-icon"><i class="fa-solid fa-wallet"></i></div>
      <div class="stat-value" style="font-size:20px;line-height:1.2;">${formatRupiah(totalLunas)}</div>
      <div class="stat-label" style="font-size:12px;">Total Pemasukan Lunas</div>
    </div>
    <div class="stat-card red" style="padding:16px 18px;">
      <div class="stat-icon"><i class="fa-solid fa-file-invoice-dollar"></i></div>
      <div class="stat-value" style="font-size:20px;line-height:1.2;">${formatRupiah(totalTagihan)}</div>
      <div class="stat-label" style="font-size:12px;">Potensi / Tagihan Belum Lunas</div>
    </div>
    <div class="stat-card orange" style="padding:16px 18px;">
      <div class="stat-icon"><i class="fa-solid fa-triangle-exclamation"></i></div>
      <div class="stat-value" style="font-size:20px;line-height:1.2;">${warningItems.length}</div>
      <div class="stat-label" style="font-size:12px;">Peserta Perlu Ditagih</div>
    </div>
    <div class="stat-card green" style="padding:16px 18px;">
      <div class="stat-icon"><i class="fa-solid fa-hand-holding-dollar"></i></div>
      <div class="stat-value" style="font-size:20px;line-height:1.2;">${countBayarAwal}</div>
      <div class="stat-label" style="font-size:12px;">Skema Bayar di Awal</div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:20px;margin-bottom:22px;">
    <div class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-chart-column"></i> Grafik Pembayaran Bulanan</div>
      </div>
      <div style="height:240px;display:flex;align-items:center;justify-content:center;">
        <canvas id="pembayaran-chart-bulanan"></canvas>
      </div>
    </div>
    <div class="card">
      <div class="card-header">
        <div class="card-title"><i class="fa-solid fa-chart-pie"></i> Distribusi Paket Privat</div>
      </div>
      <div style="height:240px;display:flex;align-items:center;justify-content:center;">
        <canvas id="pembayaran-chart-paket"></canvas>
      </div>
    </div>
  </div>

  <div id="pembayaran-table-wrapper"></div>`

  function renderPembayaranTable() {
    const filterVal = document.getElementById('pay-filter-status')?.value || 'semua'
    const q = (document.getElementById('pay-search')?.value || '').toLowerCase()

    const statusPriority = {
      belum_lunas: 0,
      jatuh_tempo: 1,
      berjalan: 2,
      tanpa_paket: 3,
      lunas_awal: 4,
    }
    const filtered = items
      .filter(item => {
        if (q && !item.nama_lengkap.toLowerCase().includes(q)) return false
        if (filterVal === 'peringatan') return item.needs_warning
        if (filterVal === 'semua') return true
        return item.billing_status === filterVal
      })
      .sort((a, b) => {
        const pa = statusPriority[a.billing_status] ?? 9
        const pb = statusPriority[b.billing_status] ?? 9
        if (pa !== pb) return pa - pb
        return (a.nama_lengkap || '').localeCompare(b.nama_lengkap || '', 'id')
      })

    document.getElementById('pembayaran-table-wrapper').innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead><tr>
          <th>Peserta Privat</th><th>Paket &amp; Harga</th><th>Kehadiran Siklus</th><th>Skema</th><th>Status Pembayaran</th><th>Aksi</th>
        </tr></thead>
        <tbody>
          ${filtered.length === 0 ? `<tr><td colspan="6" style="text-align:center;padding:28px;color:#81511D;">Tidak ada data peserta privat yang cocok.</td></tr>` :
            filtered.map(item => {
              const pct = item.kuota_pertemuan > 0 ? Math.min(100, Math.round((item.hadir_siklus / item.kuota_pertemuan) * 100)) : 0
              const barColor = item.hadir_siklus >= item.kuota_pertemuan && item.kuota_pertemuan > 0 ? '#ef4444' : '#F0AF43'
              return `<tr style="cursor:pointer;" onclick="openPembayaranPeserta(${item.id})" title="Klik untuk detail pembayaran &amp; buat invoice">
                <td>
                  <div style="font-weight:700;">${escapeHtml(item.nama_lengkap)}</div>
                  <div style="font-size:11px;color:#81511D;">Mentor: ${escapeHtml(item.mentor?.nama || '-')} ${item.nama_wali ? '• Wali: ' + escapeHtml(item.nama_wali) : ''}</div>
                </td>
                <td>
                  ${item.paket
                    ? `<div style="font-weight:700;color:#fde68a;">${escapeHtml(item.paket.kategori)} (${escapeHtml(item.paket.durasi)}) • ${item.paket.pertemuan}x • ${item.paket.jumlahPeserta}P</div>
                       <div style="font-size:12px;color:#10b981;font-weight:700;">${formatRupiah(item.paket.harga)}/bln</div>`
                    : `<span style="font-size:12px;color:#9ca3af;">Belum diatur</span>`}
                </td>
                <td>
                  ${item.kuota_pertemuan > 0 ? `
                    <div style="display:flex;align-items:center;gap:8px;">
                      <span style="font-weight:700;font-size:13px;color:${item.hadir_siklus >= item.kuota_pertemuan ? '#f87171' : '#fdf0e2'};">${item.hadir_siklus} / ${item.kuota_pertemuan}x</span>
                    </div>
                    <div style="width:100px;height:6px;background:rgba(255,255,255,0.1);border-radius:99px;margin-top:4px;overflow:hidden;">
                      <div style="width:${pct}%;height:100%;background:${barColor};border-radius:99px;"></div>
                    </div>` : '-'}
                </td>
                <td>
                  ${item.bayar_di_awal
                    ? `<span class="badge badge-emerald">Bayar di Awal</span>`
                    : `<span class="badge badge-gray">Per Siklus</span>`}
                </td>
                <td>${billingBadge(item)}</td>
                <td onclick="event.stopPropagation()">
                  <button class="btn btn-primary btn-sm" onclick="openPembayaranPeserta(${item.id})">
                    <i class="fa-solid fa-file-invoice"></i> Detail / Invoice
                  </button>
                </td>
              </tr>`
            }).join('')}
        </tbody>
      </table>
    </div>`
  }

  renderPembayaranTable()
  document.getElementById('pay-filter-status').addEventListener('change', renderPembayaranTable)
  document.getElementById('pay-search').addEventListener('input', renderPembayaranTable)

  initPembayaranCharts(items, pembayaranList)

  window.openPembayaranPeserta = (pesertaId) => {
    const item = items.find(i => i.id === pesertaId)
    if (!item) return
    openPembayaranPesertaModal(item, showToast, () => renderPembayaranManage(main, showToast))
  }
}

function initPembayaranCharts(items, pembayaranList) {
  setTimeout(() => {
    const barCanvas = document.getElementById('pembayaran-chart-bulanan')
    if (barCanvas && typeof Chart !== 'undefined') {
      const monthMap = {}
      const now = new Date()
      for (let i = 5; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        monthMap[key] = { lunas: 0, belum: 0 }
      }
      pembayaranList.forEach(p => {
        const key = p.periode_bulan || (p.created_at || '').slice(0, 7)
        if (monthMap[key]) {
          if (p.status === 'lunas') monthMap[key].lunas += Number(p.nominal) || 0
          else monthMap[key].belum += Number(p.nominal) || 0
        }
      })
      const labels = Object.keys(monthMap)
      new Chart(barCanvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Lunas (Rp)', data: labels.map(k => monthMap[k].lunas), backgroundColor: '#10b981', borderRadius: 6 },
            { label: 'Belum Lunas (Rp)', data: labels.map(k => monthMap[k].belum), backgroundColor: '#ef4444', borderRadius: 6 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            x: { ticks: { color: '#e6c5a3' }, grid: { display: false } },
            y: {
              beginAtZero: true,
              ticks: {
                color: '#e6c5a3',
                callback: v => 'Rp' + Number(v).toLocaleString('id-ID'),
              },
              grid: { color: 'rgba(240,175,67,0.1)' },
            },
          },
          plugins: {
            legend: { position: 'bottom', labels: { color: '#fdf0e2', boxWidth: 12 } },
          },
        },
      })
    }

    const pieCanvas = document.getElementById('pembayaran-chart-paket')
    if (pieCanvas && typeof Chart !== 'undefined') {
      const counts = { Regular: 0, Plus: 0, Intensif: 0, 'Belum Pilih': 0 }
      items.forEach(i => {
        if (i.paket) counts[i.paket.kategori] = (counts[i.paket.kategori] || 0) + 1
        else counts['Belum Pilih'] += 1
      })
      const keys = Object.keys(counts).filter(k => counts[k] > 0)
      if (keys.length === 0) {
        pieCanvas.parentElement.innerHTML = `<div style="color:var(--text-card-muted);font-size:13px;">Belum ada peserta privat</div>`
      } else {
        new Chart(pieCanvas, {
          type: 'doughnut',
          data: {
            labels: keys,
            datasets: [{
              data: keys.map(k => counts[k]),
              backgroundColor: ['#F0AF43', '#10b981', '#0ea5e9', '#6b7280'],
              borderWidth: 0,
            }],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '64%',
            plugins: {
              legend: { position: 'bottom', labels: { color: '#fdf0e2', boxWidth: 12, padding: 12 } },
            },
          },
        })
      }
    }
  }, 50)
}

function openPembayaranPesertaModal(item, showToast, onRefresh) {
  const paket = item.paket
  const hasUnpaid = Boolean(item.unpaid_invoice)
  const canCreateInvoice = Boolean(paket) && !hasUnpaid

  const bodyHTML = `
  <div style="display:flex;flex-direction:column;gap:16px;">
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;background:rgba(240,175,67,0.08);border:1px solid rgba(240,175,67,0.28);border-radius:12px;padding:14px;">
      <div>
        <div style="font-size:11px;color:#81511D;font-weight:700;text-transform:uppercase;">Nama Peserta</div>
        <div style="font-size:15px;font-weight:800;color:#2b1406;">${escapeHtml(item.nama_lengkap)}</div>
        <div style="font-size:12px;color:#6b4423;">Wali: ${escapeHtml(item.nama_wali || '-')} • WA: ${escapeHtml(item.no_wa_wali || '-')}</div>
      </div>
      <div>
        <div style="font-size:11px;color:#81511D;font-weight:700;text-transform:uppercase;">Paket Privat</div>
        ${paket
          ? `<div style="font-size:14px;font-weight:800;color:#2b1406;">${escapeHtml(paket.kategori)} (${escapeHtml(paket.durasi)}) • ${paket.pertemuan}x • ${paket.jumlahPeserta} Peserta</div>
             <div style="font-size:14px;font-weight:800;color:#059669;">${formatRupiah(paket.harga)} / bulan</div>`
          : `<div style="font-size:13px;color:#dc2626;font-weight:700;">Belum memilih paket</div>`}
      </div>
      <div>
        <div style="font-size:11px;color:#81511D;font-weight:700;text-transform:uppercase;">Kehadiran Siklus Ini</div>
        <div style="font-size:15px;font-weight:800;color:${item.hadir_siklus >= item.kuota_pertemuan && item.kuota_pertemuan > 0 ? '#dc2626' : '#2b1406'};">
          ${item.hadir_siklus} / ${item.kuota_pertemuan || '-'} Pertemuan
        </div>
      </div>
      <div>
        <div style="font-size:11px;color:#81511D;font-weight:700;text-transform:uppercase;">Status &amp; Skema</div>
        <div style="margin-top:4px;display:flex;gap:6px;flex-wrap:wrap;">
          ${billingBadge(item)}
          ${item.bayar_di_awal ? `<span class="badge badge-emerald">Bayar di Awal</span>` : `<span class="badge badge-gray">Per Siklus</span>`}
        </div>
      </div>
    </div>

    ${item.needs_warning ? `
    <div style="background:#fef2f2;border:1px solid #fca5a5;border-radius:10px;padding:12px 14px;color:#991b1b;font-size:13px;">
      <i class="fa-solid fa-triangle-exclamation" style="margin-right:6px;"></i>
      ${hasUnpaid
        ? `Terdapat invoice <strong>${escapeHtml(item.unpaid_invoice.nomor_invoice)}</strong> sebesar <strong>${formatRupiah(item.unpaid_invoice.nominal)}</strong> yang belum dibayar.`
        : `Mentor sudah menginput <strong>${item.hadir_siklus}x</strong> kehadiran (kuota paket ${item.kuota_pertemuan}x tercapai). Silakan buat invoice pembayaran.`}
    </div>` : ''}

    <div style="display:flex;gap:10px;flex-wrap:wrap;">
      ${hasUnpaid ? `
        <button class="btn btn-primary" id="btn-lihat-unpaid-inv">
          <i class="fa-solid fa-file-invoice"></i> Lihat / Kirim PDF Invoice (${escapeHtml(item.unpaid_invoice.nomor_invoice)})
        </button>
        <button class="btn btn-success" id="btn-lunasi-unpaid-inv" style="background:#059669;color:#fff;border:none;">
          <i class="fa-solid fa-check-double"></i> Tandai Lunas
        </button>` : ''}
      ${canCreateInvoice ? `
        <button class="btn btn-primary" id="btn-buat-invoice">
          <i class="fa-solid fa-file-invoice-dollar"></i> Buat Invoice ${item.bayar_di_awal ? '(Bayar di Awal)' : ''}
        </button>
        <button class="btn btn-success" id="btn-bayar-langsung" style="background:#059669;color:#fff;border:none;">
          <i class="fa-solid fa-money-bill-wave"></i> ${item.bayar_di_awal ? 'Catat Pembayaran di Awal (Lunas)' : 'Catat Lunas Siklus Ini'}
        </button>` : ''}
    </div>

    <div>
      <div style="font-weight:700;font-size:13px;color:#2b1406;margin-bottom:8px;">Riwayat Invoice &amp; Pembayaran</div>
      <div class="table-wrapper">
        <table class="data-table">
          <thead><tr><th>No. Invoice</th><th>Paket</th><th>Nominal</th><th>Tipe</th><th>Status</th><th>PDF</th></tr></thead>
          <tbody>
            ${item.riwayat_pembayaran.length === 0
              ? `<tr><td colspan="6" style="text-align:center;padding:16px;color:#81511D;">Belum ada riwayat pembayaran.</td></tr>`
              : item.riwayat_pembayaran.map((pay, idx) => `<tr>
                  <td style="font-size:12px;font-weight:600;">${escapeHtml(pay.nomor_invoice || '-')}</td>
                  <td style="font-size:12px;">${escapeHtml(pay.paket_nama)}</td>
                  <td style="font-weight:700;">${formatRupiah(pay.nominal)}</td>
                  <td><span class="badge ${pay.tipe_pembayaran === 'awal' ? 'badge-emerald' : 'badge-gray'}">${pay.tipe_pembayaran === 'awal' ? 'Bayar Awal' : 'Siklus'}</span></td>
                  <td><span class="badge ${pay.status === 'lunas' ? 'badge-emerald' : 'badge-red'}">${pay.status === 'lunas' ? 'Lunas' : 'Belum Lunas'}</span></td>
                  <td><button class="btn btn-ghost btn-sm" onclick="previewHistoryInvoice(${idx})"><i class="fa-solid fa-file-pdf" style="color:#dc2626;"></i></button></td>
                </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  </div>`

  showModal(`Pembayaran — ${item.nama_lengkap}`, bodyHTML, null)

  window.previewHistoryInvoice = (idx) => {
    const pay = item.riwayat_pembayaran[idx]
    if (pay) showInvoiceModal(item, pay, showToast, onRefresh)
  }

  document.getElementById('btn-lihat-unpaid-inv')?.addEventListener('click', () => {
    showInvoiceModal(item, item.unpaid_invoice, showToast, onRefresh)
  })

  document.getElementById('btn-lunasi-unpaid-inv')?.addEventListener('click', async () => {
    try {
      await adminService.catatPembayaranLunas({
        idPembayaran: item.unpaid_invoice.id,
        pesertaItem: item,
        tipePembayaran: item.unpaid_invoice.tipe_pembayaran || (item.bayar_di_awal ? 'awal' : 'siklus'),
      })
      showToast('Pembayaran berhasil ditandai lunas!', 'success')
      closeModal()
      onRefresh()
    } catch (e) { showToast('Gagal: ' + e.message, 'error') }
  })

  document.getElementById('btn-buat-invoice')?.addEventListener('click', async () => {
    try {
      const tipe = item.bayar_di_awal ? 'awal' : 'siklus'
      const inv = await adminService.createInvoicePembayaran(item, tipe)
      showToast('Invoice berhasil dibuat!', 'success')
      showInvoiceModal(item, inv, showToast, onRefresh)
    } catch (e) { showToast('Gagal membuat invoice: ' + e.message, 'error') }
  })

  document.getElementById('btn-bayar-langsung')?.addEventListener('click', async () => {
    try {
      const tipe = item.bayar_di_awal ? 'awal' : 'siklus'
      await adminService.catatPembayaranLunas({ pesertaItem: item, tipePembayaran: tipe })
      showToast('Pembayaran berhasil dicatat lunas!', 'success')
      closeModal()
      onRefresh()
    } catch (e) { showToast('Gagal: ' + e.message, 'error') }
  })
}

function showInvoiceModal(item, invoice, showToast, onRefresh) {
  const tgl = fmtDate(invoice.created_at || new Date().toISOString())
  const isLunas = invoice.status === 'lunas'
  const waNum = String(item.no_wa_wali || '').replace(/\D/g, '').replace(/^0/, '62')
  const sapaanWali = item.nama_wali ? `Bapak/Ibu ${item.nama_wali}` : 'Bapak/Ibu Wali Santri'
  const invoiceMessage = [
    `Assalamu'alaikum ${sapaanWali},`,
    ``,
    `Berikut rincian Invoice Pembayaran Program Privat *Quran Insight Academy*:`,
    `• No. Invoice: ${invoice.nomor_invoice || '-'}`,
    `• Nama Peserta: ${item.nama_lengkap}`,
    `• Paket: ${invoice.paket_nama}`,
    `• Total Tagihan: *${formatRupiah(invoice.nominal)}*`,
    `• Status: ${isLunas ? 'LUNAS' : 'BELUM LUNAS'}`,
    ``,
    `Pembayaran dapat ditransfer ke rekening resmi:`,
    `*${REKENING_QIA.bank}*`,
    `a.n. ${REKENING_QIA.atasNama}`,
    `No. Rekening: *${REKENING_QIA.noRekening}*`,
    ``,
    `Mohon konfirmasi bukti transfer setelah melakukan pembayaran. Jazakumullahu khairan.`,
  ].join('\n')

  const invoiceHTML = `
  <div id="qia-invoice-preview" style="background:#ffffff;color:#1f2937;border:1px solid #e5e7eb;border-radius:12px;padding:24px;font-family:system-ui,-apple-system,sans-serif;">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #d97706;padding-bottom:14px;margin-bottom:16px;">
      <div>
        <div style="font-size:18px;font-weight:800;color:#451a03;">QURAN INSIGHT ACADEMY</div>
        <div style="font-size:12px;color:#78350f;">Invoice Pembayaran Program Privat</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:13px;font-weight:700;color:#111827;">${escapeHtml(invoice.nomor_invoice || '-')}</div>
        <div style="font-size:11px;color:#6b7280;">Tanggal: ${escapeHtml(tgl)}</div>
        <span style="display:inline-block;margin-top:4px;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;background:${isLunas ? '#d1fae5' : '#fee2e2'};color:${isLunas ? '#065f46' : '#991b1b'};">
          ${isLunas ? 'LUNAS' : 'BELUM LUNAS'}
        </span>
      </div>
    </div>

    <div style="margin-bottom:16px;font-size:13px;">
      <div style="color:#6b7280;font-size:11px;text-transform:uppercase;font-weight:700;">Ditagihkan Kepada:</div>
      <div style="font-weight:700;font-size:15px;color:#111827;">${escapeHtml(item.nama_lengkap)}</div>
      ${item.nama_wali ? `<div style="color:#4b5563;">Wali: ${escapeHtml(item.nama_wali)}</div>` : ''}
      ${item.no_wa_wali ? `<div style="color:#4b5563;">No. WA: ${escapeHtml(item.no_wa_wali)}</div>` : ''}
    </div>

    <table style="width:100%;border-collapse:collapse;margin-bottom:18px;font-size:13px;">
      <thead>
        <tr style="background:#fef3c7;color:#78350f;">
          <th style="text-align:left;padding:10px;border:1px solid #fde68a;">Deskripsi Paket</th>
          <th style="text-align:center;padding:10px;border:1px solid #fde68a;">Tipe</th>
          <th style="text-align:right;padding:10px;border:1px solid #fde68a;">Jumlah</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="padding:10px;border:1px solid #e5e7eb;">
            <div style="font-weight:700;">Paket Privat ${escapeHtml(invoice.paket_nama)}</div>
            <div style="font-size:11px;color:#6b7280;">Kuota: ${invoice.kuota_pertemuan}x pertemuan/bulan (${invoice.jumlah_peserta} Peserta)</div>
          </td>
          <td style="padding:10px;border:1px solid #e5e7eb;text-align:center;">${invoice.tipe_pembayaran === 'awal' ? 'Pembayaran di Awal' : 'Per Siklus'}</td>
          <td style="padding:10px;border:1px solid #e5e7eb;text-align:right;font-weight:700;">${formatRupiah(invoice.nominal)}</td>
        </tr>
        <tr style="background:#f9fafb;">
          <td colspan="2" style="padding:10px;border:1px solid #e5e7eb;text-align:right;font-weight:800;">Total Tagihan</td>
          <td style="padding:10px;border:1px solid #e5e7eb;text-align:right;font-weight:800;font-size:15px;color:#b45309;">${formatRupiah(invoice.nominal)}</td>
        </tr>
      </tbody>
    </table>

    <div style="background:#fffbeb;border:1.5px solid #f59e0b;border-radius:10px;padding:14px;font-size:13px;">
      <div style="font-weight:800;color:#92400e;margin-bottom:4px;"><i class="fa-solid fa-building-columns"></i> Rekening Pembayaran Resmi:</div>
      <div style="font-weight:700;color:#111827;">${REKENING_QIA.bank}</div>
      <div>a.n. <strong>${REKENING_QIA.atasNama}</strong></div>
      <div>No. Rekening: <strong style="font-size:15px;letter-spacing:0.5px;">${REKENING_QIA.noRekening}</strong></div>
    </div>
  </div>
  <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;">
    <button class="btn btn-primary" id="btn-inv-pdf"><i class="fa-solid fa-file-pdf"></i> Download / Cetak PDF</button>
    <button class="btn btn-ghost" id="btn-inv-copy" style="border:1.5px solid #d97706;color:#92400e;background:#fffbeb;"><i class="fa-regular fa-copy"></i> Salin Pesan</button>
    ${waNum ? `<a class="btn btn-success" id="btn-inv-wa" target="_blank" rel="noopener" style="background:#16a34a;color:#fff;text-decoration:none;" href="https://wa.me/${waNum}?text=${encodeURIComponent(invoiceMessage)}"><i class="fa-brands fa-whatsapp"></i> Kirim Info ke WhatsApp</a>` : ''}
    ${!isLunas ? `<button class="btn btn-success" id="btn-inv-lunas" style="background:#059669;color:#fff;border:none;"><i class="fa-solid fa-check"></i> Tandai Lunas</button>` : ''}
  </div>`

  showModal(`Invoice — ${invoice.nomor_invoice}`, invoiceHTML, null)

  document.getElementById('btn-inv-pdf')?.addEventListener('click', () => {
    printInvoicePdf(document.getElementById('qia-invoice-preview')?.outerHTML || '', invoice.nomor_invoice)
  })

  document.getElementById('btn-inv-copy')?.addEventListener('click', async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(invoiceMessage)
      } else {
        const ta = document.createElement('textarea')
        ta.value = invoiceMessage
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      showToast('Pesan invoice berhasil disalin!', 'success')
    } catch (e) {
      showToast('Gagal menyalin pesan.', 'error')
    }
  })

  document.getElementById('btn-inv-lunas')?.addEventListener('click', async () => {
    try {
      await adminService.catatPembayaranLunas({
        idPembayaran: invoice.id,
        pesertaItem: item,
        tipePembayaran: invoice.tipe_pembayaran || (item.bayar_di_awal ? 'awal' : 'siklus'),
      })
      showToast('Invoice berhasil ditandai lunas!', 'success')
      closeModal()
      onRefresh()
    } catch (e) { showToast('Gagal: ' + e.message, 'error') }
  })
}

function printInvoicePdf(invoiceOuterHtml, title) {
  const win = window.open('', '_blank', 'width=820,height=900')
  if (!win) {
    alert('Izinkan pop-up browser untuk mencetak atau menyimpan Invoice PDF.')
    return
  }
  win.document.write(`<!DOCTYPE html>
  <html lang="id">
  <head>
    <meta charset="UTF-8" />
    <title>${escapeHtml(title || 'Invoice-QIA')}</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; padding: 28px; background: #fff; color: #111827; }
      @media print { body { padding: 0; } }
    </style>
  </head>
  <body>
    ${invoiceOuterHtml}
    <script>window.onload = () => { setTimeout(() => { window.print(); }, 250); };<\/script>
  </body>
  </html>`)
  win.document.close()
}

// ── SPREADSHEET EDITOR ───────────────────────────────────────
async function renderSpreadsheet(main, showToast) {
  main.innerHTML = `
  <div class="page-header">
    <div><div class="page-title">Spreadsheet <span>Editor</span></div>
    <div class="page-breadcrumb">Edit database secara massal langsung dari browser</div></div>
    <button class="btn btn-success" id="btn-batch-save" disabled>
      <i class="fa-solid fa-floppy-disk"></i> Simpan Semua Perubahan
    </button>
  </div>

  <div class="spreadsheet-wrapper">
    <!-- Toolbar -->
    <div class="spreadsheet-toolbar">
      <span class="toolbar-title">📊 QIA Database Editor</span>
      <div class="search-wrapper" style="position:relative;">
        <i class="fa-solid fa-magnifying-glass" style="position:absolute;left:10px;top:50%;transform:translateY(-50%);color:#81511D;font-size:13px;"></i>
        <input type="text" id="ss-search" placeholder="Filter data…"
          style="padding:6px 10px 6px 30px;border-radius:8px;border:1px solid var(--border-dark);
          background:rgba(255,255,255,0.06);color:var(--cream-100);font-size:13px;outline:none;width:200px;"
          oninput="filterSS(this.value)" />
      </div>
      <div class="spacer"></div>
      <button class="btn btn-ghost btn-sm" onclick="addSSRow()"><i class="fa-solid fa-plus"></i> Tambah Baris</button>
      <button class="btn btn-ghost btn-sm" id="btn-refresh-ss" onclick="reloadSS()"><i class="fa-solid fa-rotate"></i> Refresh</button>
    </div>

    <!-- Tabs -->
    <div class="spreadsheet-tabs" id="ss-tabs">
      ${[['peserta_bimbel','groups','Peserta Bimbel'],['peserta_privat','person','Peserta Privat'],['mentor','co_present','Mentor'],['kelas','school','Kelas'],['kehadiran','calendar_month','Kehadiran'],['kemajuan','menu_book','Kemajuan'],['penilaian','grade','Penilaian']].map(([key,icon,label])=>`
      <div class="sheet-tab ${key==='peserta_bimbel'?'active':''}" data-tab="${key}" onclick="switchSSTab('${key}',this)">
        <span class="ms" style="font-size:16px;vertical-align:middle;margin-right:4px;">${icon}</span>${label}
      </div>`).join('')}
    </div>

    <!-- Search bar -->
    <div class="ss-search-bar">
      <span class="ss-row-count" id="ss-row-count">Memuat…</span>
      <span style="flex:1;"></span>
      <span class="ss-row-count" id="ss-dirty-count" style="color:#d97706;display:none;">
        <i class="fa-solid fa-circle-dot"></i> Ada perubahan belum disimpan
      </span>
    </div>

    <!-- Spreadsheet Grid -->
    <div class="spreadsheet-scroll" id="ss-scroll">
      <div style="text-align:center;padding:48px;">
        <div class="spinner" style="margin:0 auto;width:36px;height:36px;"></div>
        <p style="color:#81511D;margin-top:14px;font-size:13px;">Memuat data…</p>
      </div>
    </div>

    <!-- Status bar -->
    <div class="spreadsheet-statusbar">
      <span class="statusbar-item"><strong id="ss-table-name">peserta_didik</strong></span>
      <span class="statusbar-item">Baris: <strong id="ss-row-total">0</strong></span>
      <span class="statusbar-spacer"></span>
      <span class="statusbar-item" style="font-size:11px;color:#81511D;">Klik sel untuk mengedit • Enter untuk konfirmasi • Esc untuk batal</span>
    </div>

    <!-- Export panel -->
    <div class="export-panel">
      <span class="export-label"><i class="fa-solid fa-file-export"></i> Export Tab Aktif:</span>
      <button class="btn btn-ghost btn-sm" onclick="exportSSTab('csv')"><i class="fa-solid fa-file-csv" style="color:#10b981;"></i> CSV</button>
      <button class="btn btn-ghost btn-sm" onclick="exportSSTab('excel')"><i class="fa-solid fa-file-excel" style="color:#059669;"></i> Excel</button>
      <span style="border-left:1px solid var(--cream-300);margin:0 4px;height:20px;"></span>
      <button class="btn btn-secondary btn-sm" onclick="exportAllSS()"><i class="fa-solid fa-boxes-stacked"></i> Export Semua Tabel (.xlsx)</button>
    </div>
  </div>`

  // Load initial tab
  state.ssActiveTab = 'peserta_bimbel'
  await loadSSData('peserta_bimbel', showToast)

  // Batch save button
  document.getElementById('btn-batch-save').addEventListener('click', () => batchSave(showToast))

  window.switchSSTab = async (tab, el) => {
    document.querySelectorAll('.sheet-tab').forEach(t=>t.classList.remove('active'))
    el.classList.add('active')
    state.ssActiveTab = tab
    state.ssDirtyRows.clear()
    state.ssNewRows = []
    await loadSSData(tab, showToast)
  }
  window.filterSS  = (q) => { state.ssFilter = q; renderSSGrid(state.ssData[state.ssActiveTab], showToast) }
  window.reloadSS  = async () => { await loadSSData(state.ssActiveTab, showToast) }
  window.addSSRow  = () => addSSRow(showToast)
  window.exportSSTab = (fmt) => {
    const data = state.ssData[state.ssActiveTab]||[]
    if (fmt==='csv') exportToCSV(data, `QIA_${state.ssActiveTab}`)
    else exportToExcel(data, `QIA_${state.ssActiveTab}`, state.ssActiveTab)
  }
  window.deleteSSRow = async (id, tab, labelName) => {
    if (!id) return
    const tableName = SS_TABLE_MAP[tab]?.table || tab
    const itemLabel = labelName ? `"${labelName}"` : 'data ini'
    if (!confirm(`Hapus ${itemLabel} secara permanen dari database?\n\nTindakan ini tidak dapat dibatalkan!`)) return
    try {
      if (tab === 'peserta' || tab === 'peserta_bimbel' || tab === 'peserta_privat') {
        await adminService.deletePeserta(id)
      } else {
        await adminService.deleteRow(tableName, id)
      }
      showToast('Data berhasil dihapus dari database! ✅', 'success')
      await loadSSData(tab, showToast)
    } catch(e) {
      showToast('Gagal menghapus: ' + e.message, 'error')
    }
  }
  window.exportAllSS = async () => {
    showToast('Mengumpulkan semua data…','info')
    try {
      const all = await adminService.exportAllTables()
      exportAllToExcel(all, 'QIA_DataLengkap')
      showToast('Export berhasil!','success')
    } catch(e) { showToast('Gagal export: '+e.message,'error') }
  }
}

// Kolom yang disembunyikan per tab spreadsheet
const SS_HIDDEN_COLS = {
  peserta_bimbel: new Set(['id','usia','id_kelas','id_mentor','nama_wali','email_wali','alamat','no_wa_wali','catatan_umum','created_at','updated_at']),
  peserta_privat: new Set(['id','usia','id_kelas','id_mentor','nama_wali','email_wali','alamat','no_wa_wali','catatan_umum','created_at','updated_at']),
}

const SS_TABLE_MAP = {
  peserta_bimbel: { table: 'peserta_didik', fetch: async () => {
    const list = await adminService.getPesertaDidik({ jenis: 'bimbel' })
    // Flatten nested mentor & kelas jadi kolom nama langsung
    return list.map(p => ({
      nama_lengkap:  p.nama_lengkap,
      jenis_kelamin: p.jenis_kelamin,
      jenis:         p.jenis,
      kelas:         p.kelas?.nama_kelas || '-',
      mentor:        p.mentor?.nama || '-',
      status:        p.status,
      _id:           p.id, // simpan id tersembunyi untuk keperluan edit
    }))
  }},
  peserta_privat: { table: 'peserta_didik', fetch: async () => {
    const list = await adminService.getPesertaDidik({ jenis: 'privat' })
    // Flatten nested mentor jadi kolom nama langsung (privat tidak punya kelas)
    return list.map(p => ({
      nama_lengkap:  p.nama_lengkap,
      jenis_kelamin: p.jenis_kelamin,
      jenis:         p.jenis,
      mentor:        p.mentor?.nama || '-',
      status:        p.status,
      _id:           p.id, // simpan id tersembunyi untuk keperluan edit
    }))
  }},
  mentor:    { table: 'profiles',      fetch: () => adminService.getMentors() },
  kelas:     { table: 'kelas',         fetch: () => adminService.getKelas() },
  kehadiran: { table: 'kehadiran',     fetch: () => adminService.exportAllData('kehadiran', '*, peserta:peserta_didik(nama_lengkap), kelas(nama_kelas)') },
  kemajuan:  { table: 'kemajuan',      fetch: () => adminService.exportAllData('kemajuan', '*, peserta:peserta_didik(nama_lengkap)') },
  penilaian: { table: 'penilaian',     fetch: () => adminService.exportAllData('penilaian', '*, peserta:peserta_didik(nama_lengkap)') },
}

async function loadSSData(tab, showToast) {
  const scroll = document.getElementById('ss-scroll')
  scroll.innerHTML = `<div style="text-align:center;padding:48px;"><div class="spinner" style="margin:0 auto;width:36px;height:36px;"></div></div>`
  const tableNameEl = document.getElementById('ss-table-name')
  const tabLabel = { peserta_bimbel: 'peserta_didik (bimbel)', peserta_privat: 'peserta_didik (privat)' }
  if (tableNameEl) tableNameEl.textContent = tabLabel[tab] || SS_TABLE_MAP[tab]?.table || tab
  try {
    const data = await SS_TABLE_MAP[tab]?.fetch() || []
    state.ssData[tab] = data
    renderSSGrid(data, showToast)
  } catch(e) {
    scroll.innerHTML = `<div style="padding:40px;text-align:center;color:#e05c4b;"><i class="fa-solid fa-triangle-exclamation" style="font-size:32px;margin-bottom:12px;display:block;"></i>${escapeHtml(e.message)}</div>`
    showToast('Gagal memuat data: ' + e.message, 'error')
  }
}

function renderSSGrid(rawData, showToast) {
  const data = rawData || []
  const q = (state.ssFilter||'').toLowerCase()
  const filtered = q ? data.filter(row => Object.values(row).some(v => String(v||'').toLowerCase().includes(q))) : data

  const countEl = document.getElementById('ss-row-count')
  const totalEl = document.getElementById('ss-row-total')
  if (countEl) countEl.textContent = `${filtered.length} dari ${data.length} baris`
  if (totalEl) totalEl.textContent = filtered.length

  if (filtered.length === 0) {
    document.getElementById('ss-scroll').innerHTML = `<div style="text-align:center;padding:60px 24px;color:#81511D;">
      <div style="font-size:42px;margin-bottom:12px;opacity:0.4;">🔍</div>
      <p>Tidak ada data yang cocok dengan filter.</p>
    </div>`
    return
  }

  // Columns: flat keys, skip nested objects & hidden cols for current tab
  const hiddenCols = SS_HIDDEN_COLS[state.ssActiveTab] || new Set()
  const firstRow = filtered[0]
  const cols = Object.entries(firstRow)
    .filter(([k,v]) => (typeof v !== 'object' || v === null) && !hiddenCols.has(k) && k !== '_id')
    .map(([k]) => k)

  const editableCols = new Set(['nama_lengkap','nama','jenis','status','jenis_kelamin',
    'no_hp','jenis_mentor','nama_kelas','hari_jadwal','jam_jadwal','kapasitas',
    'status_hadir','materi_pembahasan','catatan_sesi','perkembangan_materi',
    'kitab_surat','halaman_ayat','status_kelancaran','catatan_hafalan',
    'nilai_angka','nilai_adab','nilai_tajwid','nilai_kelancaran','catatan','deskripsi'])

  const scroll = document.getElementById('ss-scroll')
  scroll.innerHTML = `
  <table class="ss-table" id="ss-table-el">
    <thead>
      <tr>
        <th class="ss-th row-num header-row-num" style="width:36px;min-width:36px;">#</th>
        ${cols.map(c=>`<th class="ss-th">${c}</th>`).join('')}
        <th class="ss-th" style="width:48px;min-width:48px;text-align:center;">Aksi</th>
      </tr>
    </thead>
    <tbody>
      ${filtered.map((row, ri) => `
      <tr id="ss-tr-${ri}" class="${state.ssDirtyRows.has(row.id||row._id)?'row-dirty':''}">
        <td class="row-num" style="width:36px;min-width:36px;font-size:11px;">${ri+1}</td>
        ${cols.map(c => {
          const val = row[c]
          return `<td class="ss-cell" data-row="${ri}" data-col="${c}" data-id="${row.id||row._id||''}">
            <div class="ss-cell-inner ${getValClass(c,val)}" title="${escapeHtml(val)}">${val === null || val === undefined ? '' : escapeHtml(String(val))}</div>
          </td>`
        }).join('')}
        <td style="text-align:center;padding:4px 6px;border-right:1px solid #e8edf2;border-bottom:1px solid #e8edf2;">
          <button class="btn btn-ghost btn-sm" style="color:#ef4444;padding:3px 7px;border-radius:4px;cursor:pointer;" title="Hapus dari database" onclick="deleteSSRow('${row.id||row._id||''}', '${escapeJsAttr(state.ssActiveTab)}', '${escapeJsAttr(row.nama_lengkap||row.nama||'')}')">
            <i class="fa-solid fa-trash-can" style="font-size:12px;"></i>
          </button>
        </td>
      </tr>`).join('')}
    </tbody>
  </table>`

  // Click to edit
  scroll.querySelectorAll('.ss-cell').forEach(cell => {
    cell.addEventListener('click', function() {
      if (this.classList.contains('cell-editing')) return
      const col = this.dataset.col
      const ri  = parseInt(this.dataset.row)
      const id  = this.dataset.id
      if (!editableCols.has(col)) return
      startEditCell(this, filtered[ri], col, ri, id, filtered, showToast)
    })
  })
}

function startEditCell(cell, row, col, ri, id, allData, showToast) {
  // Mark all other cells done
  document.querySelectorAll('.ss-cell.cell-editing').forEach(c => c.classList.remove('cell-editing'))
  cell.classList.add('cell-editing')
  const currentVal = row[col]
  const inner = cell.querySelector('.ss-cell-inner')
  inner.style.display = 'none'

  const selectCols = {
    status:           ['aktif','nonaktif','lulus'],
    status_hadir:     ['hadir','izin','sakit','alpa'],
    jenis:            ['bimbel','privat'],
    jenis_mentor:     ['bimbel','privat','keduanya'],
    status_kelancaran:['lancar','cukup','perlu_ulang'],
    jenis_kelamin:    ['L','P'],
  }

  let editor
  if (selectCols[col]) {
    editor = document.createElement('select')
    editor.className = 'ss-cell-editor-select'
    selectCols[col].forEach(opt => {
      const o = document.createElement('option')
      o.value = opt; o.textContent = opt
      if (opt === String(currentVal)) o.selected = true
      editor.appendChild(o)
    })
  } else {
    editor = document.createElement('input')
    editor.type = 'text'
    editor.className = 'ss-cell-editor'
    editor.value = currentVal === null || currentVal === undefined ? '' : String(currentVal)
  }

  cell.appendChild(editor)
  editor.focus()
  if (editor.select) editor.select()

  const commit = () => {
    const newVal = editor.tagName === 'SELECT' ? editor.value : editor.value.trim()
    cell.removeChild(editor)
    inner.style.display = ''
    inner.textContent = newVal
    inner.className = `ss-cell-inner ${getValClass(col, newVal)}`
    cell.classList.remove('cell-editing')
    if (String(newVal) !== String(currentVal || '')) {
      // Mark dirty
      row[col] = newVal
      state.ssDirtyRows.add(id || ri)
      const tr = document.getElementById('ss-tr-'+ri)
      if (tr) tr.classList.add('row-dirty')
      document.getElementById('ss-dirty-count').style.display = ''
      const btn = document.getElementById('btn-batch-save')
      if (btn) { btn.disabled = false }
    }
  }
  const cancel = () => {
    cell.removeChild(editor)
    inner.style.display = ''
    cell.classList.remove('cell-editing')
  }
  editor.addEventListener('blur', commit)
  editor.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); commit() }
    if (e.key === 'Escape') { cancel() }
  })
}

function addSSRow() {
  const scroll = document.getElementById('ss-scroll')
  const tbody = scroll.querySelector('tbody')
  if (!tbody) return
  const ri = tbody.rows.length
  const tr = document.createElement('tr')
  tr.id = `ss-tr-${ri}`
  tr.classList.add('row-new')
  tr.innerHTML = `<td class="row-num">NEW</td><td colspan="20" style="padding:12px 16px;"><input type="text" placeholder="Gunakan form 'Tambah Peserta Didik' untuk baris baru yang valid…" style="width:100%;background:transparent;border:none;outline:none;font-size:13px;color:#81511D;" readonly /></td>`
  tbody.appendChild(tr)
  tr.scrollIntoView({ behavior: 'smooth' })
}

async function batchSave(showToast) {
  const tab = state.ssActiveTab
  const data = state.ssData[tab] || []
  const dirtyData = data.filter(row => state.ssDirtyRows.has(row.id) || state.ssDirtyRows.has(String(row.id)))
  if (dirtyData.length === 0) { showToast('Tidak ada perubahan.','info'); return }

  const btn = document.getElementById('btn-batch-save')
  btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Menyimpan…'

  const table = SS_TABLE_MAP[tab]?.table
  if (!table) { showToast('Tabel tidak dikenali.','error'); return }

  try {
    // Filter only editable columns
    const cleanRows = dirtyData.map(row => {
      const { peserta, mentor, kelas, ...rest } = row
      return rest
    })
    await adminService.bulkUpdatePeserta(cleanRows) // generic upsert
    state.ssDirtyRows.clear()
    document.getElementById('ss-dirty-count').style.display = 'none'
    showToast(`${dirtyData.length} baris berhasil disimpan! ✅`, 'success')
    btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Semua Perubahan'
    await loadSSData(tab, showToast)
  } catch(e) {
    showToast('Gagal menyimpan: ' + e.message, 'error')
    btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Semua Perubahan'
  }
}

function getValClass(col, val) {
  if (!val) return ''
  if (col==='status') return val==='aktif'?'text-green':val==='nonaktif'?'text-red':''
  if (col==='status_hadir') return val==='hadir'?'text-green':val==='alpa'?'text-red':val==='izin'?'text-yellow':'text-blue'
  if (col==='status_kelancaran') return val==='lancar'?'text-green':val==='perlu_ulang'?'text-red':'text-yellow'
  return ''
}

// ── EXPORT PAGE ──────────────────────────────────────────────
function renderExport(main, showToast) {
  main.innerHTML = `
  <div class="page-header">
    <div><div class="page-title">Export <span>Data</span></div>
    <div class="page-breadcrumb">Unduh data ke file Excel, CSV, atau JSON</div></div>
  </div>

  <div class="grid-2">
    ${[
      ['fa-users','Peserta Didik','Semua data peserta didik aktif beserta info wali','peserta'],
      ['fa-chalkboard-user','Mentor / Asatidz','Daftar semua mentor','mentor'],
      ['fa-door-open','Kelas Bimbel','Data kelas beserta mentor pengampu','kelas'],
      ['fa-calendar-check','Data Kehadiran','Rekap seluruh absensi peserta didik','kehadiran'],
      ['fa-book-quran','Kemajuan Hafalan','Riwayat kemajuan hafalan semua peserta didik','kemajuan'],
      ['fa-star','Penilaian','Data penilaian semua peserta didik','penilaian'],
    ].map(([icon,title,desc,tab])=>`
    <div class="card">
      <div style="display:flex;align-items:center;gap:14px;margin-bottom:14px;">
        <div style="width:44px;height:44px;border-radius:12px;
          background:linear-gradient(135deg,var(--gold-600),var(--gold-400));
          display:flex;align-items:center;justify-content:center;font-size:20px;color:#1a0a02;">
          <i class="fa-solid ${icon}"></i></div>
        <div>
          <h4 style="color:var(--cream-100);">${title}</h4>
          <p style="font-size:12px;color:var(--text-card-muted);">${desc}</p>
        </div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-secondary btn-sm" onclick="doExport('${tab}','excel')">
          <i class="fa-solid fa-file-excel" style="color:#10b981;"></i> Excel
        </button>
        <button class="btn btn-secondary btn-sm" onclick="doExport('${tab}','csv')">
          <i class="fa-solid fa-file-csv" style="color:#F0AF43;"></i> CSV
        </button>
        <button class="btn btn-secondary btn-sm" onclick="doExport('${tab}','json')">
          <i class="fa-solid fa-file-code" style="color:#60a5fa;"></i> JSON
        </button>
      </div>
    </div>`).join('')}
  </div>

  <div class="card" style="margin-top:20px;">
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:16px;">
      <div style="width:44px;height:44px;border-radius:12px;
        background:linear-gradient(135deg,var(--emerald-700),var(--emerald-500));
        display:flex;align-items:center;justify-content:center;font-size:20px;color:white;">
        <i class="fa-solid fa-boxes-stacked"></i></div>
      <div>
        <h4 style="color:var(--cream-100);">Export Semua Tabel Sekaligus</h4>
        <p style="font-size:12px;color:var(--text-card-muted);">Download 1 file Excel dengan 6 sheet (semua tabel)</p>
      </div>
    </div>
    <button class="btn btn-success" id="btn-export-all">
      <i class="fa-solid fa-file-excel"></i> Download Semua Data (Multi-Sheet Excel)
    </button>
  </div>`

  window.doExport = async (tab, fmt) => {
    showToast('Mengambil data…','info')
    try {
      const data = await SS_TABLE_MAP[tab]?.fetch() || []
      if (fmt==='csv')   exportToCSV(data, `QIA_${tab}`)
      if (fmt==='excel') exportToExcel(data, `QIA_${tab}`, tab)
      if (fmt==='json')  exportToJSON(data, `QIA_${tab}`)
      showToast('Export berhasil!','success')
    } catch(e) { showToast('Gagal export: '+e.message,'error') }
  }

  document.getElementById('btn-export-all').addEventListener('click', async () => {
    showToast('Mengumpulkan semua data…','info')
    try {
      const all = await adminService.exportAllTables()
      exportAllToExcel(all, 'QIA_DataLengkap')
      showToast('Export berhasil!','success')
    } catch(e) { showToast('Gagal: '+e.message,'error') }
  })
}

// ── ACTIVITY LOG ─────────────────────────────────────────────
async function renderActivity(main, showToast) {
  main.innerHTML = `<div class="page-header">
    <div class="page-title">Log <span>Aktivitas</span></div>
  </div>
  <div class="table-wrapper">
    <table class="data-table">
      <thead><tr><th>Waktu</th><th>User</th><th>Aksi</th><th>Entitas</th><th>ID</th></tr></thead>
      <tbody id="activity-tbody"><tr><td colspan="5" style="text-align:center;padding:28px;"><div class="spinner" style="margin:0 auto;width:28px;height:28px;"></div></td></tr></tbody>
    </table>
  </div>`
  try {
    const stats = await adminService.getDashboardStats()
    const logs  = stats?.aktivitas_terbaru || []
    document.getElementById('activity-tbody').innerHTML = logs.length===0 ?
      `<tr><td colspan="5" style="text-align:center;padding:28px;color:#81511D;">Belum ada log aktivitas.</td></tr>` :
      logs.map(a=>`<tr>
        <td style="font-size:12px;">${fmtDate(a.created_at)}</td>
        <td style="font-size:12px;">${a.id_user?.slice(0,8)||'system'}…</td>
        <td><span style="font-weight:600;">${a.action}</span></td>
        <td>${a.entity_type||'-'}</td>
        <td style="font-size:12px;">${a.entity_id||'-'}</td>
      </tr>`).join('')
  } catch(e) { showToast('Gagal memuat log.','error') }
}

// ── MODAL HELPERS ─────────────────────────────────────────────
function showModal(title, bodyHTML, onSave) {
  document.getElementById('admin-modal-title').textContent = title
  document.getElementById('admin-modal-body').innerHTML = bodyHTML
  const footer = document.getElementById('admin-modal-footer')
  if (onSave) {
    footer.innerHTML = `
    <button class="btn btn-ghost" onclick="closeModal()">Batal</button>
    <button class="btn btn-primary" id="modal-save-btn"><i class="fa-solid fa-floppy-disk"></i> Simpan</button>`
    document.getElementById('modal-save-btn').addEventListener('click', onSave)
  } else {
    footer.innerHTML = `<button class="btn btn-ghost" onclick="closeModal()">Tutup</button>`
  }
  const inner = document.getElementById('admin-modal-inner')
  inner.className = bodyHTML.length > 1500 ? 'modal modal-lg' : 'modal'
  document.getElementById('admin-modal').classList.add('show')
}
function closeModal() {
  document.getElementById('admin-modal').classList.remove('show')
}
window.closeModal = closeModal

// ── Helpers ─────────────────────────────────────────────────
function jenisChip(jenis) {
  const map = { bimbel:'badge-gold', privat:'badge-emerald', keduanya:'badge-blue' }
  return `<span class="badge ${map[jenis]||'badge-gray'}">${escapeHtml(jenis || '-')}</span>`
}
function statusChip(status) {
  const s = escapeHtml(status || '-')
  return status === 'aktif'
    ? `<span class="badge badge-emerald">● Aktif</span>`
    : `<span class="badge badge-red">● ${s}</span>`
}
function fmtDate(d) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
}
function escapeHtml(str) {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}
// Escape untuk nilai string di dalam inline JS (onclick="fn('...')")
function escapeJsAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '\\n')
}
