/**
 * Satu sumber kebenaran untuk environment variable.
 *
 * Semua akses env lewat sini supaya pesan error-nya jelas (bahasa Indonesia)
 * dan tidak muncul sebagai error "supabaseUrl is required" yang bikin bingung
 * saat `.env` belum dibuat.
 */

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(
      `Environment variable "${name}" belum diisi. ` +
        `Copy file .env.example menjadi .env lalu isi nilainya dari dashboard Supabase.`,
    );
  }
  return value;
}

export function getSupabaseUrl(): string {
  return required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function getSupabaseAnonKey(): string {
  return required(
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/** Hanya boleh dipanggil dari kode server (route handler / server component). */
export function getSupabaseServiceKey(): string {
  return required("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** Kunci Bearer untuk operasi tulis API (POST/PUT/PATCH/DELETE). */
export function getApiSecretKey(): string {
  return required("API_SECRET_KEY", process.env.API_SECRET_KEY);
}

export function hasApiSecretKey(): boolean {
  return Boolean(process.env.API_SECRET_KEY?.trim());
}

/**
 * Kata sandi panel admin.
 *
 * Dipakai `src/lib/admin-session.ts` untuk memeriksa percobaan masuk. Fungsi
 * ini hanya menagih nilai yang ada; kalau kosong, halaman masuk akan selalu
 * menolak (lihat `periksaKataSandi`) alih-alih membuka akses tanpa kunci.
 */
export function getAdminPassword(): string {
  return required("ADMIN_PASSWORD", process.env.ADMIN_PASSWORD);
}

export function hasAdminPassword(): boolean {
  return Boolean(process.env.ADMIN_PASSWORD?.trim());
}

/** URL base 9router di VPS (OpenAI-compatible), mis. http://123.45.67.89:20128/v1 */
export function getNineRouterUrl(): string {
  return required("NINEROUTER_BASE_URL", process.env.NINEROUTER_BASE_URL).replace(/\/+$/, "");
}

/** Master API key 9router di VPS (hanya untuk server Next.js). */
export function getNineRouterKey(): string {
  return required("NINEROUTER_API_KEY", process.env.NINEROUTER_API_KEY);
}

/**
 * Alamat publik situs — dipakai `robots.ts` dan `sitemap.ts`.
 *
 * Tidak wajib diisi: kalau kosong, dipakai alamat produksi yang sudah terdaftar
 * di footer. Dibuat punya nilai cadangan supaya sitemap/robots tidak pernah
 * gagal hanya karena satu environment variable belum dipasang.
 */
export function getSiteUrl(): string {
  const nilai = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  return (nilai || "https://dscmulia.id").replace(/\/+$/, "");
}

/**
 * Tautan tulis email langsung ke Gmail Web.
 *
 * `mailto:` membuka aplikasi email bawaan OS (di Windows sering Outlook).
 * Dengan URL ini, klik email langsung membuka jendela compose Gmail di tab baru.
 */
export function gmailComposeHref(email: string, subject?: string, body?: string): string {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: email.trim(),
  });
  if (subject?.trim()) params.set("su", subject.trim());
  if (body?.trim()) params.set("body", body.trim());
  return `https://mail.google.com/mail/?${params.toString()}`;
}
