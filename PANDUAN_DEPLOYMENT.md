# 🚀 Panduan Deployment — Portal QIA
## GitHub → Supabase → Cloudflare Pages

---

## LANGKAH 1 — Setup Supabase (Backend Database)

### 1.1 Buat Project Supabase
1. Buka **[supabase.com](https://supabase.com)** → klik **"New Project"**
2. Isi:
   - **Name**: `portal-qia`
   - **Database Password**: *(simpan baik-baik)*
   - **Region**: Southeast Asia (Singapore)
3. Tunggu hingga project selesai di-provision (~1-2 menit)

### 1.2 Jalankan Schema Database
1. Di Supabase Dashboard → **SQL Editor → New Query**
2. Copy-paste seluruh isi file `supabase/schema.sql`
3. Klik **"Run"** — pastikan muncul `Success`

### 1.3 Buat Akun Admin
1. Buka **Authentication → Users → Add User → Create new user**
2. Isi:
   - **Email**: `portalqia@gmail.com`
   - **Password**: password acak yang kuat (minimal 12 karakter, kombinasi huruf besar/kecil, angka, simbol).
     **Jangan** memakai password contoh/default yang pernah tertulis di dokumentasi.
   - ✅ **Auto Confirm User** (centang)
3. Klik **"Create User"**
4. **PENTING**: Salin UUID user yang baru dibuat

> ⚠️ Jangan pernah memakai ulang password lama yang pernah tertulis di repo publik — password tersebut
> sudah terekspos di repository publik dan harus dianggap bocor.

### 1.4 Jalankan Seed Admin & Hardening
1. **SQL Editor → New Query**
2. Copy isi `supabase/seed.sql`
3. **Ganti** `v_admin_id` dengan UUID yang disalin:
   ```sql
   v_admin_id uuid := 'PASTE-UUID-ANDA-DI-SINI';
   ```
4. Klik **"Run"**
5. **Wajib**: jalankan juga `supabase/security_hardening.sql` (paling akhir, setelah semua
   migration lain). File ini menutup akses anon ke data pribadi, mengunci RPC, dan
   mengaktifkan token Portal Wali.

### 1.5 Ambil API Keys
1. **Project Settings → API**
2. Salin:
   - **Project URL** → `https://xxxxxxxxxx.supabase.co`
   - **anon / public key** → `eyJhbGci...`
3. **JANGAN** menyalin `service_role` key ke frontend, `.env` yang di-commit, atau kode mana pun.
   Key tersebut hanya boleh disimpan sebagai **secret di Cloudflare Pages** (lihat Langkah 3.4).
   Jika pernah bocor, **rotate** di Supabase Dashboard → API → Regenerate.

---

## LANGKAH 2 — Push ke GitHub

### 2.1 Inisialisasi Git
```bash
cd "/Users/farisalarkan/Documents/ALL PROJECT/QURAN INSIGHT ACADEMY/WEBSITE QIA"
git init
git add .
git commit -m "feat: Initial commit — Portal QIA production ready"
```

### 2.2 Buat Repository di GitHub
1. Buka **github.com** → **"+"** → **"New repository"**
2. Name: `portal-qia` | Visibility: **Private**
3. **JANGAN** centang "Initialize with README"
4. Klik **"Create repository"**

> 🔒 Repositori ini **wajib Private**. Folder `node_modules/` dan `dist/` sudah
> di-ignore dan tidak boleh di-commit. Jangan pernah menaruh `.env` atau
> `service_role` key di repository.

### 2.3 Push ke GitHub
```bash
git remote add origin https://github.com/USERNAME/portal-qia.git
git branch -M main
git push -u origin main
```

---

## LANGKAH 3 — Deploy ke Cloudflare Pages

### 3.1 Hubungkan GitHub ke Cloudflare
1. **dash.cloudflare.com → Workers & Pages → Create application → Pages**
2. Klik **"Connect to Git"** → pilih GitHub → Authorize
3. Pilih repository `portal-qia` → **"Begin setup"**

### 3.2 Konfigurasi Build
| Pengaturan | Nilai |
|---|---|
| **Production branch** | `main` |
| **Framework preset** | `None` |
| **Build command** | `npm run build` |
| **Build output directory** | `dist` |
| **Node.js version** | `18` |

### 3.3 Environment Variables (Build)
| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | URL dari langkah 1.5 |
| `VITE_SUPABASE_ANON_KEY` | Anon key dari langkah 1.5 |

### 3.4 Secrets untuk Cloudflare Pages Functions (WAJIB)
Fitur admin "buat mentor" dan "reset password mentor" memakai endpoint server
(`/api/admin/*`) yang memverifikasi JWT admin. Tambahkan di
**Settings → Environment variables → Production** (sebagai **Secret/Encrypted**):

| Variable | Value |
|---|---|
| `SUPABASE_URL` | URL project Supabase (sama dengan `VITE_SUPABASE_URL`) |
| `SUPABASE_SERVICE_ROLE_KEY` | `service_role` key dari Supabase (JANGAN pernah ke frontend) |

> Tanpa dua secret ini, endpoint admin akan menolak permintaan (HTTP 500) dan
> pembuatan/reset akun mentor tidak akan berfungsi.
>
> ⚠️ **Wajib rotate** `service_role` key lama karena pernah bocor di repository publik
> dan di folder `dist/` lama.

### 3.5 Deploy
Klik **"Save and Deploy"** — tunggu ~2-3 menit.
URL akan menjadi: **`https://portal-qia.pages.dev`**

---

## LANGKAH 4 — Verifikasi

1. Buka URL Cloudflare Pages
2. Login dengan `portalqia@gmail.com` dan password yang Anda buat sendiri di Langkah 1.3
3. Tambah mentor & peserta didik via dashboard admin

---

## LANGKAH 5 — Update Kode (Future)

```bash
git add .
git commit -m "update: deskripsi perubahan"
git push
```
Cloudflare otomatis redeploy setiap push ke `main`.

---

## 🔧 Troubleshooting

- **Build Error**: Cek Node.js version = `18`, cek env variables
- **Login Gagal**: Pastikan URL & Anon Key Supabase benar, schema sudah dijalankan
- **Data Tidak Tersimpan**: Cek Supabase → Logs → API untuk error

---

## 📋 Kredensial Admin

| Item | Nilai |
|---|---|
| **Email** | `portalqia@gmail.com` |
| **Password** | _(password kuat yang Anda buat sendiri — jangan disimpan di repo)_ |

> ⚠️ **Simpan kredensial di password manager, bukan di repository/dokumen publik.**
> Password default lama sudah bocor dan tidak boleh dipakai lagi.
