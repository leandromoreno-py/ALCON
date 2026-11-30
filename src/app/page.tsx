"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Painel from "@/components/Painel";
import { COLUNAS_PACIENTE, type Paciente } from "@/lib/types";

type Estado =
  | { fase: "carregando" }
  | { fase: "pronto"; pacientes: Paciente[]; erro: string | null; usuario: string };

// Tudo roda no navegador: a sessão é verificada aqui e o Supabase (RLS)
// só devolve dados para usuários logados.
export default function Home() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>({ fase: "carregando" });

  useEffect(() => {
    const supabase = createClient();
    let ativo = true;

    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!ativo) return;
      if (!session) {
        router.replace("/login/");
        return;
      }
      const { data, error } = await supabase.from("pacientes").select(COLUNAS_PACIENTE).eq("ativo", true);
      if (!ativo) return;
      const email = session.user.email ?? "";
      setEstado({
        fase: "pronto",
        pacientes: (data ?? []) as Paciente[],
        erro: error ? error.message : null,
        usuario: email.split("@")[0] || "usuário",
      });
    });

    const { data: sub } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === "SIGNED_OUT") router.replace("/login/");
    });
    return () => {
      ativo = false;
      sub.subscription.unsubscribe();
    };
  }, [router]);

  if (estado.fase === "carregando") {
    return (
      <div className="flex min-h-screen">
        <aside className="hidden w-64 bg-roxo-900 lg:block" />
        <div className="flex-1 p-6">
          <h1 className="text-xl font-extrabold tracking-[0.18em] text-roxo-950">ALCON</h1>
          <p className="mt-4 text-sm text-slate-500">Carregando…</p>
        </div>
      </div>
    );
  }

  return <Painel pacientesIniciais={estado.pacientes} erroInicial={estado.erro} usuario={estado.usuario} />;
}
