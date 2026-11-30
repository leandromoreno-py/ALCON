import type { LinhaPaciente } from "./types";

export type ResultadoParse = {
  pacientes: LinhaPaciente[];
  avisos: string[];
};

/**
 * Lê o conteúdo de um .txt com 3 colunas: Leito, Prontuário, Nome.
 * Aceita separação por TAB, ";", "|" ou ",". Se não houver separador,
 * usa espaços: 1º termo = leito, 2º = prontuário, o resto = nome.
 * Ignora linhas vazias e uma linha de cabeçalho (ex.: "Leito  Prontuário  Nome").
 */
export function parsePacientes(texto: string): ResultadoParse {
  const avisos: string[] = [];
  const porProntuario = new Map<string, LinhaPaciente>();

  const linhas = texto.replace(/^﻿/, "").split(/\r?\n/);

  linhas.forEach((bruta, i) => {
    const linha = bruta.trim();
    if (!linha) return;
    const n = i + 1;

    if (/leito/i.test(linha) && /pront/i.test(linha)) return; // cabeçalho

    const partes = dividir(linha);
    if (!partes) {
      avisos.push(`Linha ${n} ignorada (esperado: Leito, Prontuário, Nome): "${linha}"`);
      return;
    }
    const [leito, prontuario, nome] = partes;
    if (!leito || !prontuario || !nome) {
      avisos.push(`Linha ${n} ignorada (coluna vazia): "${linha}"`);
      return;
    }
    if (porProntuario.has(prontuario)) {
      avisos.push(`Prontuário ${prontuario} repetido; vale a linha ${n}.`);
    }
    porProntuario.set(prontuario, { leito, prontuario, nome });
  });

  return { pacientes: [...porProntuario.values()], avisos };
}

function dividir(linha: string): [string, string, string] | null {
  for (const sep of ["\t", ";", "|", ","]) {
    if (linha.includes(sep)) {
      const p = linha.split(sep).map(limpar);
      if (p.length < 3) return null;
      // Se o nome tiver o separador no meio, junta o restante.
      return [p[0], p[1], limpar(p.slice(2).join(" "))];
    }
  }
  const tokens = linha.split(/\s+/);
  if (tokens.length < 3) return null;
  return [tokens[0], tokens[1], limpar(tokens.slice(2).join(" "))];
}

function limpar(s: string) {
  return s.replace(/^["']|["']$/g, "").replace(/\s+/g, " ").trim();
}

/** Lê o arquivo aceitando UTF-8 ou Windows-1252 (comum em sistemas hospitalares). */
export async function lerArquivoTexto(arquivo: File): Promise<string> {
  const buf = await arquivo.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

/** Ordena leitos de forma natural (2 antes de 10; "UTI-3" junto de "UTI-4"). */
export function compararLeito(a: string, b: string) {
  return a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });
}
