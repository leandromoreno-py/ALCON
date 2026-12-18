"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Painel from "@/components/Painel";
import PortaoAcesso, { type Sessao } from "@/components/acesso/Acesso";
import { TEMAS } from "@/components/acesso/tema";
import { COLUNAS_PACIENTE, type Paciente } from "@/lib/types";

type Estado = { fase: "carregando" } | { fase: "pronto"; pacientes: Paciente[]; erro: string | null };

// Login unificado (ALCON · CCG · CPN): só quem tem conta confirmada e não bloqueada vê o quadro.
export default function Home() {
  const supabase = useMemo(() => createClient(), []);
  return <PortaoAcesso supabase={supabase} tema={TEMAS.alcon}>{(s) => <Quadro sessao={s} />}</PortaoAcesso>;
}

function Quadro({ sessao }: { sessao: Sessao }) {
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });

  useEffect(() => {
    let ativo = true;
    createClient()
      .from("pacientes")
      .select(COLUNAS_PACIENTE)
      .eq("ativo", true)
      .then(({ data, error }) => {
        if (ativo) setEstado({ fase: "pronto", pacientes: (data ?? []) as Paciente[], erro: error ? error.message : null });
      });
    return () => {
      ativo = false;
    };
  }, []);

  if (estado.fase === "carregando") {
    return (
      <div className="flex min-h-screen">
        <aside className="hidden w-64 bg-verde-900 lg:block" />
        <div className="flex-1 p-6">
          <h1 className="text-xl font-extrabold tracking-[0.18em] text-verde-950">ALCON</h1>
          <p className="mt-4 text-sm text-slate-500">Carregando…</p>
        </div>
      </div>
    );
  }

  return <Painel pacientesIniciais={estado.pacientes} erroInicial={estado.erro} usuario={`${sessao.perfil.funcao} ${sessao.perfil.nome}`} sessao={sessao} />;
}
