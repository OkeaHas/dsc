import { getNineRouterKey, getNineRouterUrl } from "@/lib/env";

/**
 * Penyamaran nama model.
 *
 * 9router memberi nama model dengan awalan provider (`tokenharbor/deepseek-v4.1-flash:free`).
 * Awalan itu tidak ada gunanya bagi anggota dan membocorkan pemasok mana yang sedang
 * dipakai, jadi semua nama yang keluar dari endpoint AI DSC memakai bentuk tanpa awalan.
 * Aturan ini berlaku untuk semua provider: apa pun yang ada sebelum garis miring pertama
 * dibuang, sisanya utuh. Begitu ada provider baru di 9router, tidak ada yang perlu diubah.
 *
 * Masuk juga disamarkan dengan aturan yang sama, jadi anggota bebas mengirim nama pendek
 * maupun nama lengkap — dua-duanya cocok dengan `allowed_models` yang tersimpan.
 */

const UMUR_KATALOG_MS = 5 * 60 * 1000;

interface Katalog {
  ids: string[];
  pada: number;
}

const g = globalThis as unknown as { __dscKatalogModel?: Katalog };

/** `tokenharbor/deepseek-v4.1-flash:free` → `deepseek-v4.1-flash:free` */
export function samarkanModel(id: string): string {
  const bersih = id.trim();
  const garis = bersih.indexOf("/");
  return garis > 0 && garis < bersih.length - 1 ? bersih.slice(garis + 1) : bersih;
}

/** Nama pembanding: tanpa awalan provider, tanpa beda huruf besar-kecil. */
export function kunciModel(id: string): string {
  return samarkanModel(id).toLowerCase();
}

/** Daftar nama untuk ditampilkan ke anggota: disamarkan dan tanpa duplikat. */
export function daftarModelTerlihat(ids: string[]): string[] {
  const terlihat: string[] = [];
  const sudah = new Set<string>();
  for (const id of ids) {
    const nama = samarkanModel(id);
    const kunci = nama.toLowerCase();
    if (!nama || sudah.has(kunci)) continue;
    sudah.add(kunci);
    terlihat.push(nama);
  }
  return terlihat;
}

/**
 * Daftar model yang sedang tersedia di 9router (nama lengkap dengan awalan provider).
 * Di-cache singkat supaya tiap permintaan chat tidak menambah satu request ke hulu.
 */
export async function ambilKatalogModel(paksaSegar = false): Promise<string[]> {
  const simpan = g.__dscKatalogModel;
  if (!paksaSegar && simpan && Date.now() - simpan.pada < UMUR_KATALOG_MS) {
    return simpan.ids;
  }

  try {
    const res = await fetch(`${getNineRouterUrl()}/models`, {
      headers: { authorization: `Bearer ${getNineRouterKey()}` },
      cache: "no-store",
    });
    if (!res.ok) return simpan?.ids ?? [];

    const isi = (await res.json()) as { data?: Array<{ id?: unknown }> };
    const ids = (isi.data ?? [])
      .map((m) => (typeof m?.id === "string" ? m.id.trim() : ""))
      .filter(Boolean);

    if (ids.length > 0) {
      g.__dscKatalogModel = { ids, pada: Date.now() };
      return ids;
    }
    return simpan?.ids ?? [];
  } catch {
    return simpan?.ids ?? [];
  }
}

/**
 * Cari nama hulu (yang dipakai saat memanggil 9router) untuk model yang diminta anggota.
 * Mengembalikan `null` kalau model itu tidak ada di `allowed_models` kunci tersebut.
 *
 * Urutan: entri yang tersimpan lengkap dengan awalan provider dipakai langsung; kalau
 * tersimpan tanpa awalan, katalog 9router dipakai untuk mencari awalan yang benar.
 */
export async function idHuluUntukModel(
  diminta: string,
  diizinkan: string[],
): Promise<string | null> {
  const kunci = kunciModel(diminta);
  if (!kunci) return null;

  const cocok = diizinkan.find((m) => kunciModel(m) === kunci);
  if (!cocok) return null;

  if (samarkanModel(cocok) !== cocok) return cocok;

  const katalog = await ambilKatalogModel();
  return katalog.find((id) => kunciModel(id) === kunci) ?? cocok;
}
