# Hasil Audit & Perbaikan — Proyek DSC

Tanggal audit: 21 November 2026
Ruang lingkup: seluruh isi `src/`, konfigurasi proyek, dan skema database.
Verifikasi yang dijalankan: `npx tsc --noEmit` (0 error) dan `npx eslint .` (0 error, 0 warning) atas 53 file.

> Catatan: `next build` dan `next dev` **tidak** saya jalankan — sesuai kesepakatan, proses menjalankan & debug ada di kamu. Yang saya lakukan hanya pemeriksaan statis.

---

## Ringkasan

Kode yang tersisa di Git ternyata baru sebagian dari backend. Empat file kosong (0 byte), satu file rusak total, dan seluruh antarmuka frontend masih template bawaan `create-next-app`. Yang diperbaiki di sesi ini:

- **1 file rusak** yang membuat build gagal total
- **4 file kosong** diisi (absen & papan peringkat)
- **15 bug** pada backend yang sudah ada
- **Seluruh frontend** dibangun ulang, responsif dari HP sampai desktop
- **Skema database** diperbaiki: index, constraint, RLS, storage bucket

---

## A. BUG BLOKER — proyek tidak bisa di-build

### A1. File `src/app/api/news/route.ts` rusak (syntax error)
Dua isi file berbeda tersambung di tengah baris — baris 21 memotong panggilan `NextResponse.json(...)` lalu baris 22 mulai lagi dengan `import { NextRequest } from "next/server"`. Ada `import` di tengah badan fungsi dan satu `try` tanpa `catch`. Ini membuat **seluruh build gagal**, bukan cuma endpoint berita.

**Perbaikan:** file ditulis ulang; `GET` dan `POST` kembali satu berkas yang sah, memakai pembaca body `parseRequest` yang mendukung JSON **dan** form-data (sebelumnya endpoint berita hanya menerima JSON, padahal endpoint anggota/events memakai form-data).

### A2. Empat file kosong (0 byte)
- `src/server/attendance.ts`
- `src/app/api/attendance/route.ts`
- `src/server/leaderboard.ts`
- `src/app/api/leaderboard/route.ts`

Padahal `middleware.ts` sudah mengatur akses `/api/attendance`, dan `README.md` menjanjikan endpoint leaderboard. Artinya fitur absen dan papan peringkat hilang seluruhnya.

**Perbaikan:** keempatnya diisi.
- `POST /api/attendance` (publik) — kegiatan wajib ada dan `is_active` masih `true`; satu email hanya boleh absen sekali per kegiatan.
- `GET /api/attendance?event_id=…` (admin) — rekap per kegiatan atau seluruhnya.
- `GET /api/leaderboard?limit=…` (publik) — diambil dari kolom `points` di tabel `members`.

### A3. `src/lib/supabase.ts` tidak punya penjagaan env
`createClient(supabaseUrl!, supabaseAnonKey!)` dijalankan di module scope. Tanpa `.env`, import-nya melempar `supabaseUrl is required` tanpa petunjuk apa pun, dan `supabaseAdmin` dibuat memakai service key yang bisa `undefined` — artinya client "admin" yang sebenarnya bukan admin, gagal secara senyap.

**Perbaikan:** client dibuat *lazily* lewat `getSupabase()` / `getSupabaseAdmin()`, dengan `src/lib/env.ts` yang memvalidasi setiap variabel dan melempar pesan bahasa Indonesia yang menyuruh copy `.env.example`.

### A4. `params` sinkron di `src/app/api/news/[slug]/route.ts`
Kode ini menulis `params.slug` langsung. Di Next.js 16 **`params` adalah Promise dan wajib di-`await`**; akses sinkron sudah dihapus total. Akibatnya `slug` selalu `undefined` dan halaman detail berita tidak akan pernah menemukan datanya.

**Perbaikan:** semua route handler dan page yang memakai dynamic segment (`[id]`, `[slug]`) sekarang `await params`.

---

## B. BUG KRITIS — jalan tapi hasilnya salah

### B1. Kontrak data antar-lapisan tidak cocok (berita)
`src/server/news.ts` melempar/mengembalikan nilai mentah:

```ts
export async function getAllNews() {
  const { data, error } = await supabase.from("news").select("*");
  if (error) throw new Error(error.message);
  return data;                // ← array
}
```

sementara route-nya mendestrukturisasi seperti objek:

```ts
const { data, error } = await getAllNews();   // data & error SELALU undefined
if (error) return NextResponse.json({ error: error.message }, { status: 500 });
return NextResponse.json(data);               // membalas `undefined`
```

Akibatnya `GET /api/news` membalas body kosong, dan `POST /api/news` melaporkan sukses (`201`) walau insert-nya gagal — karena `error` selalu `undefined`.
Masalah yang sama terjadi pada `PUT`/`DELETE` berita dan pada `POST`/`PUT` anggota.

**Perbaikan:** semua fungsi DAL sekarang mengembalikan bentuk yang sama, `DalResult<T>` (`src/server/types.ts`), dengan helper `dalOk`/`dalFail` dan pemetaan khusus untuk kode `PGRST116` (data tidak ada).

### B2. Operasi tulis berita memakai anon key
`createNews`, `updateNewsBySlug`, dan `deleteNewsBySlug` memakai client `supabase` (anon). Begitu Row Level Security dinyalakan — satu-satunya cara aman memakai Supabase dari browser — **semua penulisan berita langsung gagal**, dan bisa dipastikan gagal karena anon key beredar publik.

**Perbaikan:** baca memakai anon (dibatasi RLS), tulis memakai service role.

### B3. `social_links` (JSONB) diisi string mentah
```ts
const social_links = formData.get("social_links") as string;
await supabaseAdmin.from("members").insert({ social_links });
```
Kolomnya `JSONB`. Kalau pengirim mengosongkan field-nya (paling sering terjadi), nilainya `""` dan Postgres menolak dengan *invalid input syntax for type json* → 500 yang tidak menjelaskan apa-apa.

**Perbaikan:** `parseSocialLinks()` di `src/utils/validate.ts` — mem-parse JSON, membuang key kosong, dan melempar `ValidationError` (400) dengan contoh format yang benar kalau isinya tidak bisa dibaca.

### B4. `points` bisa jadi `NaN`
`Number(null)` → `0`, `Number("")` → `0`, tapi `Number("abc")` → `NaN`. `NaN` yang dikirim ke kolom `INTEGER` membuat insert gagal.

**Perbaikan:** `parsePoints()` mengembalikan bilangan bulat ≥ 0, jatuh ke `0` kalau inputnya tidak masuk akal.

### B5. Data tidak ditemukan dianggap error server (500)
`.single()` di Supabase mengembalikan error `PGRST116` saat tidak ada baris. `GetMemberById` dan `DeleteMemberById` memperlakukannya sebagai 500, padahal seharusnya 404. Ini juga yang bikin log penuh "server error" palsu.

**Perbaikan:** `isNotFoundError()` di `src/server/types.ts`, diteruskan ke status HTTP oleh `statusFromError()` di `src/utils/api-error.ts`.

### B6. Foto jadi file yatim / tidak pernah dibersihkan
- `PostMember`: kalau `insert` gagal setelah foto terunggah, filenya tertinggal di storage selamanya.
- `DeleteMemberById`: baris DB dihapus, fotonya tidak — storage terus menumpuk.
- `PutMemberByid` sudah benar menangani foto lama pada satu jalur, tapi tidak pada jalur lain.

**Perbaikan:** aturan konsisten — *DB dulu, file kemudian*. Kalau DB gagal, file baru yang sudah terunggah dihapus; kalau DB berhasil, file lama baru dihapus. Berlaku untuk anggota, berita, dan kegiatan.

### B7. Ekstensi file ditentukan oleh nama file kiriman user
```ts
const extension = file.name.split(".").pop() || "png";
```
`foto.jpeg.exe` tersimpan sebagai `.exe`; file tanpa titik menyimpan seluruh namanya sebagai ekstensi. Validasi MIME-nya benar, tapi ekstensinya tidak pernah dicocokkan.

**Perbaikan:** ekstensi diambil dari MIME type lewat tabel `MIME_TO_EXTENSION`, dan `contentType` + `cacheControl` ikut dikirim saat upload.

### B8. `photo_url` menyimpan nama file, tapi tidak pernah diubah jadi URL
`uploadImage()` mengembalikan nama file (`uuid.png`), nilai itu langsung masuk kolom `photo_url`, lalu dikirim apa adanya ke frontend. Tidak ada satu pun tempat yang membentuk URL publiknya — jadi **foto anggota tidak akan pernah tampil**, bahkan setelah berhasil diunggah.

**Perbaikan:** kolom database tetap berisi nama file (supaya `deleteImage()` selalu menerima path yang benar), dan `imageUrl()` di `src/utils/uploadImage.ts` membentuk URL publik saat data dibaca. `toStoragePath()` melakukan kebalikannya, jadi delete tetap aman walau ada data lama berisi URL penuh.

### B9. Pesan respons placeholder `"donebang"`
`GetMember` membalas `"donebang"`. Sudah diganti pesan yang bisa dipakai frontend.

### B10. Token admin bisa ditembus saat `API_SECRET_KEY` kosong
```ts
if (authHeader !== `Bearer ${secretKey}`) { ... 401 ... }
```
Kalau `secretKey` bernilai `undefined`, pembandingnya menjadi `"Bearer undefined"`. Siapa pun yang mengirim header itu menembus **semua** endpoint admin — termasuk membaca kotak masuk feedback dan menghapus data.

**Perbaikan (dua lapis):**
1. Kalau `API_SECRET_KEY` belum diisi → server membalas `503` dan **tidak meloloskan apa pun**.
2. Perbandingan token memakai fungsi waktu-konstan (`safeEqual`), supaya token tidak bisa ditebak karakter demi karakter lewat selisih waktu eksekusi.

### B11. Rate limit di endpoint yang salah
`src/app/api/events/route.ts` membatasi **10 request/menit/IP** dan menerapkannya pada `GET` juga. Satu halaman yang memuat daftar kegiatan + beberapa gambar bisa menembus batas itu dan menampilkan `429` ke pengunjung biasa. `Map`-nya juga tidak pernah dibersihkan → tumbuh terus (kebocoran memori).

**Perbaikan:** pembatasan dipindah ke `src/proxy.ts`, hanya menyasar endpoint **tulis publik** (absen & feedback) — itu yang benar-benar bisa disalahgunakan. Map-nya sekarang disapu berkala, dan respons `429` menyertakan header `Retry-After`.

---

## C. MASALAH SEDANG

| # | Masalah | Perbaikan |
|---|---|---|
| C1 | Baca publik memakai service role (least privilege bocor) di `getAllEvents`/`getEventById` | Baca publik pindah ke client anon; service role hanya untuk tulis |
| C2 | `PUT /api/news/[slug]` mengoper `body` mentah ke `.update()` — body kosong lolos, slug bisa tertimpa | Field diperiksa satu per satu; body kosong → 400; `UpdateNewsInput` semua opsional |
| C3 | `PUT`/`DELETE` kegiatan tidak ada sama sekali | Ditambahkan `src/app/api/events/[id]/route.ts` (GET/PUT/DELETE) |
| C4 | `DELETE` feedback tidak ada | Ditambahkan `DELETE /api/feedback?id=…` |
| C5 | Feedback: pesan tanpa batas panjang, email tidak divalidasi | `requireText` (maks 5.000) + `isEmail` |
| C6 | Id non-UUID diteruskan ke Postgres → error 22P02 → 500 | `requireUuid()` mengembalikan 400 sebelum menyentuh database |
| C7 | `catch (error: any)` dan `data?: any` melanggar `eslint-config-next/typescript` | Diganti `unknown` + helper `apiError()` |
| C8 | `body { font-family: Arial }` menimpa font Geist yang sudah dimuat | Memakai `var(--font-geist-sans)` dengan fallback sistem |
| C9 | Metadata masih "Create Next App"; tidak ada `viewport` | Metadata DSC + `viewportFit: "cover"` (tanpa ini `env(safe-area-inset-bottom)` selalu `0` di iPhone) |
| C10 | `next.config.ts` tanpa `images.remotePatterns` → `next/image` menolak host Supabase | `remotePatterns` ditambahkan, dibaca dari `NEXT_PUBLIC_SUPABASE_URL` |
| C11 | `.gitignore` pola `.env*` ikut mengabaikan `.env.example` | Ditambah `!.env.example` |
| C12 | File DAL kosong/gagal dimuat → halaman blank tanpa penjelasan | Komponen `DataNotice` menampilkan petunjuk `.env` & `schema.sql` |
| C13 | `README.md` menyebut Next.js 14+ dan `src/middleware.ts` | Ditulis ulang sesuai kondisi sebenarnya |

---

## D. NEXT.JS 16 — PERUBAHAN API YANG SUDAH DIADAPTASI

Proyek ini memakai **Next.js 16.3.6** dan **React 19.2.8**, yang punya breaking change besar dibanding Next.js 14/15 yang umum dipakai:

1. **`middleware.ts` sudah deprecated → `proxy.ts`.**
   File `src/middleware.ts` dipindah jadi `src/proxy.ts` dengan nama fungsi `proxy`. Runtime-nya Node.js dan tidak bisa dikonfigurasi. Yang lama masih jalan, tapi memicu peringatan deprecation.
2. **`params` & `searchParams` hanya bisa diakses sebagai Promise** (dibahas di A4).
3. **`next lint` dihapus** — script `lint` sudah memanggil ESLint langsung (`eslint`), dan itu sudah benar di repo ini.
4. **Turbopack jadi default** untuk `dev` dan `build`; konfigurasi `turbopack` pindah ke level atas.
5. **`images.qualities` default hanya `[75]`** — sudah diset eksplisit.
6. **React Compiler aktif** (`reactCompiler: true`), jadi aturan kemurnian render ditegakkan ESLint. Dua pelanggarannya sudah diperbaiki:
   - `Date.now()` dipanggil di badan komponen → sekarang lewat helper `sekarangMs()`
   - `setState` di dalam `useEffect` (menutup menu saat rute berubah) → sekarang ditutup di handler klik `Link`

---

## E. SKEMA DATABASE (`src/lib/schema.sql`)

Ditulis ulang, idempotent (aman dijalankan berulang). Yang diperbaiki:

**Index** — sebelumnya hanya ada primary key dan unique `news.slug`:
- `members (points desc, name asc)` — jalur utama leaderboard
- `news (created_at desc)` — daftar berita terbaru
- `events (event_date desc)` dan `events (event_date asc) where is_active` — agenda terdekat
- `attendance (event_id)` dan `feedback (created_at desc)`

**Constraint:**
- `members.points >= 0`
- **`unique (event_id, lower(participant_email))` pada `attendance`** — tanpa ini orang bisa menekan tombol daftar dua kali dan muncul sebagai dua baris absen

**Row Level Security** — sebelumnya **tidak ada sama sekali**:
- anon boleh **baca** `members`, `news`, `events`
- anon boleh **insert** `attendance` (hanya untuk kegiatan yang `is_active`) dan `feedback`
- anon **tidak boleh** membaca kotak masuk feedback maupun daftar hadir; service role menembus semuanya

**Lain-lain:**
- kolom `updated_at` + trigger `set_updated_at()` (sebelumnya kolom itu tidak ada sama sekali)
- definisi bucket storage `images` (publik, batas 2 MB, MIME type diizinkan) + policy baca

---

## F. FRONTEND — DIBANGUN ULANG (hilang saat laptop rusak)

Sebelumnya hanya ada `page.tsx` dan `layout.tsx` bawaan `create-next-app` (logo Next.js + "To get started, edit page.tsx"). Semua halaman di bawah ini baru:

| Rute | Isi |
|---|---|
| `/` | Hero, agenda terdekat, berita terbaru, 5 besar peringkat, statistik |
| `/events` | Agenda mendatang (kartu bergambar) + agenda lampau (daftar ringkas) |
| `/events/[id]` | Detail + **form absen** (hanya muncul kalau pendaftaran dibuka) + `generateMetadata` |
| `/news` | Daftar berita |
| `/news/[slug]` | Detail artikel + berita terkait + `generateMetadata` / OpenGraph |
| `/members` | Daftar anggota + pencarian nama/jabatan (di sisi klien) |
| `/leaderboard` | Papan peringkat penuh + statistik total & rata-rata poin |
| `/feedback` | Form kritik & saran (boleh anonim) + penghitung karakter |
| `not-found` | Halaman 404 |
| `error` | Error boundary (detail hanya tampil di mode development) |
| `loading` | Skeleton yang menyerupai tata letak asli, supaya tidak "melompat" |

**Tambahan:** header dengan sheet menu di HP, **tab bar bawah** khusus HP, footer responsif, set ikon SVG sendiri (tanpa pakai paket ikon → tidak ada dependensi baru).

---

## G. PENYESUAIAN HP & TABLET

Pendekatan *mobile-first*: gaya default untuk HP, lalu dilebarkan bertahap.

**Breakpoint yang dipakai**

| Lebar | Sasaran | Yang berubah |
|---|---|---|
| < 640px | HP | 1 kolom, tab bar bawah, menu jadi sheet, teks `text-sm` |
| ≥ 640px (`sm`) | HP besar / tablet potret | 2 kolom, tombol sejajar horizontal, form 2 kolom |
| ≥ 768px (`md`) | Tablet lanskap | Jarak antarelemen lebih lega |
| ≥ 1024px (`lg`) | Desktop | Menu pindah ke header, tab bar bawah hilang, 3–4 kolom |

**Hal-hal khas HP/tablet yang ditangani:**

1. **Area aman (notch & gesture bar).** Tab bar bawah memasang inset bawah lewat gaya inline (`paddingBottom: env(safe-area-inset-bottom)` di `bottom-nav.tsx`), dan `viewportFit: "cover"` dipasang di `layout.tsx`. Tanpa keduanya, inset-nya selalu `0` dan tab bar tertutup gesture bar.
2. **Konten tidak tertutup tab bar.** `main` diberi `pb-[calc(4rem+env(safe-area-inset-bottom))]`, dihilangkan di `lg` saat tab bar tidak ada.
3. **Target sentuh ≥ 44px.** Semua tombol, tab, dan menu minimal `min-h-11`/`min-h-12` — bukan `py-1.5` yang enak di-klik pakai mouse tapi menyiksa di layar sentuh.
4. **Menu menutup sendiri** saat salah satu tautan diklik, plus kunci scroll latar dan dukungan tombol `Escape`.
5. **Tabel jadi daftar di HP.** Agenda lampau dan papan peringkat tidak memakai `<table>` yang butuh scroll horizontal, melainkan baris fleksibel yang menumpuk di layar sempit.
6. **`overflow-x: hidden` + `overflow-wrap: anywhere`** supaya satu judul atau URL panjang tidak menggeser seluruh halaman ke samping.
7. **Keyboard HP:** `inputMode="email"` untuk field email, dan `text-base` pada input (di bawah 16px, iOS akan memperbesar halaman otomatis saat fokus).
8. **Gambar:** `next/image` dengan atribut `sizes` sesuai lebar kolom, jadi HP tidak mengunduh gambar seukuran desktop.
9. **`prefers-reduced-motion`** dihormati — animasi dimatikan bagi yang memintanya.
10. **Kontras & mode gelap.** Warna ditulis sebagai token CSS (`--surface`, `--brand`, …), sehingga mode gelap cuma menukar nilainya dan seluruh halaman ikut berubah, termasuk meta `themeColor` browser.

---

## H. YANG BELUM SAYA LAKUKAN (sengaja)

- **`next build` dan `next dev` tidak dijalankan** — proses menjalankan & debug kamu.
- **`.env` belum dibuat.** Aku tidak punya kredensial Supabase-nya. Copy `.env.example` → `.env`.
- **`src/lib/schema.sql` belum dijalankan.** Jalankan lewat SQL Editor Supabase; sudah idempotent dan aman diulang.
- Belum ada halaman admin. Endpoint tulis (POST/PUT/DELETE) sudah siap dan terlindungi Bearer token, tapi belum ada antarmukanya. Bilang saja kalau mau dibangun.

---

## I. RESTYLE FRONTEND MENURUT DESAIN FIGMA

Desain dari desainer (prototipe Figma, 7 frame, halaman utama 1440×9176) sudah dipindahkan ke kode. Yang berubah:

**Model halaman.** Beranda bukan lagi kumpulan kartu ringkas, melainkan **satu halaman panjang** dengan section ber-anchor — persis seperti desain:

`#beranda` → `#tentang-kami` → `#visi-misi` → `#anggota` → `#galeri` → `#leaderboard` → `#feedback` → banner CTA → footer.

Konsekuensinya `nav-items.ts` menyimpan `id` section (bukan `href`), dengan helper `sectionHref(id, pathname)` yang mengubahnya jadi `#anggota` di beranda atau `/#anggota` dari halaman lain.

**Berkas baru**

| Berkas | Isi |
|---|---|
| `src/lib/site-content.ts` | Semua teks tetap desain: hero, tentang, visi/misi, kontak, sosial, testimoni, footer. Panitia ubah narasi di sini saja, tanpa menyentuh JSX. |
| `src/components/sections/*.tsx` | Delapan section beranda: `hero`, `tentang`, `visi-misi`, `anggota`, `galeri`, `leaderboard`, `feedback`, `cta`. |
| `src/components/sections/decor.tsx` | Potongan bersama: `Eyebrow`, `JudulSection`, `Wadah`, `OmbakAtas`, `OmbakBawah` (tepi bergelombang dari SVG, bukan gambar). |

**Palet & tipografi** — dibaca dari prototipe, jadi token di `globals.css`:

| Token | Nilai | Dipakai untuk |
|---|---|---|
| `--brand` | `#A80C0C` | judul, logo, garis menu aktif |
| `--accent` | `#FF990B` | panel Tentang Kami, banner CTA, catatan testimoni |
| `--flame` | `#F25525` | pasangan gradien batang leaderboard |
| `--peach` | `#FDE3D3` | gradien lembut belakang hero |

Judul memakai **Poppins** (`--font-display`) lewat `next/font`, badan teks tetap Geist.

**Data nyata, bukan contoh.** Section Anggota, Galeri, dan Leaderboard mengambil data dari Supabase di `page.tsx` (server component, `force-dynamic`). Kalau koneksi/kunci belum siap, ketiga section tetap tampil dengan pesan kosong yang informatif dan muncul banner alasan di atasnya — halaman tidak ikut mati.

**Penyesuaian HP/tablet di section baru**

1. Anggota: 2 kolom di HP → 3 di tablet → 4 di desktop; kartu ala polaroid dengan foto `next/image`, otomatis jadi inisial kalau anggota belum punya foto.
2. Galeri: *masonry* kolom CSS (`columns-2/3/4`) dengan rasio berselang-seling, jadi foto potret dan lanskap sama-sama muat tanpa dipotong paksa.
3. Leaderboard: grafik batang tetap muat di HP (tinggi dihitung proporsional, batang terendah diberi lantai 28% supaya tidak hilang), daftar peringkat di bawahnya.
4. Feedback: baris emoji menyisipkan karakter ke pesan (bukan hiasan), plus penghitung karakter. Mockup ponsel hanya tampil di desktop — di HP testimoni ditumpuk di bawah form.
5. Tab bar bawah tetap `lg:hidden` dan memakai `env(safe-area-inset-bottom)`.

**Yang belum diverifikasi:** `next build`/`next dev` tidak dijalankan (bagian kamu), dan teks section "Tentang Kami" serta tata letak detail section Leaderboard disalin dari pembacaan gambar prototipe — kalau ada kalimat yang kurang persis, cukup betulkan di `src/lib/site-content.ts`.

---

## J. JEBAKAN: TAILWIND MEMINDAI KOMENTAR

Build sempat gagal dengan:

```
Parsing CSS source code failed
./src/app/globals.css:1038:37  padding-bottom: calc(4rem + env(...));
Unexpected token Delim('.')
```

Penyebabnya bukan `globals.css` — melainkan **komentar JSDoc di `src/components/bottom-nav.tsx`** yang menuliskan contoh kelas padding bawah dengan nilai `env()` masih berupa titik-titik (`...`). Tailwind v4 memindai semua berkas sumber sebagai teks mentah untuk mencari kandidat kelas, **termasuk isi komentar**. Kandidat rusak itu lalu benar-benar diubah menjadi aturan CSS, dan `env(...)` bukan CSS yang valid.

Aturan yang berlaku sekarang:

1. Jangan menulis contoh kelas Tailwind dengan nilai tidak lengkap di komentar, dokumentasi, atau string mana pun di dalam proyek. Tulis nilai lengkap, atau jangan tulis polanya.
2. Kelas arbitrary padding bawah dengan `calc()` + `env(safe-area-inset-bottom)` yang **ditulis lengkap** aman — sudah kuuji dengan mengompilasi `globals.css` memakai PostCSS + Tailwind v4 langsung: hasil 54.573 byte, nol kandidat rusak, dan tiga aturan safe-area keluar valid.
3. Kalau build gagal dengan error CSS padahal `globals.css` kelihatan bersih, cari dulu teks yang mirip kelas di komentar: `rg -n 'env\(\.\.\.\)|\[[^]]*\.\.\.' src`.

---

## K. PANEL ADMIN

Panel admin dibangun di `/admin`, seluruhnya di dalam satu aplikasi Next.js — tidak ada proyek kedua, tidak ada dashboard terpisah.

**Alur otentikasi (tanpa database user).**

1. Kata sandi tunggal di `ADMIN_PASSWORD`.
2. Cocok → cookie `dsc_admin` berisi `<kedaluwarsa>.<HMAC-SHA256(kedaluwarsa)>`, `httpOnly`, `sameSite=lax`, `secure` di produksi, berlaku 8 jam.
3. Kunci HMAC dari `ADMIN_SESSION_SECRET`; kalau kosong diturunkan dari `ADMIN_PASSWORD` + `API_SECRET_KEY`. Efek samping yang berguna: mengganti kata sandi otomatis membatalkan semua sesi lama.
4. Pemeriksaan pakai perbandingan waktu konstan (`samaAman`), sama seperti Bearer token di proxy.
5. Delapan percobaan masuk per 5 menit per IP ditahan (`createRateLimiter`).

**Dua lapis pagar.**

| Lapis | Berkas | Cakupan |
|---|---|---|
| Proxy | `src/proxy.ts` | Hanya permintaan GET ke `/admin/*`. Server action (POST) sengaja dilewatkan supaya form tidak gagal aneh — action-nya memeriksa sendiri. |
| Aplikasi | `wajibAdmin()` di `src/lib/admin-auth.ts` | Layout `(panel)` **dan** setiap server action. Ini yang menentukan. |

Halaman masuk ditaruh di luar route group `src/app/admin/(panel)/` — kalau ikut dipagari, halaman masuk sendiri akan menuntut sesi dan terjadi putaran redirect tanpa ujung.

**Berkas baru**

| Berkas | Isi |
|---|---|
| `src/lib/admin-session.ts` | Kripto token sesi (Web Crypto, tanpa `next/headers`) — diimpor juga oleh proxy |
| `src/lib/admin-auth.ts` | Pembungkus `cookies()`/`headers()`: `sesiAktif()`, `buatSesi()`, `hapusSesi()`, `wajibAdmin()`, pembatas percobaan masuk |
| `src/lib/rate-limit.ts` | Limiter bersama (dulu nempel di dalam `proxy.ts`) |
| `src/app/admin/actions.ts` | Semua server action: masuk, keluar, simpan/hapus anggota, berita, kegiatan, feedback |
| `src/components/admin/*` | Kontrol form bersama + 3 form entitas + tombol hapus + navigasi |
| `src/utils/format.ts` | Ditambah `zonaWaktuWita()` dan `keInputDatetime()` |

**Keputusan yang perlu dicatat**

1. **Zona waktu dipaksa.** Input `datetime-local` menghasilkan teks tanpa zona; kalau dibiarkan, jadwal kegiatan mengikuti zona server (UTC saat deploy) dan meleset 8 jam. `zonaWaktuWita()` menempelkan `+08:00` sebelum diparse.
2. **Checkbox `is_active` bawaannya mati.** Checkbox yang tidak dicentang tidak terkirim sama sekali, sementara `parseActive()` bawaan menganggap ketiadaan nilai sebagai "aktif" — jadi form mengirim eksplisit `"true"`/`"false"`.
3. **Tautan sosial dipecah per input.** Panitia mengisi empat kolom (Instagram, LinkedIn, GitHub, situs); `denganTautanSosial()` menyatukannya jadi JSON yang dimengerti parser lama, sehingga kolom JSONB tetap satu bentuk.
4. **CSV pakai titik koma + BOM.** Excel ber-locale Indonesia memecah kolom dengan `;`; BOM membuat huruf beraksen tidak rusak.
5. **`robots: { index: false }`** di layout panel dan halaman masuk — panel tidak untuk mesin pencari.
6. **Penulisan langsung ke data access layer.** Action tidak memanggil HTTP API sendiri, jadi tidak ada `API_SECRET_KEY` yang perlu dikirim dari server ke dirinya sendiri.
7. **Batas badan server action 4 MB** di `next.config.ts` (bawaan Next 1 MB), sementara validasi gambar tetap 2 MB.

**Yang belum diverifikasi:** `next build`/`next dev` dijalankan olehmu (bagian kamu). Dari sisi saya: `npx tsc --noEmit` dan `npx eslint .` bersih (0 error, 0 warning) setelah seluruh berkas panel ditambahkan.

---

## L. KABAR TERBARU & SEO

**Masalah yang dilaporkan:** berita yang terbit di panel admin tidak muncul di situs publik.

**Hasil penelusuran** — bukan masalah data, melainkan tidak adanya jalan:

1. Data dan RLS sehat. Diuji dengan kunci anon (kunci yang sama dipakai halaman publik): `GET /rest/v1/news` berbalas HTTP 200 berisi baris yang sama persis dengan yang dilihat service role. Jadi publik memang boleh membaca berita.
2. Beranda tidak punya section berita sama sekali — susunannya Hero, Tentang, Visi & Misi, Anggota, Galeri, Leaderboard, Feedback, CTA.
3. Tidak ada satu pun tautan menuju `/news`. Navbar dan footer hanya berisi anchor section; satu-satunya tautan ke `/news` ada di dalam halaman berita itu sendiri. Halaman itu jadi pulau — isinya benar, tapi tak bisa dijangkau.

**Temuan sampingan soal desain.** Keenam frame prototipe yang belum dipetakan dibaca ulang untuk mencari menu "Berita". Ternyata **frame 1–5 bukan website DSC**: isinya aplikasi monitoring kebocoran gas LPG ("Nota Aplikasi", alarm 422 ppm, tombol "TUTUP KATUP", riwayat kejadian, pengaturan). File Figma itu memuat dua proyek berbeda; yang DSC hanya frame 6 (9404 px) dan 7 (9176 px) — keduanya beranda, versi lama dan versi final. Navbar desain pun hanya enam item, tanpa "Berita": fitur berita tidak pernah ada di desain.

**Pilihan yang diambil (keputusan Rengga): opsi A.** Berita diberi tempat di beranda alih-alih dibiarkan jadi arsip.

| Perubahan | Berkas |
|---|---|
| Section baru `#kabar` — tiga berita terakhir + tombol "Semua berita" | `src/components/sections/kabar.tsx` (baru) |
| Teks section | `KABAR` di `src/lib/site-content.ts` |
| Beranda mengambil `getAllNews(3)` dan merendernya setelah Galeri | `src/app/page.tsx` |
| Item menu "Berita" di navbar & footer; tab bar HP: Beranda, Anggota, Galeri, Berita, Peringkat | `src/components/nav-items.ts`, `site-content.ts` (`FOOTER.kolom`) |
| `robots.txt` + `sitemap.xml` | `src/app/robots.ts`, `src/app/sitemap.ts` (baru), `getSiteUrl()` di `src/lib/env.ts` |

**Keputusan yang perlu dicatat**

1. **Tab bar HP melepas "Feedback".** Lima slot sudah penuh; berita dipilih karena isinya berubah paling sering, sedangkan formulir masukan tetap terjangkau dari menu lengkap di header dan dari footer.
2. **Section kosong tetap dirender** dengan pesan ramah, bukan disembunyikan. Kalau disembunyikan, anchor `#kabar` di menu akan menunjuk ke tempat yang tidak ada — tautan mati lebih buruk daripada section yang jujur kosong.
3. **Sitemap tanpa database.** Alasan lengkapnya di README bagian SEO.
4. **Sitemap & robots tahan env kosong** — `getSiteUrl()` punya cadangan, jadi build tidak bisa gagal gara-gara satu variabel opsional.

**Verifikasi.** `getAllNews(3)` dijalankan langsung terhadap database asli (Node 26 mengeksekusi modul `.ts` proyek lewat hook resolve sementara): tanpa error, 1 baris kembali, tanggal terformat "22 Nov 2026", URL sampul terbentuk, ringkasan 160 karakter siap tampil. Lalu `npx tsc --noEmit` = 0 dan `npx eslint .` = 0.

---

## M. GERAK: SMOOTH SCROLL & ANIMASI MUNCUL

**Lenis** (`lenis@1.3.27`) dipasang sebagai satu komponen klien `src/components/smooth-scroll.tsx` di root layout.

| Keputusan | Alasan |
|---|---|
| `smoothWheel: true`, `syncTouch` dibiarkan mati | Roda tetikus dihaluskan; HP tetap memakai guliran asli sistem. Mengakali guliran jari hampir selalu terasa lambat dan salah |
| Tautan anchor ditangani sendiri, opsi `anchors` Lenis **tidak** dipakai | Versi 1.3.27 tidak memanggil `preventDefault()` di jalur itu, jadi peramban melompat dulu lalu Lenis menganimasikan — terasa patah. Handler sendiri: cegat klik → `lenis.scrollTo(elemen)` (tetap menghormati `scroll-margin-top` dari `.dsc-anchor`) → `history.pushState` supaya tautannya bisa dibagikan |
| Tidak dipasang di `/admin` | Guliran halus terasa menghambat saat mengisi form panjang |
| Berhenti saat sheet menu HP terbuka | Mengikuti `body.style.overflow` lewat MutationObserver — navbar tidak perlu tahu apa pun soal Lenis |
| `data-lenis-prevent` di panel menu HP | Area yang bisa digulir sendiri tidak direbut Lenis |
| Lenis mati kalau `prefers-reduced-motion: reduce` | Sejalan dengan `respectReducedMotion` bawaan; di sini instance-nya bahkan tidak dibuat |

**Animasi muncul** lewat komponen `src/components/muncul.tsx` (IntersectionObserver, sekali jalan). Dipasang di `JudulSection` (jadi semua section otomatis) dan di daftar Anggota/Galeri/Kabar/Leaderboard dengan jeda 140 ms, plus hero yang muncul bertingkat saat halaman dibuka.

Penjaga agar tidak ada isi yang hilang:

1. Keadaan tersembunyi hanya berlaku di dalam `@media (scripting: enabled) and (prefers-reduced-motion: no-preference)`. Tanpa JavaScript → semua terlihat; peramban yang tidak mengenal media query itu → query diabaikan, isi tetap terlihat.
2. `IntersectionObserver` tidak ada → kelas "masuk" langsung dipasang.
3. Animasi hanya sekali per elemen; muncul ulang setiap kali digulir naik-turun terasa mengganggu, bukan halus.

**Jebakan yang kena di sini.** `createElement(as, { ref, ... })` untuk elemen dinamis ditolak aturan `react-hooks/refs` ESLint ("Cannot access refs during render"). Solusinya bukan mematikan aturannya, tapi berhenti memakai elemen dinamis: pembungkusnya selalu `<div>`.

**Verifikasi.** `globals.css` dikompilasi ulang lewat PostCSS + Tailwind v4: 62.692 byte, nol kandidat kelas rusak, aturan `@media (scripting: enabled)`, `.dsc-muncul`, dan `.dsc-muncul-masuk` semuanya keluar. CSS paket Lenis (513 byte) memuat `html.lenis` dan `.lenis-stopped`. Lalu `npx tsc --noEmit` = 0 dan `npx eslint .` = 0.

**Yang belum bisa saya pastikan:** rasa gulirannya. Itu baru terbukti di peramban — kecepatan, `duration`, dan besar pergeseran animasi (`translateY(22px)`, 0,7 detik) sengaja kupilih konservatif; kalau terasa terlalu lambat atau terlalu cepat, angkanya ada di `smooth-scroll.tsx` dan `globals.css`.

---

## N. FREE TOKEN AI

Fitur: anggota DSC memakai token AI gratis lewat endpoint OpenAI-compatible yang tersambung ke **9router** di VPS Ubuntu. Pengurus mengelola siapa yang boleh memakai, berapa limitnya, dan model apa saja.

**Kenapa tabel sendiri, bukan kolom di `members`.** Daftar anggota di beranda adalah daftar pengurus/anggota yang tampil publik dengan foto dan poin. Yang boleh memakai token AI adalah himpunan berbeda yang dikelola terpisah, punya NIM, kunci, limit, dan status aktifnya sendiri. Menyatukannya berarti setiap anggota yang tampil di beranda otomatis punya akses AI, dan setiap penghapusan anggota berisiko menghapus kunci yang sedang dipakai.

**Alur satu request.**

```
anggota (Cline/Cursor/curl)
  │  Authorization: Bearer sk-dsc-xxxx
  ▼
/api/ai/v1/chat/completions        ← proxy di Next.js
  │  1. cari key di ai_keys (service role)
  │  2. tolak kalau is_active = false
  │  3. tolak kalau model di luar allowed_models
  │  4. teruskan apa adanya (tidak ada gerbang pemakaian)
  ▼
${NINEROUTER_BASE_URL}/chat/completions   ← 9router di VPS
  │  Authorization: Bearer ${NINEROUTER_API_KEY}
  ▼
balasan diteruskan apa adanya (termasuk streaming) + label model
  └─ catat usage.total_tokens ke ai_keys & ai_usage
```

**Keputusan yang perlu dicatat**

1. **Master key 9router tidak pernah meninggalkan server.** Browser anggota hanya memegang `sk-dsc-...`; proxy yang menukarnya ke master key. Kalau VPS-nya sampai terbuka ke internet, tetap saja orang luar butuh `sk-dsc-` yang sah.
2. **Tidak ada pembatasan pemakaian sama sekali.** Keputusan terakhir: yang penting cuma "hanya anggota DSC yang boleh memakai" dan "kita bisa lihat berapa banyak pemakaian mereka". Endpoint tidak pernah menolak karena angka. Stok akun AI di 9router (10 juta, 20 juta, 50 juta token, tergantung berapa akun yang siap) adalah penentu sebenarnya, dan itu urusan pengurus, bukan angka di skema.
3. **`ai_stats` cuma penghitung, tanpa `token_limit`.** Awalnya dibuat sebagai kolam berbatas (`ai_pool`), lalu dibatalkan sebelum sempat dipasang ke database. Sekarang satu baris dengan `tokens_used` + `period_start`; tidak ada kolom batas untuk disalahartikan. Periode mingguannya diputar otomatis saat request masuk, supaya angka "minggu ini" tetap segar tanpa cron.
4. **Streaming tidak dihitung, dan itu diterima.** Format SSE tidak mengirim blok `usage`, jadi respons stream tidak menambah catatan apa pun. Dibiarkan begitu karena yang dibutuhkan laporan kasar, bukan penagihan.
5. **Model dibatasi per anggota** (`allowed_models text[]`), bukan daftar global. Ini satu-satunya hal yang masih ditolak endpoint selain kunci nonaktif.
6. **`/api/ai/*` dikecualikan di `proxy.ts`.** Rute itu tidak memakai `API_SECRET_KEY` admin; otorisasinya API key anggota di dalam route handler-nya sendiri.
7. **Halaman `/token-ai` tidak menampilkan data anggota lain.** Yang tampil hanya pemakaian pemilik kunci yang ditempel, ditambah total komunitas.
8. **Kunci disimpan di localStorage** anggota supaya tidak menempel berulang, dibaca lewat `useSyncExternalStore` dengan snapshot server `null` agar tidak terjadi hydration mismatch (pelajaran dari tombol tema).
9. **`ai_stats` sengaja satu baris** (`id integer primary key check (id = 1)`), dijaga constraint supaya tidak pernah ada dua penghitung yang saling bertentangan. Kalau sebuah kunci dihapus, total komunitas tetap utuh karena tidak dihitung dari penjumlahan per kunci.
10. **Galat provider diterjemahkan, bukan diteruskan.** Anggota tidak pernah melihat `402` atau `429` mentah. Setiap status dari 9router dipetakan ke kalimat Indonesia plus kode `upstream_<status>`, dan `detail` mentah dipotong 240 karakter untuk pengurus. Status 401/403/5xx sengaja diubah jadi 502 karena itu gangguan di sisi kami, bukan salah kunci anggota; menyampaikan 401 ke anggota akan membuat mereka mengira kuncinya rusak dan meminta kunci baru tanpa alasan.

**Verifikasi yang sudah dijalankan.** Migrasi versi pertama diprobe langsung ke PostgREST: `ai_keys` dan `ai_usage` HTTP 200 lengkap dengan seluruh kolom. DAL dijalankan terhadap database asli: `getAllAiKeys()` tanpa error, dan `getAiKeyBySecret("sk-dsc-000...")` ditolak dengan "API key tidak ditemukan". `tsc --noEmit` = 0, `eslint .` = 0.

**Migrasi belum terpasang** saat tulisan ini dibuat: `ai_stats` belum ada (bentuk terakhirnya berubah dua kali sebelum sempat dijalankan, dari `ai_pool` berbatas sampai `ai_stats` tanpa batas). Selama tabelnya belum ada, panel admin menampilkan "Catatan pemakaian belum bisa dibaca" dan endpoint chat tetap melayani (pencatatan saja yang gagal). Jalankan blok berikut di SQL Editor Supabase:

```sql
create table if not exists ai_stats (
  id            integer primary key default 1 check (id = 1),
  tokens_used   bigint not null default 0,
  period_start  timestamptz not null default timezone('utc'::text, now()),
  updated_at    timestamptz not null default timezone('utc'::text, now())
);

insert into ai_stats (id) values (1) on conflict (id) do nothing;

alter table ai_stats enable row level security;
```

Tidak ada kolom baru di `ai_keys`, jadi tidak ada `alter table` yang dibutuhkan di sana.

**Yang belum saya jalankan:** `next dev`/`next build` (bagianmu), dan panggilan sungguhan ke 9router (butuh VPS beserta env-nya). Alur quota panel, tombol salin, dan streaming baru terbukti di kode, belum di peramban.
