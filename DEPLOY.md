# Deploy ke VPS Ubuntu

Panduan ini ditulis untuk satu VPS yang menjalankan **Next.js (port 3000)** dan **9router (port 20128)** sekaligus, dilayani nginx dengan HTTPS.

---

## 0. Yang harus dibereskan SEBELUM build

Tiga hal ini paling sering bikin build atau login gagal, dan semuanya di luar kode.

| # | Hal | Kenapa |
|---|---|---|
| 1 | `.env` sudah ada di VPS **sebelum** `npm run build` | Nilai `NEXT_PUBLIC_*` ikut dipanggang ke bundel saat build. Kalau diisi setelah build, browser tetap memakai nilai kosong. |
| 2 | Login admin lewat **HTTPS** (atau `localhost`) | Cookie sesi memakai `secure: true` saat `NODE_ENV=production`. Lewat `http://IP-VPS:3000` biasa, browser membuang cookienya dan halaman masuk berputar-putar. Selagi domain belum aktif, uji admin lewat SSH tunnel: `ssh -L 3000:127.0.0.1:3000 user@vps` lalu buka `http://localhost:3000/admin` — browser menganggap `localhost` sebagai konteks aman. |
| 3 | nginx mengirim `X-Forwarded-For` | Rate limit memakai alamat klien dari header itu. Tanpa header, semua pengunjung dihitung sebagai satu alamat dan tertahan di 10 permintaan/menit. |

---

## 1. Siapkan VPS

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git nginx

# Node 22 LTS (Next.js 16 butuh minimal Node 20.9)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v
```

Kalau RAM 2 GB atau lebih, lewati langkah ini. Swap hanya perlu kalau RAM 1 GB, karena `next build` bisa dibunuh kernel (`Killed`) tanpa itu:

```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

---

## 2. Ambil kode dan isi `.env`

```bash
sudo mkdir -p /var/www && sudo chown "$USER":"$USER" /var/www
cd /var/www
git clone <URL-REPO> dsc && cd dsc

cp .env.example .env
nano .env
```

Isi yang **wajib** benar di VPS:

```bash
NEXT_PUBLIC_SUPABASE_URL=...          # sama seperti di lokal
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
API_SECRET_KEY=...                    # openssl rand -hex 24
ADMIN_PASSWORD=...                    # jangan 8 karakter, pakai 16+
NEXT_PUBLIC_SITE_URL=https://dsc.universitasmulia.ac.id

# 9router ada di VPS yang sama -> pakai alamat lokal,
# port 20128 tidak perlu dibuka ke internet sama sekali.
NINEROUTER_BASE_URL=http://127.0.0.1:20128/v1
NINEROUTER_API_KEY=<master key 9router>
```

---

## 3. Migrasi database

Buka SQL Editor Supabase, jalankan blok `ai_stats` (kalau belum):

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

Tanpa tabel ini situs tetap jalan, hanya panel pemakaian yang kosong.

---

## 4. Build dan jalankan

**Build di VPS itu pilihan paling aman, tapi bukan satu-satunya.** Lihat bagian "Build di mana?" di bawah sebelum memilih.

```bash
cd /var/www/dsc
npm ci
npm run build          # butuh internet: font Google diunduh saat build
npm install -g pm2

pm2 start npm --name dsc -- start
pm2 save
pm2 startup systemd -u "$USER" --hp "$HOME"   # jalankan perintah yang dicetak
```

Cek cepat:

```bash
curl -I http://127.0.0.1:3000        # harus 200
pm2 logs dsc --lines 30
```

### Build di mana?

| Tempat build | Boleh? | Catatan |
|---|---|---|
| Di VPS itu sendiri | ✅ paling aman | Satu perintah, tidak ada berkas yang perlu disalin. Dengan RAM 8 GB selesai tanpa swap. |
| Container Linux / GitHub Actions (Ubuntu) | ✅ | Hasil `output: "standalone"` bisa di-`rsync` ke VPS. Perlu ubah `next.config.ts` dulu. |
| Windows (laptop), lalu salin ke VPS | ❌ | `next build` mengunduh biner native untuk sistem tempat ia dibangun (`@next/swc`, `sharp`). Hasil build Windows **tidak bisa jalan di Linux**. Ini bukan soal malas, memang beda arsitektur. |

Kalau nanti mau build di CI, tambahkan ini ke `next.config.ts`:

```ts
output: "standalone",
```

lalu yang disalin ke VPS hanya tiga hal: `.next/standalone`, `.next/static`, dan `public`. Untungnya: VPS tidak perlu `node_modules` penuh maupun `npm ci`. Ruginya: setiap perubahan kode wajib lewat CI lagi, tidak bisa `git pull` biasa.

Untuk sekarang, build di VPS lebih sederhana dan tidak mengunci alur kerja.

### Domain belum final? Tetap bisa jalan

`NEXT_PUBLIC_SITE_URL` dipanggang saat build, jadi kalau domainnya nanti berubah, cukup ubah `.env` lalu `npm run build && pm2 restart dsc` (sekitar dua menit). Situs tetap hidup sepanjang proses itu hanya beberapa detik.

Selagi domain kampus belum di-ACC rektor, kamu bisa:

1. Isi `NEXT_PUBLIC_SITE_URL` dengan domain sementara (IP + port pun jalan untuk uji internal).
2. **Jangan bagikan tautan `/admin` ke siapa pun** sampai domain resmi dan kata sandi final terpasang. `robots.txt` sudah menolak perayap, tapi itu bukan pengaman.
3. Kalau ingin ekstra hati-hati selama masa uji, tambahkan satu lapis Basic Auth di nginx khusus `/admin`:

```nginx
location /admin {
    auth_basic "Area pengurus";
    auth_basic_user_file /etc/nginx/.htpasswd;
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host              $host;
    proxy_set_header X-Real-IP         $remote_addr;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

# buat berkasnya: sudo apt install apache2-utils && sudo htpasswd -c /etc/nginx/.htpasswd pengurus
```

---

## 5. nginx + HTTPS

`/etc/nginx/sites-available/dsc`:

```nginx
server {
    listen 80;
    server_name dsc.universitasmulia.ac.id;

    client_max_body_size 5m;          # unggah gambar admin (batas app 4 MB)

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # wajib untuk respons streaming /api/ai/v1/chat/completions
        proxy_buffering off;
        proxy_read_timeout 300s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/dsc /etc/nginx/sites-enabled/dsc
sudo nginx -t && sudo systemctl reload nginx

sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d dsc.universitasmulia.ac.id
```

`proxy_buffering off` bukan hiasan: tanpa itu balasan streaming AI ditahan nginx sampai selesai, dan pengalaman memakai AI di Cline/Cursor jadi terasa menggantung.

---

## 6. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status
```

Port **3000** dan **20128** tidak perlu dibuka. Keduanya cukup di localhost:

```bash
ss -tlnp | grep -E '3000|20128'    # harus 127.0.0.1, bukan 0.0.0.0
```

Kalau 9router mendengarkan di `0.0.0.0:20128`, ubah bind-nya ke `127.0.0.1` di konfigurasinya. Master key-nya ada di `.env` server; jangan ada alasan port itu terlihat dari internet.

---

## 7. Setelah hidup

1. Buka `https://dsc.universitasmulia.ac.id/admin` → masuk dengan `ADMIN_PASSWORD`.
2. `/admin/token-ai` → buat satu kunci untuk dirimu, salin `sk-dsc-...`.
3. `/token-ai` → tempel kunci, pastikan pemakaian dan daftar model muncul.
4. Uji dari terminal VPS:

```bash
curl -s https://dsc.universitasmulia.ac.id/api/ai/v1/chat/completions \
  -H "Authorization: Bearer sk-dsc-..." \
  -H "Content-Type: application/json" \
  -d '{"model":"gemini-2.5-flash","messages":[{"role":"user","content":"halo"}]}'
```

5. Cek `https://dsc.universitasmulia.ac.id/sitemap.xml` dan `/robots.txt` — alamatnya harus domain kampus, bukan `dscmulia.id`.

---

## 8. Memperbarui versi

```bash
cd /var/www/dsc
git pull
npm ci
npm run build
pm2 restart dsc
```

---

## Yang belum tertangani (sadar, bukan lupa)

- **Rate limit disimpan di memori.** Satu instance aman. Kalau nanti dijalankan dengan PM2 `cluster` atau lebih dari satu VPS, batasnya jadi per-instance, bukan global — perlu Redis/Upstash.
- **Pemakaian token dari streaming tidak tercatat.** Sudah disepakati: angka di panel adalah laporan kasar.
- **Tidak ada backup otomatis database.** Supabase free tier punya backup harian terbatas; untuk data yang serius, jadwalkan `pg_dump` sendiri.
- **`.next/cache` ikut tumbuh.** Kalau disk menipis, `npm run build` ulang dari bersih akan membersihkannya.