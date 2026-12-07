// ============================================================
// QIA — Export Utilities (CSV & Excel)
// src/lib/export-utils.js
// ============================================================

import * as XLSX from 'xlsx'

// ────────────────────────────────────────────────────────────
// Helper: Flatten nested object (untuk export nested joins)
// ────────────────────────────────────────────────────────────
function flattenObject(obj, prefix = '') {
  const result = {}
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}_${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      Object.assign(result, flattenObject(v, key))
    } else if (!Array.isArray(v)) {
      result[key] = v
    }
  }
  return result
}

// ────────────────────────────────────────────────────────────
// Helper: cegah formula injection pada CSV/Excel
// Sel yang diawali = + - @ TAB atau CR bisa dieksekusi sebagai formula
// saat file dibuka di Excel/Google Sheets.
// ────────────────────────────────────────────────────────────
function sanitizeSpreadsheetCell(value) {
  if (value === null || value === undefined) return ''
  const s = String(value)
  if (/^[=+\-@\t\r]/.test(s)) return "'" + s
  return s
}

function sanitizeRowForSpreadsheet(row) {
  const out = {}
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === 'string' ? sanitizeSpreadsheetCell(v) : v
  }
  return out
}

// ────────────────────────────────────────────────────────────
// Export ke CSV
// ────────────────────────────────────────────────────────────
export function exportToCSV(data, filename = 'export') {
  if (!data || !data.length) { alert('Tidak ada data untuk diekspor.'); return }
  const flat = data.map(row => flattenObject(row))
  const headers = [...new Set(flat.flatMap(Object.keys))]
  const csvRows = [
    headers.map(sanitizeSpreadsheetCell).join(','),
    ...flat.map(row =>
      headers.map(h => {
        const val = sanitizeSpreadsheetCell(row[h])
        const str = String(val).replace(/"/g, '""')
        return str.includes(',') || str.includes('"') || str.includes('\n') ? `"${str}"` : str
      }).join(',')
    )
  ]
  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
  downloadBlob(blob, `${filename}.csv`)
}

// ────────────────────────────────────────────────────────────
// Export ke Excel (.xlsx) — satu sheet
// ────────────────────────────────────────────────────────────
export function exportToExcel(data, filename = 'export', sheetName = 'Data') {
  if (!data || !data.length) { alert('Tidak ada data untuk diekspor.'); return }
  const flat = data.map(row => sanitizeRowForSpreadsheet(flattenObject(row)))
  const ws = XLSX.utils.json_to_sheet(flat)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  // Auto column width
  const cols = Object.keys(flat[0] || {}).map(k => ({
    wch: Math.max(k.length, ...flat.map(r => String(r[k] ?? '').length))
  }))
  ws['!cols'] = cols
  XLSX.writeFile(wb, `${filename}.xlsx`)
}

// ────────────────────────────────────────────────────────────
// Export multi-sheet Excel (semua tabel sekaligus)
// ────────────────────────────────────────────────────────────
export function exportAllToExcel(tables, filename = 'QIA_DataLengkap') {
  const wb = XLSX.utils.book_new()
  for (const [name, data] of Object.entries(tables)) {
    if (!data || !data.length) continue
    const flat = data.map(row => sanitizeRowForSpreadsheet(flattenObject(row)))
    const ws = XLSX.utils.json_to_sheet(flat)
    const cols = Object.keys(flat[0] || {}).map(k => ({
      wch: Math.max(k.length, ...flat.map(r => String(r[k] ?? '').length))
    }))
    ws['!cols'] = cols
    XLSX.utils.book_append_sheet(wb, ws, name.substring(0, 31)) // Excel sheet name max 31 chars
  }
  XLSX.writeFile(wb, `${filename}.xlsx`)
}

// ────────────────────────────────────────────────────────────
// Export JSON
// ────────────────────────────────────────────────────────────
export function exportToJSON(data, filename = 'export') {
  if (!data || !data.length) { alert('Tidak ada data untuk diekspor.'); return }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  downloadBlob(blob, `${filename}.json`)
}

// Helper: Deduplikasi entri array berdasarkan tanggal (ambil entri terbaru/terlengkap)
function deduplicateByDate(items, dateField = 'tanggal') {
  if (!Array.isArray(items)) return []
  const map = new Map()
  items.forEach(item => {
    if (!item || !item[dateField]) return
    const key = String(item[dateField]).trim()
    const existing = map.get(key)
    if (!existing) {
      map.set(key, item)
    } else {
      // Prioritaskan entri yang punya ID lebih besar (terbaru dibuat / disimpan)
      const existingId = Number(existing.id) || 0
      const itemId = Number(item.id) || 0
      if (itemId > existingId) {
        map.set(key, item)
      } else if (itemId === existingId) {
        const existingScore = (existing.kitab_surat ? 1 : 0) + (existing.nilai_angka !== undefined && existing.nilai_angka !== null ? 1 : 0)
        const itemScore = (item.kitab_surat ? 1 : 0) + (item.nilai_angka !== undefined && item.nilai_angka !== null ? 1 : 0)
        if (itemScore >= existingScore) {
          map.set(key, item)
        }
      }
    }
  })
  return Array.from(map.values()).sort((a, b) => String(b[dateField] || '').localeCompare(String(a[dateField] || '')))
}

// Helper: amankan teks catatan (plain text) agar karakter HTML tidak merusak layout PDF
function escapeNoteHtml(str) {
  if (str === null || str === undefined) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

// Helper: rapikan teks catatan — pertahankan baris baru & paragraf (CRLF -> LF)
function formatNote(str) {
  return escapeNoteHtml(str).replace(/\r\n?/g, '\n')
}

// ────────────────────────────────────────────────────────────
// Generate PDF print preview via browser print
// ────────────────────────────────────────────────────────────
export function printRaporPeserta(pesertaData, options = {}) {
  const { peserta, mentor, kelas, kemajuan, penilaian, kehadiran_summary, riwayat_kehadiran, catatan_mentor } = pesertaData || {}
  const rekapan = options.rekapan || pesertaData.rekapan_terpilih || null
  
  // Deduplikasi data kemajuan, penilaian & kehadiran per tanggal
  // Menghindari duplikat jika mentor tidak sengaja menekan tombol simpan lebih dari 1 kali
  let cleanKemajuan = deduplicateByDate(kemajuan, 'tanggal')
  let cleanPenilaian = deduplicateByDate(penilaian, 'tanggal')
  let cleanKehadiran = deduplicateByDate(riwayat_kehadiran, 'tanggal')

  // Jika mencetak rekapan tertentu, filter sesi sesuai rekapan
  if (rekapan) {
    if (Array.isArray(rekapan.sesi_ids) && rekapan.sesi_ids.length > 0) {
      const allowedIds = new Set(rekapan.sesi_ids.map(Number))
      cleanKehadiran = cleanKehadiran.filter(h => allowedIds.has(Number(h.id)))
      const dates = new Set(cleanKehadiran.map(h => h.tanggal).filter(Boolean))
      cleanKemajuan = cleanKemajuan.filter(k => dates.has(k.tanggal))
      cleanPenilaian = cleanPenilaian.filter(p => dates.has(p.tanggal))
    } else if (rekapan.periode_bulan) {
      cleanKehadiran = cleanKehadiran.filter(h => String(h.tanggal || '').startsWith(rekapan.periode_bulan))
      cleanKemajuan = cleanKemajuan.filter(k => String(k.tanggal || '').startsWith(rekapan.periode_bulan))
      cleanPenilaian = cleanPenilaian.filter(p => String(p.tanggal || '').startsWith(rekapan.periode_bulan))
    } else if (rekapan.tanggal_mulai && rekapan.tanggal_selesai) {
      cleanKehadiran = cleanKehadiran.filter(h => h.tanggal >= rekapan.tanggal_mulai && h.tanggal <= rekapan.tanggal_selesai)
      cleanKemajuan = cleanKemajuan.filter(k => k.tanggal >= rekapan.tanggal_mulai && k.tanggal <= rekapan.tanggal_selesai)
      cleanPenilaian = cleanPenilaian.filter(p => p.tanggal >= rekapan.tanggal_mulai && p.tanggal <= rekapan.tanggal_selesai)
    }
  }

  const kemajuanList = cleanKemajuan.slice(0, 30)
  const nilaiList = cleanPenilaian.slice(0, 30)

  // Kumpulkan catatan sesi dari riwayat kehadiran yang sudah bersih
  const catatanSesiList = cleanKehadiran
    .filter(h => (h.catatan_sesi || h.perkembangan_materi))
    .map(h => ({
      tanggal: h.tanggal || '',
      status: h.status_hadir || '',
      catatan: h.catatan_sesi || h.perkembangan_materi || ''
    }))
    .slice(0, 30)

  // Hitung ringkasan kehadiran akurat dari data yang sudah bersih
  const hadirCount = rekapan?.total_hadir !== undefined && rekapan?.total_hadir !== null ? rekapan.total_hadir : (cleanKehadiran.length > 0 ? cleanKehadiran.filter(h => h.status_hadir === 'hadir').length : (kehadiran_summary?.hadir || 0))
  const izinCount  = rekapan?.total_izin !== undefined && rekapan?.total_izin !== null ? rekapan.total_izin : (cleanKehadiran.length > 0 ? cleanKehadiran.filter(h => h.status_hadir === 'izin').length : (kehadiran_summary?.izin || 0))
  const sakitCount = rekapan?.total_sakit !== undefined && rekapan?.total_sakit !== null ? rekapan.total_sakit : (cleanKehadiran.length > 0 ? cleanKehadiran.filter(h => h.status_hadir === 'sakit').length : (kehadiran_summary?.sakit || 0))
  const alpaCount  = rekapan?.total_alpa !== undefined && rekapan?.total_alpa !== null ? rekapan.total_alpa : (cleanKehadiran.length > 0 ? cleanKehadiran.filter(h => h.status_hadir === 'alpa' || (!['hadir','izin','sakit'].includes(h.status_hadir) && h.status_hadir)).length : (kehadiran_summary?.alpa || 0))
  const totalPertemuan = hadirCount + izinCount + sakitCount + alpaCount
  const pctHadir = totalPertemuan > 0 ? Math.round((hadirCount / totalPertemuan) * 100) : (kehadiran_summary?.total ? Math.round(((kehadiran_summary.hadir || 0) / kehadiran_summary.total) * 100) : 0)

  const validNilai = nilaiList.filter(n => n.nilai_angka !== null && n.nilai_angka !== undefined && !isNaN(parseFloat(n.nilai_angka)))
  const avgNilai = rekapan?.rata_nilai !== undefined && rekapan?.rata_nilai !== null
    ? Number(rekapan.rata_nilai).toFixed(1)
    : (validNilai.length > 0 ? (validNilai.reduce((s, n) => s + parseFloat(n.nilai_angka), 0) / validNilai.length).toFixed(1) : '-')

  const subTitle = rekapan?.judul_rekap
    ? `Laporan ${rekapan.judul_rekap}`
    : (peserta?.jenis === 'privat' ? 'Laporan Perkembangan Program Privat' : 'Laporan Perkembangan Peserta Didik')

  const badgeText = rekapan?.judul_rekap
    ? `${(peserta?.jenis || 'BIMBEL').toUpperCase()} — ${rekapan.judul_rekap.toUpperCase()}`
    : (peserta?.jenis?.toUpperCase() || 'BIMBEL')

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>Rapor — ${escapeNoteHtml(peserta?.nama_lengkap || '')} — ${escapeNoteHtml(rekapan?.judul_rekap || 'QIA')}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Plus Jakarta Sans', sans-serif; color: #1a0a02; background: #fff; padding: 20px; }
  .header { text-align: center; border-bottom: 3px solid #F0AF43; padding-bottom: 16px; margin-bottom: 20px; }
  .header h1 { font-size: 22px; color: #221104; }
  .header p { color: #81511D; font-size: 14px; font-weight: 700; margin-top: 4px; }
  .badge { display: inline-block; background: #221104; color: #F0AF43; padding: 4px 12px; border-radius: 20px; font-size: 12px; font-weight: 700; margin-top: 8px; }
  .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
  .info-card { background: #fdf0e2; border: 1px solid #e8d4bc; border-radius: 10px; padding: 14px; }
  .info-card h3 { font-size: 12px; color: #81511D; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }
  .info-card .val { font-size: 15px; font-weight: 600; color: #1a0a02; }
  .stat-row { display: flex; gap: 12px; margin-bottom: 20px; }
  .stat-box { flex: 1; text-align: center; background: #221104; color: #fdf0e2; border-radius: 10px; padding: 12px 8px; }
  .stat-box .n { font-size: 24px; font-weight: 700; color: #F0AF43; }
  .stat-box .l { font-size: 11px; opacity: 0.7; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
  th { background: #221104; color: #F0AF43; padding: 8px 10px; text-align: left; font-size: 12px; }
  td { padding: 7px 10px; border-bottom: 1px solid #e8d4bc; }
  tr:nth-child(even) td { background: #fdf8f3; }
  h2.section { font-size: 14px; color: #221104; border-left: 3px solid #F0AF43; padding-left: 10px; margin: 16px 0 10px; }
  .note-box { background: #fdf8f3; border: 1px solid #e8d4bc; border-left: 3px solid #F0AF43; border-radius: 6px; padding: 10px 14px; margin-bottom: 8px; }
  .note-box .note-meta { font-size: 11px; color: #81511D; margin-bottom: 4px; }
  .note-box .note-text { font-size: 13px; color: #1a0a02; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
  .note-paragraph { white-space: pre-line; overflow-wrap: anywhere; }
  .note-cell { white-space: pre-line; overflow-wrap: anywhere; line-height: 1.6; vertical-align: top; }
  .badge-status { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 10px; font-weight: 600; text-transform: uppercase; }
  .badge-hadir { background: #d1fae5; color: #065f46; }
  .badge-izin  { background: #fef3c7; color: #92400e; }
  .badge-sakit { background: #dbeafe; color: #1e40af; }
  .badge-alpa  { background: #fee2e2; color: #991b1b; }
  .rekap-eval-card { background: #f0fdf4; border: 1.5px solid #86efac; border-radius: 10px; padding: 14px 18px; margin-bottom: 18px; }
  .footer { text-align: center; font-size: 11px; color: #81511D; margin-top: 24px; border-top: 1px solid #e8d4bc; padding-top: 12px; }
</style>
</head>
<body>
<div class="header">
  <h1>Quran Insight Academy</h1>
  <p>${escapeNoteHtml(subTitle)}</p>
  <span class="badge">${escapeNoteHtml(badgeText)}</span>
</div>

<div class="info-grid">
  <div class="info-card">
    <h3>Nama Peserta Didik</h3>
    <div class="val">${escapeNoteHtml(peserta?.nama_lengkap || '-')}</div>
  </div>
  <div class="info-card">
    <h3>Kelas / Program</h3>
    <div class="val">${escapeNoteHtml(kelas?.nama_kelas || (peserta?.jenis === 'privat' ? 'Program Privat' : '-'))}</div>
  </div>
  <div class="info-card">
    <h3>Mentor / Ustadz</h3>
    <div class="val">${escapeNoteHtml(mentor?.nama || '-')}</div>
  </div>
  <div class="info-card">
    <h3>Rata-rata Nilai</h3>
    <div class="val" style="color:#059669; font-size:20px;">${avgNilai}</div>
  </div>
</div>

${rekapan ? `
<div class="rekap-eval-card">
  <div style="font-size:13px;font-weight:700;color:#166534;margin-bottom:6px;display:flex;align-items:center;gap:6px;">
    📋 Evaluasi Rekapan: ${escapeNoteHtml(rekapan.judul_rekap || 'Rekapan')}
  </div>
  ${rekapan.catatan_evaluasi ? `<div class="note-paragraph" style="font-size:13px;color:#1e293b;line-height:1.6;margin-bottom:8px;"><strong>Catatan Mentor:</strong> ${formatNote(rekapan.catatan_evaluasi)}</div>` : ''}
  ${rekapan.rekomendasi ? `<div class="note-paragraph" style="font-size:13px;color:#166534;line-height:1.6;margin-bottom:6px;"><strong>Rekomendasi Kelanjutan:</strong> ${formatNote(rekapan.rekomendasi)}</div>` : ''}
  ${rekapan.capaian_hafalan ? `<div class="note-paragraph" style="font-size:12.5px;color:#334155;"><strong>Capaian Hafalan Terakhir:</strong> ${formatNote(rekapan.capaian_hafalan)}</div>` : ''}
</div>
` : ''}

<h2 class="section">Rekap Kehadiran ${rekapan ? `(${totalPertemuan} Sesi)` : ''}</h2>
<div class="stat-row">
  <div class="stat-box"><div class="n">${hadirCount}</div><div class="l">Hadir</div></div>
  <div class="stat-box"><div class="n">${izinCount}</div><div class="l">Izin</div></div>
  <div class="stat-box"><div class="n">${sakitCount}</div><div class="l">Sakit</div></div>
  <div class="stat-box"><div class="n">${alpaCount}</div><div class="l">Alpa</div></div>
  <div class="stat-box" style="background:#059669;"><div class="n" style="color:#fff;">${pctHadir}%</div><div class="l">Kehadiran</div></div>
</div>

<h2 class="section">Riwayat Kemajuan Hafalan</h2>
<table>
  <tr><th>Tanggal</th><th>Kitab / Surah</th><th>Halaman / Ayat</th><th>Status</th></tr>
  ${kemajuanList.length > 0
    ? kemajuanList.map(k => `<tr>
        <td>${escapeNoteHtml(k.tanggal || '')}</td>
        <td>${escapeNoteHtml(k.kitab_surat || '-')}</td>
        <td>${escapeNoteHtml(k.halaman_ayat || '-')}</td>
        <td><span style="font-weight:600;text-transform:capitalize;">${escapeNoteHtml(k.status_kelancaran || '-')}</span></td>
      </tr>`).join('')
    : '<tr><td colspan="4" style="text-align:center;color:#81511D;font-style:italic;padding:12px;">Belum ada catatan kemajuan hafalan</td></tr>'
  }
</table>

${catatanSesiList.length ? `
<h2 class="section">Catatan Sesi</h2>
${catatanSesiList.map(c => {
  const badgeClass = c.status === 'hadir' ? 'badge-hadir' : c.status === 'izin' ? 'badge-izin' : c.status === 'sakit' ? 'badge-sakit' : c.status === 'alpa' ? 'badge-alpa' : ''
  return `<div class="note-box">
  <div class="note-meta">${escapeNoteHtml(c.tanggal)}${c.status ? ` &nbsp;·&nbsp; <span class="badge-status ${badgeClass}">${escapeNoteHtml(c.status)}</span>` : ''}</div>
  <div class="note-text">${formatNote(c.catatan)}</div>
</div>`
}).join('')}` : ''}

${catatan_mentor?.length ? `
<h2 class="section">Catatan Mentor</h2>
<table>
  <tr><th>Tanggal</th><th>Catatan</th></tr>
  ${(catatan_mentor || []).slice(0,5).map(c => `<tr><td style="vertical-align:top;">${escapeNoteHtml(c.tanggal||'')}</td><td class="note-cell">${formatNote(c.isi_catatan || '')}</td></tr>`).join('')}
</table>` : ''}

<div class="footer">
  Dicetak: ${new Date().toLocaleDateString('id-ID', { weekday:'long', year:'numeric', month:'long', day:'numeric' })} — Quran Insight Academy
</div>
<script>window.onload = () => { window.print(); window.onafterprint = () => window.close(); }<\/script>
</body></html>`

  const win = window.open('', '_blank', 'width=800,height=900')
  if (!win) return
  win.document.write(html)
  win.document.close()
}

// ────────────────────────────────────────────────────────────
// Helper: Download blob
// ────────────────────────────────────────────────────────────
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename
  document.body.appendChild(a); a.click()
  document.body.removeChild(a); URL.revokeObjectURL(url)
}
