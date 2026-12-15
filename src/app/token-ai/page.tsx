import Link from "next/link";
import { IconAlert, IconCheck, IconUsers } from "@/components/icons";
import { Wadah } from "@/components/sections/decor";
import { PanelTokenAi } from "@/components/token-ai/panel";

export const metadata = {
  title: "Free Token AI",
  description:
    "Akses token AI gratis untuk anggota Developer Student Club, terhubung ke endpoint OpenAI-compatible milik komunitas.",
};

/**
 * Halaman publik Free Token AI.
 *
 * Satu-satunya halaman anggota yang tidak butuh login admin: pemilik API key
 * memeriksa sendiri kuotanya. Karena itu halaman ini sengaja TIDAK menampilkan
 * data anggota lain, hanya status milik pemilik kunci yang ditempel.
 */

const ATURAN = [
  "Kunci hanya untuk anggota DSC yang terdaftar di panel pengurus.",
  "Tidak ada batas pemakaian. Pakai sepuasnya selama stok token komunitas masih ada.",
  "Stok token berasal dari akun AI yang dikelola pengurus, jadi bisa bertambah kapan saja.",
  "Satu kunci untuk satu orang. Jangan dibagikan atau dipakai berjamaah.",
  "Model yang boleh dipakai ditentukan pengurus, sesuai kebutuhan belajar.",
];

export default function TokenAiPage() {
  return (
    <Wadah className="py-10 sm:py-14">
      <nav aria-label="Remah" className="text-xs font-semibold text-muted">
        <Link href="/" className="hover:text-brand hover:underline">
          Beranda
        </Link>
        <span aria-hidden> / </span>
        <span className="text-foreground">Free Token AI</span>
      </nav>

      <header className="mt-4 max-w-3xl">
        <p className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1.5 text-xs font-bold text-brand">
          <IconUsers className="size-4" />
          Khusus anggota DSC
        </p>
        <h1 className="mt-4 font-display text-3xl font-extrabold leading-tight text-brand sm:text-4xl lg:text-[2.75rem]">
          Free Token AI
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
          Token AI gratis untuk anggota Developer Student Club. Endpointnya OpenAI-compatible, jadi
          bisa langsung dipasang di Cline, Continue, Cursor, atau editor apa pun yang mendukung
          Base URL sendiri.
        </p>
      </header>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <PanelTokenAi />

        <aside className="space-y-4">
          <section className="rounded-3xl border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-extrabold text-foreground">Aturan pakai</h2>
            <ul className="mt-3 space-y-2.5">
              {ATURAN.map((poin) => (
                <li key={poin} className="flex items-start gap-2 text-sm text-muted">
                  <IconCheck className="mt-0.5 size-4 shrink-0 text-success" />
                  <span>{poin}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-3xl border border-border bg-surface p-5">
            <h2 className="font-display text-lg font-extrabold text-foreground">Belum punya kunci?</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Minta ke pengurus DSC lewat WhatsApp atau datang saat pertemuan rutin. Kunci dibuat
              per orang, lengkap dengan daftar model yang boleh dipakai.
            </p>
            <p className="mt-3 flex items-start gap-2 rounded-xl border border-accent/40 bg-accent-soft px-3 py-2.5 text-xs text-accent-strong">
              <IconAlert className="mt-0.5 size-4 shrink-0" />
              <span>
                Kalau kuncimu bocor atau dipakai orang lain, laporkan ke pengurus supaya bisa
                dinonaktifkan dan diganti.
              </span>
            </p>
          </section>
        </aside>
      </div>
    </Wadah>
  );
}
