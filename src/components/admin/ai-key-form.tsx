"use client";

import { useActionState } from "react";
import { buatAiKeyAction } from "@/app/admin/actions";
import { HASIL_AWAL } from "@/app/admin/hasil";
import { Field, kolomKelas, PesanAksi, TombolKirim } from "@/components/admin/kontrol";

export function AiKeyForm() {
  const [hasil, kirim] = useActionState(buatAiKeyAction, HASIL_AWAL);

  return (
    <form action={kirim} className="space-y-4">
      {hasil.pesan ? <PesanAksi hasil={hasil} /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Nama anggota" htmlFor="member_name">
          <input
            id="member_name"
            name="member_name"
            required
            placeholder="Budi Santoso"
            className={kolomKelas}
          />
        </Field>

        <Field label="NIM" htmlFor="member_nim">
          <input
            id="member_nim"
            name="member_nim"
            required
            placeholder="2411102441001"
            className={kolomKelas}
          />
        </Field>

        <Field label="Email (opsional)" htmlFor="member_email">
          <input
            id="member_email"
            name="member_email"
            type="email"
            placeholder="budi@universitasmulia.ac.id"
            className={kolomKelas}
          />
        </Field>
      </div>

      <div>
        <Field
          label="Model yang diizinkan"
          htmlFor="allowed_models"
          hint="Pisahkan dengan koma. Model di luar daftar ini ditolak endpoint."
        >
          <input
            id="allowed_models"
            name="allowed_models"
            required
            defaultValue="gemini-2.5-flash, qwen-2.5-coder-32b"
            className={kolomKelas}
          />
        </Field>
      </div>

      <TombolKirim menunggu="Membuat key...">Buat API Key</TombolKirim>
    </form>
  );
}
