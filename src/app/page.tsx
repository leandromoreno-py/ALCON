import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import Painel from "@/components/Painel";
import { COLUNAS_PACIENTE, type Paciente } from "@/lib/types";

export default function Home() {
  return (
    <Suspense fallback={<Carregando />}>
      <PainelComDados />
    </Suspense>
  );
}

async function PainelComDados() {
  const supabase = await createClient();
  const [{ data: auth }, { data, error }] = await Promise.all([
    supabase.auth.getClaims(),
    supabase.from("pacientes").select(COLUNAS_PACIENTE).eq("ativo", true),
  ]);
  const email = (auth?.claims?.email as string | undefined) ?? "";

  return (
    <Painel
      pacientesIniciais={(data ?? []) as Paciente[]}
      erroInicial={error ? error.message : null}
      usuario={email.split("@")[0] || "usuário"}
    />
  );
}

function Carregando() {
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 bg-roxo-900 lg:block" />
      <div className="flex-1 p-6">
        <h1 className="text-xl font-extrabold tracking-[0.18em] text-roxo-950">ALCON</h1>
        <p className="mt-4 text-sm text-slate-500">Carregando pacientes…</p>
      </div>
    </div>
  );
}
