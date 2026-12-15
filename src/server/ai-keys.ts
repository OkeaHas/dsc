import { supabaseAdmin } from "@/lib/supabase-admin";
import type { AiKey, AiStats } from "@/lib/types";
import { dalFail, dalOk, isNotFoundError, type DalResult } from "./types";

const AI_KEY_COLUMNS =
  "id, member_name, member_nim, member_email, api_key, daily_limit, tokens_used, last_reset_at, allowed_models, is_active, created_at, updated_at";

/** Satu minggu: jendela putaran penghitung pemakaian (hanya untuk tampilan). */
export const MASA_AKTIF_MS = 7 * 24 * 60 * 60 * 1000;

function generateApiKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `sk-dsc-${hex}`;
}

export async function getAllAiKeys(): Promise<DalResult<AiKey[]>> {
  try {
    const { data, error } = await supabaseAdmin
      .from("ai_keys")
      .select(AI_KEY_COLUMNS)
      .order("created_at", { ascending: false });

    if (error) return dalFail(error, "Gagal mengambil daftar kunci AI");
    return dalOk((data ?? []) as AiKey[]);
  } catch (err) {
    return dalFail(err, "Gagal mengambil daftar kunci AI");
  }
}

export async function getAiKeyBySecret(apiKey: string): Promise<DalResult<AiKey>> {
  try {
    const { data, error } = await supabaseAdmin
      .from("ai_keys")
      .select(AI_KEY_COLUMNS)
      .eq("api_key", apiKey.trim())
      .single();

    if (isNotFoundError(error)) {
      return dalFail(new Error("API key tidak ditemukan."), "API key tidak valid.");
    }
    if (error) return dalFail(error, "Gagal memverifikasi API key");
    return dalOk(data as AiKey);
  } catch (err) {
    return dalFail(err, "Gagal memverifikasi API key");
  }
}

export async function createAiKey(input: {
  member_name: string;
  member_nim: string;
  member_email?: string | null;
  allowed_models: string[];
}): Promise<DalResult<AiKey>> {
  try {
    const api_key = generateApiKey();
    const { data, error } = await supabaseAdmin
      .from("ai_keys")
      .insert({
        member_name: input.member_name.trim(),
        member_nim: input.member_nim.trim(),
        member_email: input.member_email?.trim() || null,
        api_key,
        allowed_models: input.allowed_models,
        is_active: true,
      })
      .select(AI_KEY_COLUMNS)
      .single();

    if (error) return dalFail(error, "Gagal membuat API key");
    return dalOk(data as AiKey);
  } catch (err) {
    return dalFail(err, "Gagal membuat API key");
  }
}

export async function updateAiKeyById(
  id: string,
  patch: Partial<Pick<AiKey, "allowed_models" | "is_active" | "tokens_used">>,
): Promise<DalResult<AiKey>> {
  try {
    const { data, error } = await supabaseAdmin
      .from("ai_keys")
      .update(patch)
      .eq("id", id)
      .select(AI_KEY_COLUMNS)
      .single();

    if (isNotFoundError(error)) {
      return dalFail(new Error("Kunci tidak ditemukan."), "Kunci tidak ditemukan.");
    }
    if (error) return dalFail(error, "Gagal memperbarui kunci AI");
    return dalOk(data as AiKey);
  } catch (err) {
    return dalFail(err, "Gagal memperbarui kunci AI");
  }
}

export async function deleteAiKeyById(id: string): Promise<DalResult<AiKey>> {
  try {
    const { data, error } = await supabaseAdmin
      .from("ai_keys")
      .delete()
      .eq("id", id)
      .select(AI_KEY_COLUMNS)
      .single();

    if (isNotFoundError(error)) {
      return dalFail(new Error("Kunci tidak ditemukan."), "Kunci tidak ditemukan.");
    }
    if (error) return dalFail(error, "Gagal menghapus kunci AI");
    return dalOk(data as AiKey);
  } catch (err) {
    return dalFail(err, "Gagal menghapus kunci AI");
  }
}

// ─── Penghitung pemakaian komunitas (ai_stats) ──────────────────────────────
//
// Tidak ada angka batas di sini. Stok akun AI berubah-ubah (10 juta, 20 juta,
// 50 juta token), jadi yang dicatat hanya berapa yang sudah terpakai pada
// periode berjalan. Kalau stoknya benar-benar kering, pengurus yang akan tahu
// dari 9router dan memutuskan sendiri kapan perlu akun tambahan.

interface BarisStats {
  tokens_used: number;
  period_start: string;
}

function bentukStats(baris: BarisStats): AiStats {
  const mulai = new Date(baris.period_start).getTime();
  return {
    tokens_used: Number(baris.tokens_used),
    period_start: baris.period_start,
    period_end: new Date(mulai + MASA_AKTIF_MS).toISOString(),
  };
}

/** Baca penghitung pemakaian; putar otomatis kalau sudah lewat seminggu. */
export async function getAiStatsSegar(): Promise<DalResult<AiStats>> {
  try {
    const { data, error } = await supabaseAdmin
      .from("ai_stats")
      .select("tokens_used, period_start")
      .eq("id", 1)
      .single();

    if (error) return dalFail(error, "Gagal membaca pemakaian komunitas");

    const baris = data as BarisStats;
    const sudahSeminggu = Date.now() - new Date(baris.period_start).getTime() >= MASA_AKTIF_MS;

    if (!sudahSeminggu) return dalOk(bentukStats(baris));

    const period_start = new Date().toISOString();
    const { error: resetError } = await supabaseAdmin
      .from("ai_stats")
      .update({ tokens_used: 0, period_start })
      .eq("id", 1);

    if (resetError) return dalFail(resetError, "Gagal memutar penghitung pemakaian");

    return dalOk(bentukStats({ ...baris, tokens_used: 0, period_start }));
  } catch (err) {
    return dalFail(err, "Gagal membaca pemakaian komunitas");
  }
}

/** Mulai periode baru sekarang, tanpa menunggu jendela seminggu berakhir. */
export async function resetAiStats(): Promise<DalResult<AiStats>> {
  try {
    const { error } = await supabaseAdmin
      .from("ai_stats")
      .update({ tokens_used: 0, period_start: new Date().toISOString() })
      .eq("id", 1);

    if (error) return dalFail(error, "Gagal memutar penghitung pemakaian");
    return getAiStatsSegar();
  } catch (err) {
    return dalFail(err, "Gagal memutar penghitung pemakaian");
  }
}

/** Tambah penghitung pemakaian komunitas. Dipanggil setelah request berhasil. */
export async function tambahPemakaianKomunitas(tambahan: number): Promise<void> {
  if (tambahan <= 0) return;
  try {
    const { data } = await supabaseAdmin
      .from("ai_stats")
      .select("tokens_used")
      .eq("id", 1)
      .single();

    const sekarang = Number((data as { tokens_used?: number } | null)?.tokens_used ?? 0);
    await supabaseAdmin
      .from("ai_stats")
      .update({ tokens_used: sekarang + Math.floor(tambahan) })
      .eq("id", 1);
  } catch {
    // Penghitung bukan hal yang boleh menggagalkan balasan ke anggota.
  }
}
