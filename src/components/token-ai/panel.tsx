"use client";

import { useSyncExternalStore, useState } from "react";
import { IconAlert, IconCheck, IconSend } from "@/components/icons";
import { kolomKelas } from "@/components/admin/kontrol";
import { formatAngka } from "@/utils/format";

const KUNCI_SIMPAN = "dsc-token-ai";
const ACARA_SIMPAN = "dsc-token-ai-ubah";

function bacaTersimpan(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(KUNCI_SIMPAN);
}

function langganan(onChange: () => void): () => void {
  window.addEventListener(ACARA_SIMPAN, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(ACARA_SIMPAN, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function simpanKunci(nilai: string | null): void {
  if (nilai) window.localStorage.setItem(KUNCI_SIMPAN, nilai);
  else window.localStorage.removeItem(KUNCI_SIMPAN);
  window.dispatchEvent(new Event(ACARA_SIMPAN));
}

interface Kuota {
  member_name: string;
  member_nim: string;
  is_active: boolean;
  allowed_models: string[];
  /** Pemakaian pribadi pada periode berjalan. */
  tokens_used: number;
  personal_reset_at: string;
  komunitas: {
    tokens_used: number;
    period_start: string;
    period_end: string;
  } | null;
  komunitas_error: string | null;
}

type Status = "diam" | "memuat" | "sukses" | "gagal";

/**
 * Panel anggota Free Token AI: tempel API key, lihat pemakaian sendiri dan
 * pemakaian komunitas, lalu salin Base URL + contoh konfigurasi IDE.
 *
 * Kunci disimpan di localStorage supaya anggota tidak perlu menempelnya tiap
 * kali. Pembacaan localStorage lewat `useSyncExternalStore` dengan snapshot
 * server `null`, jadi HTML server dan render pertama di browser selalu sama
 * (tidak memicu hydration mismatch), dan nilai tersimpan muncul setelah
 * hidrasi selesai.
 */
export function PanelTokenAi() {
  const tersimpan = useSyncExternalStore<string | null>(langganan, bacaTersimpan, () => null);
  const [diketik, setDiketik] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("diam");
  const [pesan, setPesan] = useState("");
  const [kuota, setKuota] = useState<Kuota | null>(null);
  const [tersalin, setTersalin] = useState<string | null>(null);

  const kunci = diketik ?? tersimpan ?? "";

  const periksa = async () => {
    const bersih = kunci.trim();
    if (!bersih) {
      setStatus("gagal");
      setPesan("Tempel API key kamu dulu (formatnya diawali sk-dsc-).");
      return;
    }

    setStatus("memuat");
    setPesan("");

    try {
      const res = await fetch("/api/ai/quota", {
        headers: { authorization: `Bearer ${bersih}` },
        cache: "no-store",
      });
      const isi = (await res.json()) as { data?: Kuota; error?: { message?: string } };

      if (!res.ok || !isi.data) {
        setStatus("gagal");
        setPesan(isi.error?.message ?? `Gagal memeriksa kuota (HTTP ${res.status}).`);
        setKuota(null);
        return;
      }

      simpanKunci(bersih);
      setKuota(isi.data);
      setStatus("sukses");
      setPesan("");
    } catch {
      setStatus("gagal");
      setPesan("Tidak bisa menghubungi server. Cek koneksimu lalu coba lagi.");
      setKuota(null);
    }
  };

  const salin = async (teks: string, label: string) => {
    try {
      await navigator.clipboard.writeText(teks);
      setTersalin(label);
      window.setTimeout(() => setTersalin(null), 2000);
    } catch {
      setTersalin("gagal");
      window.setTimeout(() => setTersalin(null), 2000);
    }
  };

  const basis = typeof window === "undefined" ? "" : `${window.location.origin}/api/ai/v1`;

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-border bg-surface p-5 shadow-sm sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-accent-strong">
          Periksa kuota
        </p>
        <h2 className="mt-2 font-display text-xl font-extrabold text-foreground sm:text-2xl">
          Tempel API key kamu
        </h2>
        <p className="mt-2 text-sm text-muted">
          Kuncinya dikirim sekali untuk memeriksa sisa token inti komunitas, lalu disimpan di
          browser ini saja. Tidak ada yang dikirim ke pihak ketiga.
        </p>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={kunci}
            onChange={(e) => setDiketik(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void periksa();
            }}
            placeholder="sk-dsc-..."
            autoComplete="off"
            spellCheck={false}
            aria-label="API key Free Token AI"
            className={`${kolomKelas} font-mono text-xs sm:text-sm`}
          />
          <button
            type="button"
            onClick={() => void periksa()}
            disabled={status === "memuat"}
            className="dsc-btn-primary dsc-tap inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-extrabold disabled:opacity-60"
          >
            <IconSend className="size-4" />
            {status === "memuat" ? "Memeriksa..." : "Periksa kuota"}
          </button>
        </div>

        {status === "gagal" && pesan ? (
          <p
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger"
          >
            <IconAlert className="mt-0.5 size-4 shrink-0" />
            <span>{pesan}</span>
          </p>
        ) : null}

        {kuota ? (
          <div className="mt-5 space-y-4 border-t border-border pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-foreground">{kuota.member_name}</p>
                <p className="text-xs text-muted">NIM {kuota.member_nim}</p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  kuota.is_active ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                }`}
              >
                {kuota.is_active ? "Aktif" : "Nonaktif"}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-surface-2 px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  Pemakaianmu
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold text-foreground">
                  {formatAngka(kuota.tokens_used)}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  token pada periode ini. Dihitung ulang{" "}
                  {new Date(kuota.personal_reset_at).toLocaleString("id-ID", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                  .
                </p>
              </div>

              <div className="rounded-xl border border-border bg-surface-2 px-4 py-3">
                <p className="text-xs font-bold uppercase tracking-wider text-muted">
                  Komunitas
                </p>
                <p className="mt-1 font-display text-2xl font-extrabold text-foreground">
                  {kuota.komunitas ? formatAngka(kuota.komunitas.tokens_used) : "--"}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {kuota.komunitas
                    ? `token dipakai bersama semua anggota sejak ${new Date(
                        kuota.komunitas.period_start,
                      ).toLocaleString("id-ID", { dateStyle: "medium" })}.`
                    : `Belum bisa dibaca${kuota.komunitas_error ? `: ${kuota.komunitas_error}` : "."}`}
                </p>
              </div>
            </div>

            <p className="rounded-xl border border-border bg-background px-3 py-2.5 text-xs leading-relaxed text-muted">
              Tidak ada batas pemakaian, harian maupun mingguan. Pakai sepuasnya selama stok
              token komunitas masih ada; kalau stoknya kering, pengurus yang menambah akun.
              Yang kamu lihat di atas cuma catatan, bukan jatah.
            </p>

            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted">
                Model yang boleh kamu pakai
              </p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {kuota.allowed_models.map((model) => (
                  <li
                    key={model}
                    className="rounded-full border border-border bg-surface-2 px-3 py-1 font-mono text-xs text-foreground"
                  >
                    {model}
                  </li>
                ))}
              </ul>
            </div>

            {kuota.is_active ? (
              <KonfigurasiIde
                basis={basis}
                kunci={kunci.trim()}
                model={kuota.allowed_models[0] ?? "gemini-2.5-flash"}
                salin={salin}
                tersalin={tersalin}
              />
            ) : (
              <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
                Aksesmu sedang dinonaktifkan. Hubungi pengurus DSC kalau menurutmu ini keliru.
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                simpanKunci(null);
                setDiketik("");
                setKuota(null);
                setStatus("diam");
                setPesan("");
              }}
              className="dsc-tap text-xs font-bold text-muted underline-offset-2 hover:text-brand hover:underline"
            >
              Hapus key dari browser ini
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Base URL + contoh config untuk IDE/editor yang mendukung endpoint OpenAI-compatible. */
function KonfigurasiIde({
  basis,
  kunci,
  model,
  salin,
  tersalin,
}: {
  basis: string;
  kunci: string;
  model: string;
  salin: (teks: string, label: string) => Promise<void>;
  tersalin: string | null;
}) {
  const contohConfig = `{
  "baseUrl": "${basis}",
  "apiKey": "${kunci}",
  "model": "${model}"
}`;

  const contohCurl = `curl ${basis}/chat/completions \\
  -H "Authorization: Bearer ${kunci}" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"${model}","messages":[{"role":"user","content":"Halo"}]}'`;

  return (
    <div className="space-y-4 border-t border-border pt-5">
      <p className="text-xs font-bold uppercase tracking-wider text-muted">Cara pakai di editor</p>

      <Baris salin={salin} tersalin={tersalin} label="Base URL" teks={basis} />
      <Baris salin={salin} tersalin={tersalin} label="Config IDE" teks={contohConfig} mono />
      <Baris salin={salin} tersalin={tersalin} label="Contoh curl" teks={contohCurl} mono />

      <p className="text-xs leading-relaxed text-muted">
        Pilih provider bertipe OpenAI-compatible (Cline, Continue, Cursor, atau SDK openai), lalu
        tempel Base URL dan API key di atas. Jangan bagikan kunci ini ke siapa pun.
      </p>
    </div>
  );
}

function Baris({
  label,
  teks,
  salin,
  tersalin,
  mono = false,
}: {
  label: string;
  teks: string;
  salin: (teks: string, label: string) => Promise<void>;
  tersalin: string | null;
  mono?: boolean;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-bold text-foreground">{label}</p>
        <button
          type="button"
          onClick={() => void salin(teks, label)}
          className="dsc-tap inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-bold text-muted transition-colors hover:text-brand"
        >
          {tersalin === label ? <IconCheck className="size-3.5" /> : null}
          {tersalin === label ? "Tersalin" : "Salin"}
        </button>
      </div>
      <pre
        className={`mt-1.5 overflow-x-auto rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-xs text-foreground ${
          mono ? "font-mono" : ""
        }`}
      >
        {teks}
      </pre>
    </div>
  );
}
