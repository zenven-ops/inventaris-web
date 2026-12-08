# Panduan Instalasi: Inventaris Toko

Project latihan **Inventaris Toko** (Modul 6, 9, 10): backend NestJS + Prisma + PostgreSQL, frontend React + Vite.

```
inventaris-web/
├── inventaris-be/   backend (port 3001)
└── inventaris-fe/   frontend (port 5173)
```

Panduan ini untuk **Windows + PowerShell + VS Code**. Ikuti urutannya, dan jangan lanjut ke langkah berikutnya sebelum bagian **Cek** terpenuhi.

---

## 0. Yang harus terpasang

| Perangkat | Cek |
|---|---|
| Node.js LTS terbaru (disarankan 22 LTS) dan npm | `node -v` dan `npm -v` |
| PostgreSQL + pgAdmin | pgAdmin bisa dibuka dan terhubung ke server |
| VS Code + ekstensi **REST Client** (Huachao Mao) | ikon REST Client ada di daftar ekstensi |

**Cek:** `node -v` menampilkan nomor versi tanpa error. Jika `node` tidak dikenali, pasang Node.js lalu **tutup dan buka ulang** VS Code.

---

## 1. Ekstrak dan buka project

1. Ekstrak `inventaris-web.zip`.
2. Di VS Code: **File → Open Folder** → pilih folder `inventaris-web`.
3. Buka terminal: **Terminal → New Terminal**.

**Cek:** ketik `dir`. Harus tampil folder `inventaris-be` dan `inventaris-fe`.

---

## 2. Buat database kosong

1. Buka **pgAdmin 4**, masukkan password server.
2. Klik kanan **Databases → Create → Database…**
3. Isi **Database** = `inventaris`, lalu **Save**.

**Cek:** database `inventaris` muncul di daftar Databases (masih kosong, tanpa tabel).

---

## 3. Siapkan backend

```powershell
cd inventaris-be
npm install
```

**Cek:** `npm install` selesai tanpa tulisan `ERR!`. Peringatan (`WARN`, `deprecated`, `vulnerabilities`) boleh diabaikan.
**Jangan** menjalankan `npm audit fix --force`.

### 3a. Buat file `.env`

```powershell
copy .env.example .env
```

Buka `.env`, ganti `PASSWORD_ANDA` dengan password PostgreSQL kamu. Nama database harus sama dengan langkah 2 (`inventaris`).

```
DATABASE_URL="postgresql://postgres:PASSWORD_ANDA@localhost:5432/inventaris?schema=public"
```

Jika password mengandung karakter khusus seperti `@`, `#`, atau `/`, tulis dalam bentuk URL-encoded (`@` menjadi `%40`).

**Cek:** `dir -Force` menampilkan file `.env`. File ini **jangan** dibagikan atau di-commit.

### 3b. Bentuk tabel di database

```powershell
npx prisma migrate dev
```

**Cek:**
- Output memuat `Applying migration ..._init` dan `Generated Prisma Client`.
- Di pgAdmin: klik kanan database `inventaris` → **Refresh**, lalu buka **Schemas → public → Tables**. Harus ada `categories` dan `products`.

### 3c. Jalankan server

```powershell
npm run start:dev
```

**Cek:** terminal menampilkan `Found 0 errors. Watching for file changes.` dan `Nest application successfully started`. Biarkan terminal ini tetap terbuka.

---

## 4. Uji API dengan REST Client

1. Buka file `inventaris-be/test.http`.
2. Jalankan request **#2 (Buat kategori)**: klik tulisan **Send Request** di atasnya. Hasil yang benar: `201 Created`.
3. Salin nilai `"id"` dari respons.
4. Di bagian atas `test.http`, tempel id itu menggantikan `ISI_DENGAN_ID_KATEGORI` pada baris `@categoryId`.
5. Jalankan request #1, lalu #3 sampai #8 berurutan.

**Cek:**

| Request | Hasil |
|---|---|
| #1 Daftar kategori | `200`, berisi kategori yang kamu buat |
| #3 Buat produk | `201` |
| #4 Daftar produk | `200`, produk muncul |
| #7 Update stok | `200`, stok menjadi 50 |
| #8 Hapus produk | `204` |
| G1 sampai G4 (uji gagal) | semuanya `400` |

Boleh juga melihat isi tabel dengan `npx prisma studio` (terbuka di http://localhost:5555).

---

## 5. Jalankan frontend

Buka **terminal baru** (ikon `+` di panel terminal). Backend harus tetap berjalan di terminal lama.

```powershell
cd inventaris-fe
npm install
npm run dev
```

Buka **http://localhost:5173** di browser (harus persis alamat ini).

**Cek:** halaman Inventaris Toko tampil. Kategori dan produk dari langkah 4 muncul. Coba tambah produk lewat form, ubah stok, dan filter "Menipis".

---

## Masalah umum

| Gejala | Penyebab dan solusi |
|---|---|
| `P1000: Authentication failed` | Password di `.env` salah. Perbaiki `DATABASE_URL`. |
| `P1001: Can't reach database server` | PostgreSQL belum berjalan, atau port bukan 5432. Jalankan service PostgreSQL. |
| `P1003: Database ... does not exist` | Nama database di `.env` tidak sama dengan yang dibuat di pgAdmin. |
| `Environment variable not found: DATABASE_URL` | File `.env` belum dibuat, atau salah folder. Pastikan ada di `inventaris-be/`. |
| `EADDRINUSE: address already in use :::3001` | Port 3001 sedang dipakai. Tutup terminal backend lama (`Ctrl+C`) lalu jalankan ulang. |
| Halaman frontend kosong dan Console browser menyebut **CORS** | Frontend dibuka bukan di `http://localhost:5173`. Backend hanya mengizinkan alamat itu. |
| Frontend: "Failed to fetch" | Backend belum berjalan. Cek terminal backend. |
| `EPERM` saat `prisma generate` | Server backend masih berjalan. Hentikan dengan `Ctrl+C`, lalu ulangi perintahnya. |
| `npm run test` atau `npm run test:e2e` gagal | Normal untuk sekarang: file test bawaan Nest belum disesuaikan. Abaikan dulu. |
| Ingin mengosongkan database dan mulai ulang | `npx prisma migrate reset` (**semua data terhapus**). |

---

## Ringkasan perintah

| Tujuan | Folder | Perintah |
|---|---|---|
| Pasang dependensi | `inventaris-be` dan `inventaris-fe` | `npm install` |
| Bentuk tabel | `inventaris-be` | `npx prisma migrate dev` |
| Jalankan backend | `inventaris-be` | `npm run start:dev` |
| Lihat isi database | `inventaris-be` | `npx prisma studio` |
| Jalankan frontend | `inventaris-fe` | `npm run dev` |
