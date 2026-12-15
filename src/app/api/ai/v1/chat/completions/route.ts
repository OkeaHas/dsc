import { NextResponse, type NextRequest } from "next/server";
import { getNineRouterKey, getNineRouterUrl } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  getAiKeyBySecret,
  getAiStatsSegar,
  MASA_AKTIF_MS,
  tambahPemakaianKomunitas,
} from "@/server/ai-keys";

/**
 * Proxy OpenAI-compatible ke 9router di VPS.
 *
 * TIDAK ada pembatasan pemakaian. Gerbangnya hanya identitas dan izin:
 *   1. Verifikasi `Authorization: Bearer sk-dsc-...` ke tabel `ai_keys`.
 *   2. Tolak kalau kunci nonaktif atau model di luar `allowed_models`.
 *   3. Teruskan ke 9router memakai master key server (`NINEROUTER_API_KEY`).
 *   4. Catat pemakaiannya untuk laporan (tabel `ai_usage` + `ai_stats`).
 *
 * Pemakaian TIDAK pernah ditolak karena angka. Stok akun AI di 9router yang
 * menentukan, dan itu urusan pengurus, bukan urusan anggota.
 */
export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json(
      { error: { message: "API key wajib dikirim di header Authorization: Bearer." } },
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

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: { message: "Body JSON tidak valid." } }, { status: 400 });
  }

  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (!model || !keyRow.allowed_models.includes(model)) {
    return NextResponse.json(
      {
        error: {
          message: `Model "${model}" tidak diizinkan. Model tersedia: ${keyRow.allowed_models.join(", ")}`,
        },
      },
      { status: 403 },
    );
  }

  // Pemakaian pribadi dicatat per minggu, hanya untuk laporan.
  let used = keyRow.tokens_used;
  const lastReset = new Date(keyRow.last_reset_at).getTime();
  if (Date.now() - lastReset >= MASA_AKTIF_MS) {
    used = 0;
    await supabaseAdmin
      .from("ai_keys")
      .update({ tokens_used: 0, last_reset_at: new Date().toISOString() })
      .eq("id", keyRow.id);
  }

  // Gerbangnya hanya identitas dan izin model di atas. Tidak ada penolakan
  // karena angka: pemakaian dicatat, bukan dibatasi.

  const upstream = await fetch(`${getNineRouterUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${getNineRouterKey()}`,
    },
    body: JSON.stringify(body),
  }).catch(() => null);

  if (!upstream) {
    return NextResponse.json(
      {
        error: {
          message:
            "Server AI komunitas tidak bisa dihubungi. Kemungkinan VPS-nya sedang mati atau jaringannya bermasalah. Coba lagi beberapa saat, dan beri tahu pengurus kalau tetap begini.",
          kode: "upstream_tidak_terhubung",
        },
      },
      { status: 503 },
    );
  }

  // Semua kegagalan dari 9router diterjemahkan dulu. Anggota tidak perlu tahu
  // istilah provider; pengurus tetap dapat `detail` mentahnya untuk ditelusuri.
  if (!upstream.ok) {
    const teks = await upstream.text().catch(() => "");
    return NextResponse.json(bacaGalatHulu(upstream.status, model, teks), {
      status: terjemahkanStatus(upstream.status),
    });
  }

  if (body.stream === true && upstream.body) {
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "text/event-stream",
        "cache-control": "no-cache",
      },
    });
  }

  const data = (await upstream.json().catch(() => ({}))) as {
    usage?: { total_tokens?: number };
  };
  const totalTokens = data?.usage?.total_tokens ?? 0;

  if (totalTokens > 0) {
    await getAiStatsSegar(); // putar periode mingguan kalau sudah lewat
    await Promise.all([
      supabaseAdmin
        .from("ai_keys")
        .update({ tokens_used: used + totalTokens })
        .eq("id", keyRow.id),
      supabaseAdmin
        .from("ai_usage")
        .insert({ ai_key_id: keyRow.id, model, total_tokens: totalTokens }),
      tambahPemakaianKomunitas(totalTokens),
    ]);
  }

  return NextResponse.json(data, { status: upstream.status });
}

/**
 * Status yang dikembalikan ke anggota.
 *
 * 401/403/5xx dari 9router hampir selalu soal kunci master atau akun di sisi
 * server, bukan salah anggota. Menyampaikan angka itu apa adanya bikin anggota
 * mengira kuncinya rusak, jadi diperhalus jadi 502 (gangguan di pihak kami).
 */
function terjemahkanStatus(status: number): number {
  if (status === 402 || status === 429) return status;
  if (status === 400 || status === 404 || status === 413 || status === 422) return 400;
  return 502;
}

/** Ubah galat provider jadi kalimat yang bisa dibaca anggota. */
function bacaGalatHulu(status: number, model: string, teks: string) {
  let detail = "";
  try {
    const isi = JSON.parse(teks) as {
      error?: { message?: string } | string;
      message?: string;
    };
    detail =
      typeof isi.error === "string" ? isi.error : (isi.error?.message ?? isi.message ?? "");
  } catch {
    detail = teks.trim().slice(0, 200);
  }

  let pesan: string;
  switch (status) {
    case 400:
    case 422:
      pesan =
        "Model menolak isi permintaan. Biasanya karena ada parameter yang tidak dikenal model ini, misalnya temperature atau max_tokens di luar batasnya.";
      break;
    case 401:
      pesan =
        "Kunci server AI di 9router tidak diterima. Ini masalah di sisi pengurus, bukan kuncimu, jadi laporkan saja supaya master key-nya diperiksa.";
      break;
    case 402:
      pesan =
        "Stok token komunitas sedang habis. Pengurus perlu menambah akun AI dulu sebelum layanan ini bisa dipakai lagi.";
      break;
    case 403:
      pesan =
        "Akun komunitas di server AI menolak permintaan ini, kemungkinan akunnya kena batas atau diblokir. Beri tahu pengurus supaya akunnya diganti.";
      break;
    case 404:
      pesan = `Model "${model}" tidak tersedia di server AI saat ini. Coba model lain dari daftar yang diizinkan, dan lapor ke pengurus kalau semuanya gagal.`;
      break;
    case 413:
      pesan =
        "Permintaan terlalu besar. Pendekkan percakapan atau kurangi konteks yang dilampirkan, misalnya file yang di-paste sekaligus.";
      break;
    case 429:
      pesan =
        "Layanan AI sedang sibuk atau stok token sedang menipis. Tunggu sebentar lalu coba lagi; kalau terus begini, pengurus perlu menambah akun.";
      break;
    case 500:
    case 502:
    case 503:
    case 504:
      pesan = "Server AI sedang bermasalah di sisinya. Coba lagi beberapa menit lagi.";
      break;
    default:
      pesan = `Permintaan gagal diproses server AI (kode ${status}). Coba lagi, dan laporkan ke pengurus kalau berulang.`;
  }

  return {
    error: {
      message: pesan,
      kode: `upstream_${status}`,
      // Buat pengurus yang menelusuri; panjangnya dibatasi supaya tidak banjir.
      detail: detail.slice(0, 240) || null,
    },
  };
}
