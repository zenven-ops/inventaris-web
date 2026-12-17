# Laporan Hasil Testing & Optimisasi — Modul 12

- **Nama:** Steven Taufik Fajar
- **NIM:** 103122400068
- **Kelas:** S1SE-08-02
- **Project:** Inventaris Toko (`inventaris-be`)
- **Path Project:** `D:\kuliah\semester5\ppweb\bahanPraktikum\inventaris-web\inventaris-web\inventaris-be`
- **Tanggal:** 17 Desember 2026
- **Stack:** NestJS 12, Prisma 6.19.3, PostgreSQL 19 (`localhost:5432`, database `inventaris`), Vitest v4.1.12, oxlint

## Ringkasan Progres

| Bab | Tahap | Perintah Uji | Hasil | Status |
| :--- | :--- | :--- | :--- | :--- |
| 1 | Baseline | `npm test` | 4 failed (4) | Selesai |
| 2 | Unit Test Service | `npm test` / `npm run test:cov` | `categories.service` (11) & `products.service` (13) passed | Selesai |
| 3 | Unit Test Auth & Controller | `npm test`, `npx tsc --noEmit`, `npm run lint` | 5 passed (5), 37 passed (37); `tsc` bersih; `lint` 0 error, 1 warning | Selesai |
| 4 | E2E Test (awal) | `npm run test:e2e` | 2 passed (2), 26 passed (26) | Selesai |
| 5 | Coverage | `npm run test:cov` | Total `54.48%` Stmts; 3 service inti `100%` Stmts | Selesai |
| 6 | Optimisasi Query & Pagination | `npm run test:e2e` | 2 passed (2), 32 passed (32) | Selesai |
| 7 | Index via Migrasi Prisma | `npx prisma migrate dev --name add_product_indexes`, `pg_indexes`, `npm run test:e2e` | 4 index di `products`; E2E 32 passed (32) | Selesai |
| 8A | `EXPLAIN ANALYZE` | Query di pgAdmin (schema `bench`, 200.000 baris) | Dokumentasi screenshot sebelum & sesudah index | Selesai |
| 8B | Query Logging Prisma | `PRISMA_LOG_QUERY=true` | Opsional (dilewati) | Opsional |
| 8C | N+1 Query | Konsep bacaan | `CategoriesService.findAll` sudah memakai `_count` | Selesai |

---

## Bab 1 — Persiapan & Baseline

- **Perintah:** `npm test`
- **Hasil:** 4 file gagal (4 test gagal) — `Nest can't resolve dependencies of the CategoriesService / ProductsService (?)` karena `PrismaService` belum disediakan di `RootTestModule`.
- **Catatan:** Sesuai kondisi baseline sebelum penambahan mock `PrismaService`.

**Output Terminal:**
```text
 ❯ src/categories/categories.service.spec.ts (1 test | 1 failed) 20ms
 ❯ src/products/products.controller.spec.ts (1 test | 1 failed) 21ms
 ❯ src/categories/categories.controller.spec.ts (1 test | 1 failed) 22ms
 ❯ src/products/products.service.spec.ts (1 test | 1 failed) 10ms

 Test Files  4 failed (4)
      Tests  4 failed (4)
   Start at  20:21:02
   Duration  4.41s (transform 666ms, setup 0ms, import 9.86s, tests 72ms, environment 1ms)
```

**Screenshot:**
![SS Bab 1 - Baseline](ss/bab1-baseline.png)

---

## Bab 2 — Unit Test Service dengan Mock

- **File diubah:** `src/categories/categories.service.spec.ts`, `src/products/products.service.spec.ts`
- **Hasil:** Kedua file service lulus seluruh pengujian (`categories.service.spec.ts` 11 tests, `products.service.spec.ts` 13 tests; total 24 tests) memakai mock `PrismaService` dan `Prisma.PrismaClientKnownRequestError` asli untuk pemetaan `P2002`, `P2003`, dan `P2025`.
- **Catatan:** Terverifikasi hijau pada eksekusi `npm run test:cov` (`20:46:27` & `20:50:37`) serta `npm test` (`21:11:10`).

**Screenshot:**
![SS Bab 2 - Unit Test Service](ss/bab2-unit-service.png)

---

## Bab 3 — Unit Test AuthService & Controller

- **File ditambah/diubah:** `src/auth/auth.service.spec.ts`, `src/categories/categories.controller.spec.ts`, `src/products/products.controller.spec.ts`
- **Perintah:** `npm test`, `npx tsc --noEmit`, `npm run lint`
- **Hasil:** 5 file lulus (37 test lulus), `npx tsc --noEmit` bersih tanpa output, dan `npm run lint` menghasilkan `0 errors, 1 warning`.
- **Catatan:** Error lint lama `no-floating-promises` di `src/main.ts` tidak muncul; hanya ada 1 warning `eslint(no-unused-expressions)` pada baris 14 (`UseGuards`) di `src/products/products.controller.ts`.

**Output Terminal:**
```text
 ✓ src/categories/categories.service.spec.ts (11 tests) 546ms
 ✓ src/products/products.service.spec.ts (13 tests) 582ms
 ✓ src/auth/auth.service.spec.ts (5 tests) 1146ms
 ✓ src/categories/categories.controller.spec.ts (4 tests) 295ms
 ✓ src/products/products.controller.spec.ts (4 tests) 274ms

 Test Files  5 passed (5)
      Tests  37 passed (37)
   Start at  21:11:10
   Duration  4.93s (transform 297ms, setup 0ms, import 7.75s, tests 2.84s, environment 1ms)

npx tsc --noEmit -> (tanpa output)
npm run lint -> Found 1 warning and 0 errors. (Finished in 700ms on 34 files with 111 rules using 4 threads.)
```

**Screenshot:**
![SS Bab 3 - Unit Test Auth & Controller](ss/bab3-auth-controller.png)

---

## Bab 4 — E2E Test dengan Supertest

- **File ditambah/diubah:** `vitest.config.e2e.ts`, `test/app.e2e-spec.ts`, `test/inventaris.e2e-spec.ts`
- **Perintah:** `npm run test:e2e`
- **Hasil:** 2 file lulus (26 test lulus) langsung terhadap database PostgreSQL lokal `inventaris`. Baris log `ERROR [HttpExceptionFilter]` di terminal bersifat normal karena skenario uji sengaja memicu respons `400`, `401`, `404`, dan `409`.

**Output Terminal:**
```text
 ✓ test/app.e2e-spec.ts (1 test) 903ms
 ✓ test/inventaris.e2e-spec.ts (25 tests) 1410ms

 Test Files  2 passed (2)
      Tests  26 passed (26)
   Start at  20:41:21
   Duration  4.60s (transform 453ms, setup 80ms, import 5.75s, tests 2.31s, environment 0ms)
```

**Screenshot Terminal:**
![SS Bab 4 - E2E Test](ss/bab4-e2e.png)

**Screenshot Prisma Studio (tanpa sisa data `e2e-...`):**
![SS Bab 4 - Prisma Studio](ss/bab4-prisma-studio.png)

---

## Bab 5 — Coverage

- **File diubah:** `vitest.config.ts`
- **Perintah:** `npm run test:cov`
- **Hasil:** 5 file lulus (37 test lulus). Coverage keseluruhan `54.48%` Stmts, `55.81%` Branch, `53.33%` Funcs, dan `54.48%` Lines.
- **File Utama:**
  - `src/auth/auth.service.ts`: `100%` Stmts, `87.5%` Branch, `100%` Funcs, `100%` Lines
  - `src/categories/categories.service.ts`: `100%` Stmts, `83.33%` Branch, `100%` Funcs, `100%` Lines
  - `src/products/products.service.ts`: `100%` Stmts, `87.5%` Branch, `100%` Funcs, `100%` Lines
  - `src/auth/guards/jwt-auth.guard.ts`: `100%` di semua metrik
  - `src/common/prisma-error.ts`: `100%` di semua metrik
- **Catatan:** `main.ts`, `http-exception.filter.ts`, dan `jwt.strategy.ts` tampil `0%` karena hanya dieksekusi lewat E2E test, bukan unit test. File duplikat `src/auth/strategies/jwt-auth.guard.ts` yang disebut pada catatan modul tidak ditemukan di project ini.

**Output Terminal:**
```text
 Test Files  5 passed (5)
      Tests  37 passed (37)
   Start at  20:50:37
   Duration  5.38s (transform 246ms, setup 0ms, import 8.63s, tests 2.72s, environment 1ms)

All files | 54.48 | 55.81 | 53.33 | 54.48
```

**Screenshot Terminal & `coverage/index.html`:**
![SS Bab 5 - Coverage Terminal](ss/bab5-coverage-terminal.png)
![SS Bab 5 - Coverage HTML](ss/bab5-coverage-html.png)

---

## Bab 6 — Optimisasi Query (Filter DB, Pagination, `select`)

- **File diubah:** `src/products/products.service.ts`, `src/products/dto/query-product.dto.ts`, `src/products/products.service.spec.ts`, `test/inventaris.e2e-spec.ts`
- **Perintah:** `npm run test:e2e`
- **Hasil:** 2 file lulus (32 test lulus) terhadap PostgreSQL asli, termasuk filter `lowStock` berbasis field reference `this.prisma.product.fields.minStock` dan 6 skenario pagination (`skip`/`take`).
- **Temuan & Penyesuaian:**
  - Kode 31 test sempat tertempatkan di `test/app.e2e-spec.ts`, lalu dipindahkan ke `test/inventaris.e2e-spec.ts` agar struktur tetap `1` smoke test + `31` test inventaris.
  - Pengujian `GET /products?take=abc` sempat menerima `429 Too Many Requests` karena `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])` (terdaftar lewat `APP_GUARD`) di `src/app.module.ts`. Diperbaiki khusus di `test/inventaris.e2e-spec.ts` menggunakan `.overrideProvider(getOptionsToken()).useValue([{ ttl: 60_000, limit: 1000 }])` tanpa mengubah konfigurasi keamanan aplikasi utama.

**Output Terminal:**
```text
 ✓ test/app.e2e-spec.ts (1 test) 320ms
 ✓ test/inventaris.e2e-spec.ts (31 tests) 787ms

 Test Files  2 passed (2)
      Tests  32 passed (32)
   Start at  21:38:27
   Duration  3.01s (transform 332ms, setup 61ms, import 3.84s, tests 1.11s, environment 0ms)
```

**Screenshot Test & REST Client:**
![SS Bab 6 - Unit & E2E](ss/bab6-test.png)
![SS Bab 6 - REST Client](ss/bab6-rest-client.png)

---

## Bab 7 — Index Basis Data lewat Migrasi Prisma

- **File diubah/ditambah:** `prisma/schema.prisma`, `prisma/migrations/<timestamp>_add_product_indexes/migration.sql`
- **Kendala & Perbaikan:** Sempat muncul error validasi Prisma `P1012` karena duplikasi baris `updatedAt DateTime @updatedAt` di `model Product` (baris 31–32); diperbaiki dengan menghapus baris duplikat sebelum migrasi dijalankan ulang.
- **Verifikasi Index (`SELECT indexname FROM pg_indexes WHERE tablename = 'products';` di database `inventaris`, selesai dalam `00:00:00.136`, 4 rows):**
  1. `products_pkey`
  2. `products_sku_key`
  3. `products_categoryId_idx`
  4. `products_createdAt_idx`
- **Hasil Regresi E2E:** 2 file lulus (32 test lulus), memastikan penambahan index tidak mengubah perilaku endpoint.

**Output Terminal:**
```text
 ✓ test/app.e2e-spec.ts (1 test) 345ms
 ✓ test/inventaris.e2e-spec.ts (31 tests) 824ms

 Test Files  2 passed (2)
      Tests  32 passed (32)
   Start at  21:48:07
   Duration  2.99s (transform 350ms, setup 63ms, import 3.73s, tests 1.17s, environment 0ms)
```

**Screenshot:**
![SS Bab 7 - Migrasi & Index](ss/bab7-index.png)

---

## Bab 8 — Bukti Dampak (`EXPLAIN ANALYZE` & N+1)

Pengukuran dijalankan pada schema terpisah `bench` di database `inventaris` berisi `200.000` data tiruan `bench.products` agar tabel `public.products` asli dan riwayat migrasi Prisma tidak tersentuh.

| No | Query | Bukti Sebelum Index | Bukti Sesudah Index |
| :--- | :--- | :--- | :--- |
| Q1 | `WHERE "categoryId" = 'cat-3' ORDER BY "createdAt" DESC LIMIT 20 OFFSET 0` | `ss/bab8-before-1-kategori.png` | `ss/bab8-after-1-kategori.png` |
| Q2 | `ORDER BY "createdAt" DESC LIMIT 20 OFFSET 0` | `ss/bab8-before-2-semua.png` | `ss/bab8-after-2-semua.png` |
| Q3 | `WHERE stock <= "minStock" ORDER BY "createdAt" DESC LIMIT 20 OFFSET 0` | `ss/bab8-before-3-lowstock.png` | `ss/bab8-after-3-lowstock.png` |
| Q4 | `SELECT count(*) FROM bench.products WHERE "categoryId" = 'cat-3'` | `ss/bab8-before-4-count.png` | `ss/bab8-after-4-count.png` |

**Screenshot Sebelum Index:**
![Q1 Sebelum](ss/bab8-before-1-kategori.png)
![Q2 Sebelum](ss/bab8-before-2-semua.png)
![Q3 Sebelum](ss/bab8-before-3-lowstock.png)
![Q4 Sebelum](ss/bab8-before-4-count.png)

**Screenshot Sesudah Index:**
![Q1 Sesudah](ss/bab8-after-1-kategori.png)
![Q2 Sesudah](ss/bab8-after-2-semua.png)
![Q3 Sesudah](ss/bab8-after-3-lowstock.png)
![Q4 Sesudah](ss/bab8-after-4-count.png)

- **Bagian B (Query Logging Prisma):** Opsional (dilewati).
- **Bagian C (N+1 Query):** `CategoriesService.findAll` sudah memakai `include: { _count: { select: { products: true } } }` sehingga perhitungan jumlah produk per kategori dilakukan dalam satu panggilan query tanpa loop N+1.