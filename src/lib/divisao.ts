/* Divisão dos leitos entre os usuários (responsáveis). A divisão fica no LEITO. */
import type { CSSProperties } from "react";

export type Responsavel = { id: string; nome: string; cor: string };
/** leito → id do responsável */
export type Divisao = Record<string, string>;

export const CORES = [
  "#5B9BD5",
  "#4FC3A1",
  "#9C89E3",
  "#F06292",
  "#FBC02D",
  "#EF5350",
  "#26C6DA",
  "#AB47BC",
  "#8BC34A",
  "#FF8A65",
];

function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function misturar(hex: string, alvo: number, peso: number) {
  const [r, g, b] = rgb(hex);
  const m = (c: number) => Math.round(c * (1 - peso) + alvo * peso);
  return `rgb(${m(r)}, ${m(g)}, ${m(b)})`;
}

/** Estilo "claro": fundo suave, contorno na cor e texto num tom escuro da mesma cor. */
export function estiloCor(cor: string): CSSProperties {
  return {
    backgroundColor: misturar(cor, 255, 0.84),
    borderColor: cor,
    color: misturar(cor, 0, 0.45),
  };
}

export function iniciais(nome: string) {
  const p = nome.trim().split(/\s+/);
  return ((p[0]?.[0] ?? "") + (p.length > 1 ? p[p.length - 1][0] : (p[0]?.[1] ?? ""))).toUpperCase();
}

/** "2301A" → ["2301", "A"]; leitos sem letra ficam como quarto próprio. */
export function quartoDe(leito: string): [string, string] {
  const m = leito.match(/^(.*\d)\s*-?\s*([A-Za-z]{1,2})$/);
  return m ? [m[1], m[2].toUpperCase()] : [leito, ""];
}

export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome;
