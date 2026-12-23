import { NextResponse, type NextRequest } from "next/server";
import { daftarModelTerlihat } from "@/server/ai-models";
import { getAiKeyBySecret, getAiStatsSegar, MASA_AKTIF_MS } from "@/server/ai-keys";

/**
 * GET /api/ai/quota — laporan pemakaian pemilik API key.
 *
 * Tidak ada kuota yang ditegakkan, jadi isinya murni informasi:
 *   - pemakaian pribadi pada periode berjalan
 *   - pemakaian seluruh komunitas pada periode berjalan
 *
 * Yang TIDAK dikembalikan: `api_key` dan data anggota lain.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";

  if (!token) {
    return NextResponse.json(
      { error: { message: "API key wajib dikirim di header Authorization." } },
      { status: 401 },
    );
  }

  const { data, error } = await getAiKeyBySecret(token);
  if (error || !data) {
    return NextResponse.json({ error: { message: "API key tidak dikenal." } }, { status: 401 });
  }

  // Tidak ada batas harian maupun batas bersama. Yang dilaporkan hanya
  // pemakaian pada periode berjalan (mingguan, diputar otomatis).
  const lewatSeminggu = Date.now() - new Date(data.last_reset_at).getTime() >= MASA_AKTIF_MS;
  const terpakai = lewatSeminggu ? 0 : data.tokens_used;
  const mulaiPeriode = lewatSeminggu ? Date.now() : new Date(data.last_reset_at).getTime();
  const stats = await getAiStatsSegar();

  return NextResponse.json({
    data: {
      member_name: data.member_name,
      member_nim: data.member_nim,
      is_active: data.is_active,
      allowed_models: daftarModelTerlihat(data.allowed_models),
      tokens_used: terpakai,
      personal_reset_at: new Date(mulaiPeriode + MASA_AKTIF_MS).toISOString(),
      komunitas: stats.data
        ? {
            tokens_used: stats.data.tokens_used,
            period_start: stats.data.period_start,
            period_end: stats.data.period_end,
          }
        : null,
      komunitas_error: stats.error?.message ?? null,
    },
  });
}
