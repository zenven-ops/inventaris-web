# Panduan Fitur Scan Nota (AI) — Inventaris Web

Fitur **Scan Nota (AI)** membantu membaca foto struk/nota belanja secara otomatis menggunakan Google Gemini REST API (`gemini-3.5-flash-lite`), lalu menampilkannya ke tabel preview yang bisa diedit sebelum disimpan ke database melalui endpoint CRUD produk yang sudah ada.

## Arsitektur & Alur Data

1. User memilih foto nota di komponen `inventaris-fe/src/ReceiptScanner.tsx`.
2. Frontend mengirim gambar lewat `FormData` (field `file`) ke `POST /ai/scan-receipt` disertai header `Authorization: Bearer <token>`.
3. Backend (`inventaris-be/src/ai/ai.service.ts`) meneruskan gambar dalam format `base64` ke Gemini REST API, mem-parse respons JSON, lalu memvalidasi ulang ID kategori/produk dari PostgreSQL serta perkalian `qty * unitPrice`.
4. Frontend memuat ulang katalog produk terbaru (`GET /products`) dan menampilkan hasil sebagai tabel draft:
   - **`matchedProductId` terisi** → otomatis masuk mode **Restock Lama** (`PATCH /products/:id`).
   - **`matchedProductId` kosong (`null`)** → otomatis masuk mode **Produk Baru** (`POST /products`).
5. Data **tidak** langsung mengubah database. User memeriksa, mengedit jika perlu, lalu menekan **Simpan Terpilih**.

## Konfigurasi Environment Backend

Buka file `inventaris-be/.env` dan pastikan dua variabel berikut terisi:

```env
GEMINI_API_KEY=isi_api_key_dari_google_ai_studio
GEMINI_MODEL=gemini-3.5-flash-lite
```

Aturan penting:
- Buat API Key di [Google AI Studio](https://aistudio.google.com/api-keys) dan jangan pernah membagikan atau meng-commit file `.env` ke GitHub.
- Tulis `GEMINI_MODEL` **tanpa awalan `models/`**, tanpa spasi di sekitar `=`, dan tanpa tanda kutip.
- Gunakan `gemini-3.5-flash-lite` (model lama seperti `gemini-2.5-flash` mengembalikan `404` untuk pengguna baru).
- Setiap kali mengubah `.env`, hentikan server backend (`Ctrl + C`) lalu jalankan ulang `npm run start:dev` karena `ConfigModule` tidak memantau perubahan `.env`.

### Catatan Teknis Request Gemini

Di `inventaris-be/src/ai/ai.service.ts`, payload request sengaja **tidak** menyertakan `generationConfig` (`responseMimeType: "application/json"`). Pada `gemini-3.5-flash-lite`, kombinasi gambar (`inlineData`) dan `generationConfig` sempat memicu `503 UNAVAILABLE` dari server Google. Sebagai gantinya, backend meminta JSON murni lewat prompt lalu mengekstraknya dengan `parseJson` (aman terhadap blok markdown ```` ```json ... ``` ```` maupun teks pengantar) serta memvalidasi seluruh field sebelum dikembalikan ke frontend.

## Menjalankan Aplikasi

Jalankan backend dan frontend di dua terminal terpisah:

**Terminal 1 — Backend (`inventaris-be`, port `3001`):**
```powershell
npm run start:dev
```

**Terminal 2 — Frontend (`inventaris-fe`, port `5173`):**
```powershell
npm run dev
```

Buka `http://localhost:5173`, lalu login ke aplikasi.

## Cara Menggunakan di Halaman Web

1. Pada card **Scan Nota (AI)**, klik **Choose File** dan pilih foto nota.
   - Format yang didukung: **JPG, PNG, WebP**.
   - Ukuran maksimal: **5 MB**.
2. Thumbnail gambar nota akan langsung muncul. Klik **Scan Nota**.
3. Setelah selesai, info **Toko** dan **Tanggal** serta daftar item hasil pembacaan akan tampil di tabel preview.
4. Periksa setiap baris sebelum menyimpan:
   - **Produk Baru**: pastikan **Nama**, **SKU wajib** (unik, tidak boleh kosong atau duplikat), **Kategori**, **Min. stok**, **Qty**, dan **Harga Satuan** sudah sesuai.
   - **Restock Lama**: pastikan **produk tujuan** benar, cek preview kenaikan stok (`Stok: lama → baru`), dan centang **Perbarui harga** hanya jika memang ingin menimpa harga lama dengan harga di nota.
   - Jika muncul badge **Cek hitung nota**, periksa ulang angka `Qty` dan `Harga Satuan` terhadap struk asli.
   - Gunakan checkbox di kiri untuk memilih/membatalkan baris tertentu, tombol **Hapus** untuk membuang baris yang salah, atau ganti dropdown **Produk Baru / Restock Lama** jika tebakan AI kurang tepat.
5. Klik **Simpan Terpilih (N)**.
   - Jika semua berhasil, muncul notifikasi hijau, baris terhapus dari preview, dan **Daftar Produk** serta hitungan **Kategori** otomatis ter-update.
   - Jika sebagian gagal (misalnya SKU bentrok), hanya baris yang berhasil yang dihapus dari preview agar tidak tersimpan ganda saat mencoba ulang.
6. Klik **Reset** jika ingin membersihkan gambar dan memulai scan nota baru.

## Spesifikasi Endpoint `POST /ai/scan-receipt`

- **Auth**: Wajib JWT (`Authorization: Bearer <token>`).
- **Content-Type**: `multipart/form-data` dengan nama field **`file`**. *(Pada `fetch`, jangan menulis header `Content-Type` manual agar browser mengisi `boundary` otomatis — sudah ditangani di `inventaris-fe/src/api.ts` lewat pengecekan `instanceof FormData`.)*
- **Rate limit**: 10 request per 60 detik (terlihat dari header `X-RateLimit-Limit: 10` dan `X-RateLimit-Reset: 60`).

Contoh uji cepat lewat `curl.exe` (setelah login mengambil `$token`):

```powershell
curl.exe -i -X POST "http://localhost:3001/ai/scan-receipt" -H "Authorization: Bearer $token" -F "file=@D:\nota.png"
```

Contoh respons `200 OK`:

```json
{
  "storeName": "TOKO MAJU JAYA",
  "receiptDate": "21/12/2026",
  "items": [
    {
      "rawName": "INDM GRG 85G",
      "name": "Indomie Goreng 85g",
      "qty": 4,
      "unitPrice": 3500,
      "lineTotal": 14000,
      "suggestedCategoryId": "5f31c935-5185-4b56-b279-a9caad434f91",
      "matchedProductId": null,
      "priceCheckMismatch": false
    },
    {
      "rawName": "TEH BOTOL",
      "name": "Teh Botol",
      "qty": 2,
      "unitPrice": 5000,
      "lineTotal": 10000,
      "suggestedCategoryId": "8104bc2b-a26d-4e15-be1e-2880491a237c",
      "matchedProductId": "0a6804ec-ee30-420b-bca8-606aa1e35b72",
      "priceCheckMismatch": false
    }
  ]
}
```

## Troubleshooting Error Umum

| Error | Penyebab Umum | Solusi |
| :--- | :--- | :--- |
| **`401 Unauthorized`** | Token JWT kosong atau kedaluwarsa | Login ulang lewat halaman web atau endpoint `POST /auth/login`. |
| **`429 Too Many Requests`** | Melebihi rate limit lokal atau kuota Gemini | Tunggu beberapa saat lalu coba scan ulang. |
| **`503 Service Unavailable`** | `GEMINI_API_KEY` tidak valid/kurang izin | Periksa kembali `GEMINI_API_KEY` di `inventaris-be/.env` dan restart server. |
| **`502 Bad Gateway`** | Error dari server Google (misalnya `404` model salah atau `503` high demand) atau JSON hasil AI gagal di-parse | Lihat baris merah `ERROR [AiService] Gemini API gagal (...)` di terminal backend untuk mengetahui status HTTP & pesan asli dari Google. |
| **Format file ditolak** | File bukan JPG/PNG/WebP atau > 5 MB | Gunakan gambar JPG/PNG/WebP berukuran maksimal 5 MB. |

## Perintah Pengujian

**Backend (`inventaris-be`):**
```powershell
npx tsc --noEmit
npm run lint
npm test
```

**Frontend (`inventaris-fe`):**
```powershell
npx tsc --noEmit
npm run lint
npm run build
```

## Keamanan Repository

- Pastikan `inventaris-be/.env` tercatat di `.gitignore` dan **tidak** pernah masuk `git commit`.
- Untuk dokumentasi konfigurasi di repo, gunakan file `.env.example` tanpa isi `GEMINI_API_KEY` asli.