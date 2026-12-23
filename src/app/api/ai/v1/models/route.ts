import { NextResponse, type NextRequest } from "next/server";
import { daftarModelTerlihat } from "@/server/ai-models";
import { getAiKeyBySecret } from "@/server/ai-keys";

/**
 * GET /api/ai/v1/models — daftar model yang boleh dipakai pemilik API key.
 *
 * Bentuknya mengikuti `/v1/models` OpenAI supaya editor (OpenCode, Cline,
 * Continue) bisa mengambil daftar model sendiri. Nama provider di hulu
 * (`tokenharbor/...`) dibuang; yang keluar hanya nama pendeknya, sama dengan
 * nama yang diterima endpoint chat.
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json(
      { error: { message: "API key wajib dikirim di header Authorization: Bearer ***" } },
      { status: 401 },
    );
  }

  const { data: keyRow, error } = await getAiKeyBySecret(token);
  if (error || !keyRow) {
    return NextResponse.json({ error: { message: "API key tidak valid." } }, { status: 401 });
  }
  if (!keyRow.is_active) {
    return NextResponse.json({ error: { message: "API key sedang dinonaktifkan." } }, { status: 403 });
  }

  const waktu = Math.floor(new Date(keyRow.created_at).getTime() / 1000) || 0;

  return NextResponse.json({
    object: "list",
    data: daftarModelTerlihat(keyRow.allowed_models).map((id) => ({
      id,
      object: "model",
      created: waktu,
      owned_by: "dsc",
    })),
  });
}
