import { NextResponse, type NextRequest } from "next/server";
import { getNineRouterKey, getNineRouterUrl } from "@/lib/env";
import { getAiKeyBySecret } from "@/server/ai-keys";

/**
 * Proxy web search ke 9router di VPS.
 *
 *   POST /api/ai/v1/search
 *   Authorization: Bearer <api key anggota>
 *   { "provider": "tavily", "query": "...", "max_results": 5 }
 *
 * Gerbangnya sama dengan endpoint chat: verifikasi API key di `ai_keys`,
 * tolak kalau nonaktif, lalu teruskan ke `{NINEROUTER_BASE_URL}/search`
 * memakai master key server. Pemakaian search tidak dicatat ke kuota token.
 */

interface SearchBody {
  query?: string;
  provider?: string;
  model?: string;
  max_results?: number;
  search_type?: string;
  country?: string;
  language?: string;
  time_range?: string;
  offset?: number;
  domain_filter?: string[];
  content_options?: Record<string, unknown>;
  provider_options?: Record<string, unknown>;
}

const DEFAULT_PROVIDER = "tavily";

export async function POST(req: NextRequest) {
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
    return NextResponse.json(
      { error: { message: "API key sedang dinonaktifkan." } },
      { status: 403 },
    );
  }

  let body: SearchBody;
  try {
    body = (await req.json()) as SearchBody;
  } catch {
    return NextResponse.json({ error: { message: "Body JSON tidak valid." } }, { status: 400 });
  }

  const query = typeof body.query === "string" ? body.query.trim().slice(0, 300) : "";
  if (!query) {
    return NextResponse.json({ error: { message: "Field `query` wajib diisi." } }, { status: 400 });
  }

  const provider = (typeof body.provider === "string" ? body.provider.trim() : "") || DEFAULT_PROVIDER;
  const maxResults =
    typeof body.max_results === "number" && Number.isFinite(body.max_results)
      ? Math.min(20, Math.max(1, Math.floor(body.max_results)))
      : 5;

  const hulu: Record<string, unknown> = { provider, query, max_results: maxResults };
  if (typeof body.model === "string" && body.model.trim()) hulu.model = body.model.trim();
  if (typeof body.search_type === "string" && body.search_type.trim()) hulu.search_type = body.search_type.trim();
  if (typeof body.country === "string" && body.country.trim()) hulu.country = body.country.trim();
  if (typeof body.language === "string" && body.language.trim()) hulu.language = body.language.trim();
  if (typeof body.time_range === "string" && body.time_range.trim()) hulu.time_range = body.time_range.trim();
  if (typeof body.offset === "number" && Number.isFinite(body.offset)) hulu.offset = body.offset;
  if (Array.isArray(body.domain_filter)) hulu.domain_filter = body.domain_filter.slice(0, 20);
  if (body.content_options && typeof body.content_options === "object") hulu.content_options = body.content_options;
  if (body.provider_options && typeof body.provider_options === "object") hulu.provider_options = body.provider_options;

  let upstream: Response;
  try {
    upstream = await fetch(`${getNineRouterUrl()}/search`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${getNineRouterKey()}`,
      },
      body: JSON.stringify(hulu),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return NextResponse.json(
      { error: { message: "Server pencarian sedang tidak bisa dihubungi. Coba lagi sebentar." } },
      { status: 502 },
    );
  }

  const teks = await upstream.text().catch(() => "");

  if (!upstream.ok) {
    let detail = teks.trim().slice(0, 240);
    try {
      const j = JSON.parse(teks) as { error?: { message?: string } | string };
      detail = typeof j.error === "string" ? j.error : (j.error?.message ?? detail);
    } catch {
      // bukan JSON: pakai potongan mentah
    }
    const status = upstream.status === 429 || upstream.status === 402 ? upstream.status : upstream.status >= 500 ? 502 : 400;
    return NextResponse.json(
      { error: { message: "Pencarian web gagal.", kode: `upstream_${upstream.status}`, detail } },
      { status },
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(teks);
  } catch {
    return NextResponse.json({ error: { message: "Balasan server pencarian bukan JSON." } }, { status: 502 });
  }
  return NextResponse.json(data);
}
