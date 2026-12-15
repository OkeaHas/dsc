"use client";

import { useSyncExternalStore } from "react";

type Tema = "sistem" | "terang" | "gelap" | "ios26";

const KUNCI_TEMA = "dsc-tema";
const ACARA_TEMA = "dsc-tema-ubah";

function bacaTemaTersimpan(): Tema {
  if (typeof window === "undefined") return "sistem";
  const nilai = window.localStorage.getItem(KUNCI_TEMA);
  return nilai === "terang" || nilai === "gelap" || nilai === "ios26" ? nilai : "sistem";
}

function langgananTema(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(ACARA_TEMA, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(ACARA_TEMA, onChange);
  };
}

function terapkanTema(tema: Tema): void {
  const root = document.documentElement;
  if (tema === "sistem") root.removeAttribute("data-tema");
  else root.setAttribute("data-tema", tema);
}

/**
 * Tombol putar tema di pojok kanan navbar: Sistem -> Terang -> Gelap -> iOS 26.
 *
 * Memakai `useSyncExternalStore` dengan snapshot server `"sistem"` supaya
 * HTML server dan render pertama di browser selalu cocok (bebas hydration
 * mismatch), lalu langsung sinkron ke `localStorage` setelah mount.
 */
export function ThemeToggle() {
  const tema = useSyncExternalStore<Tema>(
    langgananTema,
    bacaTemaTersimpan,
    () => "sistem",
  );

  const ganti = () => {
    const urutan: Tema[] = ["sistem", "terang", "gelap", "ios26"];
    const berikut = urutan[(urutan.indexOf(tema) + 1) % urutan.length];
    terapkanTema(berikut);
    if (berikut === "sistem") window.localStorage.removeItem(KUNCI_TEMA);
    else window.localStorage.setItem(KUNCI_TEMA, berikut);
    window.dispatchEvent(new Event(ACARA_TEMA));
  };

  const label =
    tema === "terang"
      ? "Tema: Terang (klik untuk Gelap)"
      : tema === "gelap"
        ? "Tema: Gelap (klik untuk iOS 26)"
        : tema === "ios26"
          ? "Tema: iOS 26 Liquid Glass (klik untuk Ikuti Perangkat)"
          : "Tema: Ikuti Perangkat (klik untuk Terang)";

  return (
    <button
      type="button"
      onClick={ganti}
      aria-label={label}
      title={label}
      className="dsc-tap grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-surface text-foreground transition-colors hover:border-brand hover:text-brand"
    >
      {tema === "terang" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5" aria-hidden>
          <circle cx="12" cy="12" r="4" />
          <path strokeLinecap="round" d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
        </svg>
      ) : tema === "gelap" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
        </svg>
      ) : tema === "ios26" ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 2.75s6.25 6.8 6.25 11.5a6.25 6.25 0 1 1-12.5 0c0-4.7 6.25-11.5 6.25-11.5Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5" aria-hidden>
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path strokeLinecap="round" d="M8 20h8M12 16v4" />
        </svg>
      )}
    </button>
  );
}
