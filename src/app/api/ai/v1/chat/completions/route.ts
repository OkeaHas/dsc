import { NextResponse, type NextRequest } from "next/server";
import { getNineRouterKey, getNineRouterUrl } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { idHuluUntukModel, samarkanModel } from "@/server/ai-models";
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
 *   1. Verifikasi `Authorization: Bearer ***` ke tabel `ai_keys`.
 *   2. Tolak kalau kunci nonaktif atau model di luar `allowed_models`.
 *   3. Teruskan ke 9router memakai master key server (`NINEROUTER_API_KEY`).
 *   4. Catat pemakaiannya untuk laporan (tabel `ai_usage` + `ai_stats`).
 *
 * Nama model disamarkan: awalan provider (`tokenharbor/`) dibuang di dua arah.
 * Anggota mengirim `deepseek-v4.1-flash:free`, hulu tetap menerima nama lengkapnya.
 *
 * Pemakaian TIDAK pernah ditolak karena angka. Stok akun AI di 9router yang
 * menentukan, dan itu urusan pengurus, bukan urusan anggota.
 */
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
    return NextResponse.json({ error: { message: "API key sedang dinonaktifkan." } }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: { message: "Body JSON tidak valid." } }, { status: 400 });
  }

  const diminta = typeof body.model === "string" ? body.model.trim() : "";
  const idHulu = diminta ? await idHuluUntukModel(diminta, keyRow.allowed_models) : null;
  if (!idHulu) {
    const tersedia = keyRow.allowed_models.map(samarkanModel).join(", ");
    return NextResponse.json(
      {
        error: {
          message: tersedia
            ? `Model "${diminta}" tidak diizinkan. Model tersedia: ${tersedia}`
            : "Belum ada model yang diizinkan untuk kunci ini.",
        },
      },
      { status: 403 },
    );
  }

  const namaTampil = samarkanModel(idHulu);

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

  const mintaStream = body.stream === true;
  const bodyHulu: Record<string, unknown> = { ...body, model: idHulu };
  if (mintaStream) {
    // `include_usage` bikin hulu mengirim blok usage di chunk terakhir, jadi
    // pemakaian streaming bisa dicatat angka aslinya, bukan perkiraan.
    const opsiLama =
      typeof body.stream_options === "object" && body.stream_options !== null
        ? (body.stream_options as Record<string, unknown>)
        : {};
    bodyHulu.stream_options = { ...opsiLama, include_usage: true };
  } else {
    // 9router menganggap permintaan tanpa field `stream` sebagai streaming, lalu
    // membalas body kosong untuk provider yang menjawab JSON. Kirim `false` eksplisit.
    bodyHulu.stream = false;
  }

  let upstream = await panggilHulu(bodyHulu);
  if (!upstream) return galatTidakTerhubung();

  if (!upstream.ok) {
    const teks = await upstream.text().catch(() => "");

    // Sebagian provider menolak `stream_options` sebagai parameter asing.
    // Ulangi sekali tanpa parameter itu; kalau masih gagal, baru dilaporkan.
    if (mintaStream && upstream.status === 400 && /stream_options|include_usage/i.test(teks)) {
      const tanpaOpsi = { ...bodyHulu };
      delete tanpaOpsi.stream_options;
      const ulang = await panggilHulu(tanpaOpsi);
      if (!ulang) return galatTidakTerhubung();
      upstream = ulang;
      if (upstream.ok) {
        return lanjutkan(upstream, {
          idKunci: keyRow.id,
          terpakai: used,
          namaTampil,
          body,
          bodyHulu: tanpaOpsi,
        });
      }
      const teksUlang = await upstream.text().catch(() => teks);
      return NextResponse.json(bacaGalatHulu(upstream.status, namaTampil, teksUlang), {
        status: terjemahkanStatus(upstream.status),
      });
    }

    return NextResponse.json(bacaGalatHulu(upstream.status, namaTampil, teks), {
      status: terjemahkanStatus(upstream.status),
    });
  }

  return lanjutkan(upstream, { idKunci: keyRow.id, terpakai: used, namaTampil, body, bodyHulu });
}

function panggilHulu(bodyHulu: Record<string, unknown>): Promise<Response | null> {
  return fetch(`${getNineRouterUrl()}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${getNineRouterKey()}`,
    },
    body: JSON.stringify(bodyHulu),
  }).catch(() => null);
}

function galatTidakTerhubung(): NextResponse {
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

interface Konteks {
  idKunci: string;
  terpakai: number;
  namaTampil: string;
  body: Record<string, unknown>;
  bodyHulu: Record<string, unknown>;
}

/** Balasan hulu yang sudah 2xx: diteruskan apa adanya, model disamarkan, pemakaian dicatat. */
async function lanjutkan(upstream: Response, ctx: Konteks): Promise<NextResponse> {
  if (ctx.body.stream === true && upstream.body) {
    return balasStream(upstream, ctx);
  }

  // Hulu kadang membalas 200 dengan body kosong untuk permintaan non-stream, sementara
  // mode stream di permintaan yang sama jalan normal. Baca teks dulu supaya kasus itu
  // terdeteksi, lalu ulangi lewat jalur stream dan rangkai potongannya jadi satu balasan.
  const teksMentah = await upstream.text().catch(() => "");
  let data = bacaJsonHulu(teksMentah);
  let totalTokens = data ? ((data.usage as { total_tokens?: number } | undefined)?.total_tokens ?? 0) : 0;

  if (!data) {
    const cadangan = await ambilLewatStream(ctx);
    if (!cadangan) return galatHuluKosong();
    data = cadangan;
    totalTokens = (cadangan.usage as { total_tokens?: number } | undefined)?.total_tokens ?? 0;
  }

  if (typeof data.model === "string") data.model = samarkanModel(data.model);

  await catatPemakaian(ctx.idKunci, ctx.terpakai, ctx.namaTampil, totalTokens);
  return NextResponse.json(data, { status: upstream.status });
}

function bacaJsonHulu(teks: string): Record<string, unknown> | null {
  const bersih = teks.trim();
  if (!bersih) return null;
  try {
    const isi = JSON.parse(bersih) as unknown;
    if (!isi || typeof isi !== "object" || Array.isArray(isi)) return null;
    const objek = isi as Record<string, unknown>;
    return Object.keys(objek).length > 0 ? objek : null;
  } catch {
    return null;
  }
}

/**
 * Jalur cadangan untuk permintaan non-stream: minta hulu mengirim SSE, lalu rangkai
 * potongannya jadi satu objek chat.completion. Dipakai hanya kalau hulu membalas kosong.
 */
async function ambilLewatStream(ctx: Konteks): Promise<Record<string, unknown> | null> {
  const opsiLama =
    typeof ctx.bodyHulu.stream_options === "object" && ctx.bodyHulu.stream_options !== null
      ? (ctx.bodyHulu.stream_options as Record<string, unknown>)
      : {};
  const bodyStream = {
    ...ctx.bodyHulu,
    stream: true,
    stream_options: { ...opsiLama, include_usage: true },
  };

  let res = await panggilHulu(bodyStream);
  if (res && res.status === 400) {
    const teks = await res.text().catch(() => "");
    if (/stream_options|include_usage/i.test(teks)) {
      const tanpaOpsi: Record<string, unknown> = { ...bodyStream };
      delete tanpaOpsi.stream_options;
      res = await panggilHulu(tanpaOpsi);
    } else {
      return null;
    }
  }
  if (!res || !res.ok) return null;

  const teks = await res.text().catch(() => "");
  return agregasiSSE(teks, ctx.namaTampil);
}

/** Rangkai balasan SSE menjadi satu objek chat.completion (bentuk non-stream). */
function agregasiSSE(teksSSE: string, namaTampil: string): Record<string, unknown> | null {
  let id = "";
  let model = namaTampil;
  let created = Math.floor(Date.now() / 1000);
  let role = "assistant";
  let isi = "";
  let selesai: string | null = null;
  let usage: Record<string, unknown> | undefined;
  let adaPotongan = false;
  const perkakas: Array<{ id?: string; type: string; function: { name: string; arguments: string } }> = [];

  for (const baris of teksSSE.split("\n")) {
    const bersih = baris.trim();
    if (!bersih.startsWith("data:")) continue;
    const mentah = bersih.slice(5).trim();
    if (!mentah || mentah === "[DONE]") continue;

    let objek: Record<string, unknown>;
    try {
      objek = JSON.parse(mentah) as Record<string, unknown>;
    } catch {
      continue;
    }
    adaPotongan = true;

    if (typeof objek.id === "string") id = objek.id;
    if (typeof objek.model === "string") model = samarkanModel(objek.model);
    if (typeof objek.created === "number") created = objek.created;
    if (objek.usage && typeof objek.usage === "object") usage = objek.usage as Record<string, unknown>;

    const pilihan = Array.isArray(objek.choices)
      ? (objek.choices[0] as Record<string, unknown> | undefined)
      : undefined;
    if (!pilihan) continue;

    const delta = (pilihan.delta ?? {}) as Record<string, unknown>;
    if (typeof delta.role === "string") role = delta.role;
    if (typeof delta.content === "string") isi += delta.content;

    if (Array.isArray(delta.tool_calls)) {
      for (const mentahPanggilan of delta.tool_calls as Array<Record<string, unknown>>) {
        const indeks = typeof mentahPanggilan.index === "number" ? mentahPanggilan.index : 0;
        const slot =
          perkakas[indeks] ??
          (perkakas[indeks] = { type: "function", function: { name: "", arguments: "" } });
        if (typeof mentahPanggilan.id === "string") slot.id = mentahPanggilan.id;
        const fungsi = mentahPanggilan.function as Record<string, unknown> | undefined;
        if (fungsi) {
          if (typeof fungsi.name === "string") slot.function.name += fungsi.name;
          if (typeof fungsi.arguments === "string") slot.function.arguments += fungsi.arguments;
        }
      }
    }

    if (typeof pilihan.finish_reason === "string") selesai = pilihan.finish_reason;
  }

  if (!adaPotongan) return null;

  const pesan: Record<string, unknown> = { role, content: isi || null };
  const daftarPerkakas = perkakas.filter(Boolean);
  if (daftarPerkakas.length > 0) pesan.tool_calls = daftarPerkakas;

  const hasil: Record<string, unknown> = {
    id: id || `chatcmpl-${Date.now().toString(36)}`,
    object: "chat.completion",
    created,
    model,
    choices: [{ index: 0, message: pesan, finish_reason: selesai ?? "stop" }],
  };
  if (usage) hasil.usage = usage;
  return hasil;
}

/** Hulu membalas 2xx tapi tanpa isi yang bisa dibaca — laporkan apa adanya, jangan `{}`. */
function galatHuluKosong(): NextResponse {
  return NextResponse.json(
    {
      error: {
        message:
          "Server AI membalas tanpa isi. Coba lagi sebentar; kalau berulang, beri tahu pengurus.",
        kode: "hulu_kosong",
      },
    },
    { status: 502 },
  );
}

/**
 * Streaming: tiap potongan SSE diperiksa sambil diteruskan ke anggota.
 * Model di dalam tiap chunk disamarkan, pemakaian dihitung dari blok usage
 * hulu — atau diperkirakan dari panjang teks kalau provider diam soal usage.
 */
function balasStream(upstream: Response, ctx: Konteks): NextResponse {
  const reader = upstream.body!.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();

  const promptToken = perkiraanTokenPrompt(ctx.body);
  let sisa = "";
  let panjangKeluaran = 0;
  let totalDariHulu = 0;
  let sudahDilapor = false;

  const lapor = async () => {
    if (sudahDilapor) return;
    sudahDilapor = true;
    const total =
      totalDariHulu > 0 ? totalDariHulu : promptToken + Math.ceil(panjangKeluaran / 4);
    await catatPemakaian(ctx.idKunci, ctx.terpakai, ctx.namaTampil, total);
  };

  const prosesBaris = (baris: string): string => {
    const bersih = baris.endsWith("\r") ? baris.slice(0, -1) : baris;
    if (!bersih.startsWith("data:")) return bersih;

    const mentah = bersih.slice(5).trim();
    if (!mentah || mentah === "[DONE]") return bersih;

    let objek: Record<string, unknown>;
    try {
      objek = JSON.parse(mentah) as Record<string, unknown>;
    } catch {
      return bersih;
    }

    const usage = objek.usage as
      | { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number }
      | null
      | undefined;
    if (usage) {
      const total =
        usage.total_tokens ?? (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0);
      if (typeof total === "number" && total > 0) totalDariHulu = total;
    }

    const pilihan = objek.choices as Array<{ delta?: { content?: unknown } }> | undefined;
    if (Array.isArray(pilihan)) {
      for (const pilih of pilihan) {
        const isi = pilih?.delta?.content;
        if (typeof isi === "string") panjangKeluaran += isi.length;
      }
    }

    if (typeof objek.model === "string") objek.model = samarkanModel(objek.model);
    return `data: ${JSON.stringify(objek)}`;
  };

  const prosesTeks = (teks: string): string => {
    sisa += teks;
    const potongan = sisa.split("\n");
    sisa = potongan.pop() ?? "";
    if (potongan.length === 0) return "";
    return `${potongan.map(prosesBaris).join("\n")}\n`;
  };

  const aliran = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          if (sisa) {
            controller.enqueue(encoder.encode(`${prosesBaris(sisa)}\n`));
            sisa = "";
          }
          await lapor();
          controller.close();
          return;
        }
        const keluaran = prosesTeks(decoder.decode(value, { stream: true }));
        if (keluaran) controller.enqueue(encoder.encode(keluaran));
      } catch (err) {
        await lapor();
        controller.error(err);
      }
    },
    async cancel(alasan) {
      await reader.cancel(alasan).catch(() => {});
      await lapor();
    },
  });

  return new NextResponse(aliran, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "text/event-stream",
      "cache-control": "no-cache",
    },
  });
}

/** Perkiraan token prompt: ~4 karakter per token, ditambah overhead tiap pesan. */
function perkiraanTokenPrompt(body: Record<string, unknown>): number {
  let karakter = 0;
  const pesan = Array.isArray(body.messages) ? body.messages : [];
  for (const m of pesan) {
    const isi = (m as { content?: unknown })?.content;
    if (typeof isi === "string") karakter += isi.length;
    else if (Array.isArray(isi)) {
      for (const bagian of isi) {
        const teks = (bagian as { text?: unknown })?.text;
        if (typeof teks === "string") karakter += teks.length;
      }
    }
    karakter += 8;
  }
  if (typeof body.prompt === "string") karakter += body.prompt.length;
  return Math.max(1, Math.ceil(karakter / 4));
}

/** Catat pemakaian ke tiga tempat: kunci, log per-request, penghitung komunitas. */
async function catatPemakaian(
  idKunci: string,
  terpakaiSebelumnya: number,
  modelTampil: string,
  totalTokens: number,
): Promise<void> {
  if (totalTokens <= 0) return;
  await getAiStatsSegar(); // putar periode mingguan kalau sudah lewat
  await Promise.all([
    supabaseAdmin
      .from("ai_keys")
      .update({ tokens_used: terpakaiSebelumnya + totalTokens })
      .eq("id", idKunci),
    supabaseAdmin
      .from("ai_usage")
      .insert({ ai_key_id: idKunci, model: modelTampil, total_tokens: totalTokens }),
    tambahPemakaianKomunitas(totalTokens),
  ]);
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
