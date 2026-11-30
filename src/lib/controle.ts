/* Controle de situação (INTERNADO / ALTA) e dos papéis de cada paciente. */

export type Situacao = "internado" | "alta";
export type PapelId = "evolucao" | "prescricao" | "papeis_alta" | "sumario_cardex";
export type Estado = "pendente" | "impresso" | "finalizado" | "outro";

export type Controle = {
  situacao?: Situacao;
  /** aaaa-mm-dd: os papéis valem só para este dia (reinício à meia-noite, horário de Fortaleza) */
  dia?: string;
  papeis?: Partial<Record<PapelId, { estado: Estado; texto?: string }>>;
};

export const PAPEIS: Record<Situacao, PapelId[]> = {
  internado: ["evolucao", "prescricao"],
  alta: ["evolucao", "papeis_alta", "sumario_cardex"],
};

export const ROTULO_PAPEL: Record<PapelId, string> = {
  evolucao: "Evolução",
  prescricao: "Prescrição",
  papeis_alta: "Papéis de alta",
  sumario_cardex: "Sumário cardex",
};

export const ESTADOS: { id: Estado; rotulo: string }[] = [
  { id: "pendente", rotulo: "Pendente" },
  { id: "impresso", rotulo: "Impresso" },
  { id: "finalizado", rotulo: "Finalizado" },
  { id: "outro", rotulo: "Outro" },
];

/** Classes de cor de cada estado (chip e bolinha). */
export const COR: Record<Estado, { chip: string; dot: string }> = {
  pendente: { chip: "border-slate-300 bg-slate-50 text-slate-600", dot: "bg-slate-400" },
  impresso: { chip: "border-amber-400 bg-amber-100 text-amber-900", dot: "bg-amber-500" },
  finalizado: { chip: "border-green-500 bg-green-100 text-green-800", dot: "bg-green-500" },
  outro: { chip: "border-violet-500 bg-violet-100 text-violet-800", dot: "bg-violet-500" },
};

/** Data de hoje (aaaa-mm-dd) no horário de Fortaleza. */
export function hojeFortaleza() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Fortaleza" });
}

export const situacaoDe = (c: Controle | null | undefined): Situacao => c?.situacao ?? "internado";

/** Estado de um papel hoje (papéis de outro dia contam como pendentes). */
export function estadoDe(c: Controle | null | undefined, papel: PapelId, hoje: string) {
  if (!c || c.dia !== hoje) return { estado: "pendente" as Estado, texto: "" };
  const p = c.papeis?.[papel];
  return { estado: p?.estado ?? "pendente", texto: p?.texto ?? "" };
}

export function todosFinalizados(c: Controle | null | undefined, hoje: string) {
  return PAPEIS[situacaoDe(c)].every((p) => estadoDe(c, p, hoje).estado === "finalizado");
}

/** Aplica uma mudança localmente (mesma regra da função alcon_controle do banco). */
export function aplicarControle(
  c: Controle | null | undefined,
  hoje: string,
  mud: { situacao?: Situacao; papel?: PapelId; estado?: Estado; texto?: string }
): Controle {
  let n: Controle = c && c.dia === hoje ? { ...c, papeis: { ...(c.papeis ?? {}) } } : { situacao: situacaoDe(c), dia: hoje, papeis: {} };
  if (mud.situacao) n = { ...n, situacao: mud.situacao };
  if (mud.papel) {
    const papeis = { ...(n.papeis ?? {}) };
    if (!mud.estado || mud.estado === "pendente") delete papeis[mud.papel];
    else papeis[mud.papel] = { estado: mud.estado, texto: (mud.texto ?? "").slice(0, 60) };
    n = { ...n, papeis };
  }
  return n;
}
