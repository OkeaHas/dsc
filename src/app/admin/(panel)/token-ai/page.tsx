import {
  hapusAiKeyAction,
  resetStatsAction,
  ubahStatusAiKeyAction,
} from "@/app/admin/actions";
import { AiKeyForm } from "@/components/admin/ai-key-form";
import { TombolHapus } from "@/components/admin/tombol-hapus";
import { getAllAiKeys, getAiStatsSegar } from "@/server/ai-keys";
import { formatAngka, formatTanggalJam } from "@/utils/format";

export const dynamic = "force-dynamic";

export default async function AdminTokenAiPage({
  searchParams,
}: {
  searchParams: Promise<{ galat?: string }>;
}) {
  const { galat } = await searchParams;
  const [hasilKunci, stats] = await Promise.all([getAllAiKeys(), getAiStatsSegar()]);
  const daftar = hasilKunci.data ?? [];
  const error = hasilKunci.error;
  const pemakaian = stats.data;
  const totalAktif = daftar.filter((k) => k.is_active).length;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-extrabold text-brand sm:text-3xl">
          Free Token AI
        </h1>
        <p className="mt-1 text-sm text-muted">
          Kelola siapa yang boleh memakai endpoint AI 9router. Tidak ada batas pemakaian: selama
          stok akun AI masih ada, anggota bebas memakai. Halaman ini hanya mencatat berapa yang
          sudah terpakai.
        </p>
      </header>

      {galat ? (
        <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
          {galat}
        </p>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
          Gagal membaca data: {error.message}
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">
            Pemakaian komunitas
          </p>
          <p className="mt-1.5 font-display text-3xl font-extrabold text-foreground">
            {pemakaian ? formatAngka(pemakaian.tokens_used) : "--"}
          </p>
          <p className="mt-1 text-xs text-muted">
            token sejak {pemakaian ? formatTanggalJam(pemakaian.period_start) : "periode belum dibaca"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Penerima akses</p>
          <p className="mt-1.5 font-display text-3xl font-extrabold text-foreground">
            {totalAktif}
            <span className="text-base font-bold text-muted"> / {daftar.length} aktif</span>
          </p>
          <p className="mt-1 text-xs text-muted">
            Periode laporan diputar otomatis {pemakaian ? formatTanggalJam(pemakaian.period_end) : "seminggu sekali"}
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-extrabold text-foreground">
              Catatan Pemakaian
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              Angka di bawah tidak membatasi apa pun. Stok akun AI (10 juta, 20 juta, 50 juta
              token, tergantung berapa akun yang siap) tetap jadi penentu sebenarnya, dan itu
              terlihat langsung di 9router.
            </p>
          </div>
          {pemakaian ? (
            <form action={resetStatsAction}>
              <button
                type="submit"
                className="dsc-tap min-h-10 rounded-full border border-border px-4 text-xs font-bold text-muted hover:text-foreground"
              >
                Mulai periode baru
              </button>
            </form>
          ) : null}
        </div>

        {pemakaian ? (
          <p className="mt-4 rounded-xl border border-border bg-surface-2 px-3 py-2.5 text-xs text-muted">
            Pemakaian streaming maupun non-streaming dicatat otomatis. Untuk streaming, angka
            diambil dari blok <code className="mx-1 rounded bg-background px-1 py-0.5 text-[0.7rem]">usage</code>
            hulu kalau provider mengirimnya; kalau tidak, dihitung perkiraan dari panjang teks
            (±4 karakter per token).
          </p>
        ) : (
          <p className="mt-3 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
            Catatan pemakaian belum bisa dibaca:{" "}
            {stats.error?.message ?? "tabel ai_stats belum ada, jalankan ulang schema.sql."}
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <h2 className="mb-4 font-display text-lg font-extrabold text-foreground">
          Tambah Penerima Akses
        </h2>
        <AiKeyForm />
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-lg font-extrabold text-foreground">
          Daftar API Key ({daftar.length})
        </h2>

        {daftar.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-surface p-8 text-center text-sm text-muted">
            Belum ada anggota yang diberi akses Token AI.
          </div>
        ) : (
          <ul className="space-y-3">
            {daftar.map((item) => (
              <li key={item.id} className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-foreground">
                      {item.member_name}{" "}
                      <span className="text-xs font-semibold text-muted">({item.member_nim})</span>
                    </p>
                    <p className="mt-1 break-all font-mono text-xs text-brand">{item.api_key}</p>
                    <p className="mt-1 text-xs text-muted">
                      Pemakaian periode ini: {formatAngka(item.tokens_used)} token
                      {" • "}Model: {item.allowed_models.join(", ")}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                      item.is_active ? "bg-success/10 text-success" : "bg-danger/10 text-danger"
                    }`}
                  >
                    {item.is_active ? "Aktif" : "Nonaktif"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <form action={ubahStatusAiKeyAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="is_active" value={item.is_active ? "false" : "true"} />
                    <button
                      type="submit"
                      className="dsc-tap rounded-full border border-border px-3 py-1.5 text-xs font-bold text-muted hover:text-foreground"
                    >
                      {item.is_active ? "Nonaktifkan" : "Aktifkan"}
                    </button>
                  </form>

                  <form action={hapusAiKeyAction} className="ml-auto">
                    <input type="hidden" name="id" value={item.id} />
                    <TombolHapus nama={item.member_name} />
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
