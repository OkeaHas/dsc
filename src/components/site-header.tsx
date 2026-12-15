"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import logoDsc from "../../assets/logo-dsc.png";
import { IconArrowUpRight, IconClose, IconMenu } from "@/components/icons";
import { LAYANAN_ITEMS, SECTION_ITEMS, sectionHref } from "@/components/nav-items";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * Navbar lengket di atas halaman.
 *
 * Dua hal yang bikin komponen ini client, dan cuma dua itu:
 *  1. Menu HP (buka/tutup sheet).
 *  2. Penanda menu aktif — di desain, menu yang sedang dilihat diberi garis
 *     bawah. Karena beranda itu satu halaman panjang, "sedang dilihat" harus
 *     dibaca dari posisi gulir (IntersectionObserver), bukan dari URL.
 */
export function SiteHeader() {
  const pathname = usePathname();
  /*
   * Menu HP disimpan sebagai "path tempat menu dibuka", bukan true/false biasa.
   * Efeknya: begitu halaman berpindah, nilai itu tidak cocok lagi dengan path
   * sekarang dan menunya tertutup sendiri — tanpa perlu effect yang memanggil
   * setState setelah render (yang memicu render berantai).
   */
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [aktif, setAktif] = useState<string | null>(null);
  const [layananBuka, setLayananBuka] = useState(false);
  const layananRef = useRef<HTMLLIElement>(null);

  const diBeranda = pathname === "/";
  const adaAnchor = diBeranda || pathname === "";
  const terbuka = menuPath === pathname;

  /** Tutup dropdown layanan saat klik di luar atau tekan Escape. */
  useEffect(() => {
    if (!layananBuka) return;
    const saatKlikLuar = (e: MouseEvent) => {
      if (layananRef.current && !layananRef.current.contains(e.target as Node)) {
        setLayananBuka(false);
      }
    };
    const saatEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLayananBuka(false);
    };
    document.addEventListener("mousedown", saatKlikLuar);
    document.addEventListener("keydown", saatEsc);
    return () => {
      document.removeEventListener("mousedown", saatKlikLuar);
      document.removeEventListener("keydown", saatEsc);
    };
  }, [layananBuka]);

  /** Kunci gulir badan halaman selama sheet terbuka. */
  useEffect(() => {
    if (!terbuka) return;
    const sebelumnya = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = sebelumnya;
    };
  }, [terbuka]);

  /** Pantau section mana yang sedang di layar. */
  useEffect(() => {
    // Di halaman lain tidak ada section beranda untuk dipantau.
    if (!diBeranda) return;

    const elemen = SECTION_ITEMS.map((item) =>
      document.getElementById(item.id),
    ).filter((el): el is HTMLElement => el !== null);

    if (elemen.length === 0) return;

    const pengamat = new IntersectionObserver(
      (entri) => {
        const terlihat = entri
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (terlihat[0]) setAktif(terlihat[0].target.id);
      },
      /*
       * Garis pandang dipersempit ke 45%–25% dari atas layar. Kalau memakai
       * ambang 0 seperti biasa, dua section bisa sama-sama "terlihat" dan
       * penandanya berkedip di antara keduanya.
       */
      { rootMargin: "-45% 0px -55% 0px", threshold: 0 },
    );

    for (const el of elemen) pengamat.observe(el);
    return () => pengamat.disconnect();
  }, [diBeranda]);

  /*
   * Di luar beranda tidak ada menu yang ditandai aktif. Dihitung saat render
   * (bukan lewat setState di dalam effect) supaya tidak ada render tambahan.
   */
  const aktifSection = diBeranda ? aktif : null;

  /** Saat menu diklik, langsung tandai aktif — jangan tunggu observer. */
  const tandai = useCallback(
    (id: string) => {
      setAktif(id);
      setMenuPath(null);
    },
    [],
  );

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-[var(--header-h)] w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Logo />

        {/* Menu mendatar — baru muncul di layar lebar (≥1024px). */}
        <nav aria-label="Navigasi utama" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {SECTION_ITEMS.map((item) => {
              const sedang = adaAnchor && aktifSection === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={sectionHref(item.id, pathname)}
                    onClick={() => tandai(item.id)}
                    aria-current={sedang ? "true" : undefined}
                    className={`dsc-nav-link relative flex items-center rounded-full px-3.5 py-2 text-sm font-semibold transition-all duration-300 ${
                      sedang
                        ? "dsc-nav-aktif text-brand"
                        : "text-foreground/75 hover:text-brand"
                    }`}
                  >
                    {item.label}
                    <span
                      aria-hidden
                      className={`dsc-nav-garis absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-brand transition-opacity duration-300 ${
                        sedang ? "opacity-100" : "opacity-0"
                      }`}
                    />
                  </a>
                </li>
              );
            })}

            {/* Dropdown pintu masuk ke fitur/aplikasi lain (Shop, Token AI, dll). */}
            <li ref={layananRef} className="relative ml-1">
              <button
                type="button"
                onClick={() => setLayananBuka((v) => !v)}
                aria-expanded={layananBuka}
                aria-haspopup="menu"
                className="dsc-tap inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-sm font-bold text-foreground transition-colors hover:border-brand hover:text-brand"
              >
                Lainnya
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  aria-hidden
                  className={`size-4 transition-transform duration-200 ${layananBuka ? "rotate-180" : ""}`}
                >
                  <path
                    fillRule="evenodd"
                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>

              {layananBuka && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-72 rounded-2xl border border-border bg-surface p-2 shadow-xl"
                >
                  {LAYANAN_ITEMS.map((layanan) => {
                    const konten = (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-foreground">{layanan.label}</span>
                          {layanan.badge ? (
                            <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-accent-strong">
                              {layanan.badge}
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs text-muted">{layanan.deskripsi}</p>
                      </>
                    );

                    return layanan.eksternal ? (
                      <a
                        key={layanan.label}
                        href={layanan.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        role="menuitem"
                        onClick={() => setLayananBuka(false)}
                        className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2"
                      >
                        {konten}
                      </a>
                    ) : (
                      <Link
                        key={layanan.label}
                        href={layanan.href}
                        role="menuitem"
                        onClick={() => setLayananBuka(false)}
                        className="block rounded-xl px-3 py-2.5 transition-colors hover:bg-surface-2"
                      >
                        {konten}
                      </Link>
                    );
                  })}
                </div>
              )}
            </li>
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          <button
            type="button"
            onClick={() => setMenuPath(terbuka ? null : pathname)}
            aria-expanded={terbuka}
            aria-controls="menu-hp"
            aria-label={terbuka ? "Tutup menu" : "Buka menu"}
            className="dsc-tap grid size-11 place-items-center rounded-xl border border-border bg-surface text-foreground lg:hidden"
          >
            {terbuka ? <IconClose className="size-5" /> : <IconMenu className="size-5" />}
          </button>
        </div>
      </div>

      {/* Sheet menu untuk HP & tablet. */}
      {terbuka && (
        <div className="lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setMenuPath(null)}
            className="dsc-backdrop fixed inset-0 top-[var(--header-h)] z-40"
          />
          <div
            id="menu-hp"
            /* Lenis tidak ikut campur di area yang bisa digulir sendiri. */
            data-lenis-prevent
            className="fixed inset-x-0 top-[var(--header-h)] z-50 max-h-[calc(100dvh-var(--header-h))] overflow-y-auto border-b border-border bg-background px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 sm:px-6"
          >
            <ul className="flex flex-col gap-1">
              {SECTION_ITEMS.map((item) => {
                const sedang = adaAnchor && aktifSection === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={sectionHref(item.id, pathname)}
                      onClick={() => tandai(item.id)}
                      className={`dsc-tap flex items-center gap-3 rounded-xl px-3 py-3 text-base font-semibold ${
                        sedang
                          ? "bg-brand-soft text-brand"
                          : "text-foreground hover:bg-surface-2"
                      }`}
                    >
                      <item.Icon className="size-5 shrink-0" />
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>

            <div className="mt-4 border-t border-border pt-4">
              <p className="px-3 text-[11px] font-bold uppercase tracking-[0.18em] text-muted">
                Layanan &amp; Ekosistem DSC
              </p>
              <ul className="mt-2 flex flex-col gap-1">
                {LAYANAN_ITEMS.map((layanan) => {
                  const isi = (
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground">{layanan.label}</p>
                        <p className="truncate text-xs text-muted">{layanan.deskripsi}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {layanan.badge ? (
                          <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-accent-strong">
                            {layanan.badge}
                          </span>
                        ) : null}
                        <IconArrowUpRight className="size-4 text-muted" />
                      </div>
                    </div>
                  );

                  return (
                    <li key={layanan.label}>
                      {layanan.eksternal ? (
                        <a
                          href={layanan.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => setMenuPath(null)}
                          className="dsc-tap block rounded-xl px-3 py-2.5 hover:bg-surface-2"
                        >
                          {isi}
                        </a>
                      ) : (
                        <Link
                          href={layanan.href}
                          onClick={() => setMenuPath(null)}
                          className="dsc-tap block rounded-xl px-3 py-2.5 hover:bg-surface-2"
                        >
                          {isi}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

/** Lambang DSC: logo resmi dari `assets/logo-dsc.png` + tulisan dua baris. */
function Logo() {
  return (
    <Link href="/" className="flex shrink-0 items-center gap-2.5">
      <Image
        src={logoDsc}
        alt="Logo Developer Student Club"
        width={40}
        height={40}
        priority
        className="size-10 rounded-xl object-contain"
      />
      <span className="flex flex-col leading-none">
        <span className="font-display text-lg font-extrabold tracking-tight text-foreground">
          DSC
        </span>
        <span className="text-[10px] font-bold tracking-[0.18em] text-muted">
          DEVELOPER STUDENT CLUBS
        </span>
      </span>
    </Link>
  );
}
