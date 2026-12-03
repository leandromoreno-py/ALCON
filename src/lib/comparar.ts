import type { LinhaPaciente } from "./types";

/** Nome para comparação: sem acentos, maiúsculo, espaços simples. */
export function normalizarNome(n: string) {
  return n
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Atual = { id: string; prontuario: string; nome: string; leito: string };

export type Comparacao<A extends Atual> = {
  /** Estão na lista atual e na nova: mantêm o cadastro (rascunho, evolução, papéis…) */
  permanecem: { linha: LinhaPaciente; atual: A; porNome: boolean }[];
  /** Só na lista nova: admissões */
  admissoes: LinhaPaciente[];
  /** Só na lista atual: alta (saem do quadro) */
  altas: A[];
};

/**
 * Compara a lista atual com a lista a importar.
 * A mesma paciente é reconhecida pelo prontuário; se o prontuário não bater,
 * pelo nome (sem acentos/maiúsculas), desde que o nome seja único.
 */
export function compararListas<A extends Atual>(atuais: A[], novas: LinhaPaciente[]): Comparacao<A> {
  const porPront = new Map(atuais.map((a) => [a.prontuario, a]));
  const contNome = new Map<string, number>();
  atuais.forEach((a) => contNome.set(normalizarNome(a.nome), (contNome.get(normalizarNome(a.nome)) ?? 0) + 1));
  const porNome = new Map(atuais.filter((a) => contNome.get(normalizarNome(a.nome)) === 1).map((a) => [normalizarNome(a.nome), a]));

  const usados = new Set<string>();
  const permanecem: Comparacao<A>["permanecem"] = [];
  const admissoes: LinhaPaciente[] = [];

  // 1º: prontuário
  const pendentes: LinhaPaciente[] = [];
  for (const l of novas) {
    const a = porPront.get(l.prontuario);
    if (a && !usados.has(a.id)) {
      usados.add(a.id);
      permanecem.push({ linha: l, atual: a, porNome: false });
    } else pendentes.push(l);
  }
  // 2º: nome
  for (const l of pendentes) {
    const a = porNome.get(normalizarNome(l.nome));
    if (a && !usados.has(a.id)) {
      usados.add(a.id);
      permanecem.push({ linha: l, atual: a, porNome: true });
    } else admissoes.push(l);
  }
  const altas = atuais.filter((a) => !usados.has(a.id));
  return { permanecem, admissoes, altas };
}
