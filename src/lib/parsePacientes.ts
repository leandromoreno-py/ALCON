import type { LinhaPaciente } from "./types";

export type ResultadoParse = {
  pacientes: LinhaPaciente[];
  avisos: string[];
};

type Ordem = "leito-pront-nome" | "leito-nome-pront";

/**
 * Interpreta a lista colada ou enviada em .txt: Leito, Nome, Prontuário e (opcional) Data de internação,
 * ex.: "2301A	IVANA BORGES RABELO	16111001	24/11/2026".
 * Nome e prontuário podem vir em qualquer ordem; a data (dd/mm/aaaa) é reconhecida onde estiver.
 * - Separação por TAB (padrão ao copiar de planilhas/sistemas), ";", "|", "," ou espaços.
 * - A ordem vem do cabeçalho, quando houver; senão, a coluna só com números é o prontuário.
 * - Ignora linhas vazias e limpa sobras como ")" no prontuário.
 */
export function parsePacientes(texto: string): ResultadoParse {
  const avisos: string[] = [];
  const porProntuario = new Map<string, LinhaPaciente>();
  let ordemCabecalho: Ordem | null = null;

  const linhas = texto.replace(/^\uFEFF/, "").split(/\r?\n/);

  linhas.forEach((bruta, i) => {
    const linha = bruta.trim();
    if (!linha) return;
    const n = i + 1;

    // Cabeçalho: define a ordem das colunas
    if (/leito/i.test(linha) && (/pront/i.test(linha) || /nome/i.test(linha))) {
      const pPront = linha.search(/pront/i);
      const pNome = linha.search(/nome/i);
      if (pPront >= 0 && pNome >= 0) ordemCabecalho = pNome < pPront ? "leito-nome-pront" : "leito-pront-nome";
      return;
    }

    // Data de internação (dd/mm/aaaa, com hora opcional) sai da linha antes de separar as colunas
    let dataInternacao: string | null = null;
    const semData = linha.replace(/(^|[\s\t;|,])(\d{1,2})\/(\d{1,2})\/(\d{4})(\s+\d{1,2}:\d{2}(:\d{2})?)?(?=$|[\s\t;|,])/, (_t, ini, d, m, a) => {
      const dd = Number(d), mm = Number(m);
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) dataInternacao = `${a}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      return dataInternacao ? ini : _t;
    }).trim();

    const partes = dividir(semData, ordemCabecalho);
    if (!partes) {
      avisos.push(`Linha ${n} ignorada (esperado: Leito, Nome, Prontuário): "${linha}"`);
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
    porProntuario.set(prontuario, { leito, prontuario, nome: nome.toUpperCase(), data_internacao: dataInternacao });
  });

  return { pacientes: [...porProntuario.values()], avisos };
}

/** Prontuário: só números (com / . - opcionais), ex.: 16111001 ou 1234567/8 */
const pareceProntuario = (s: string) => /^\d[\d./-]*$/.test(limparProntuario(s)) && /\d{3,}/.test(s);

function limparProntuario(s: string) {
  return s.replace(/[^0-9A-Za-z./-]/g, "").replace(/[./-]+$/, "");
}

/** Devolve [leito, prontuário, nome]. */
function dividir(linha: string, ordem: Ordem | null): [string, string, string] | null {
  let leito: string, a: string, b: string;

  const sep = ["\t", ";", "|", ","].find((x) => linha.includes(x));
  if (sep) {
    const p = linha.split(sep).map(limpar).filter((x, i) => i === 0 || x !== "");
    if (p.length < 3) return null;
    leito = p[0];
    // Junta colunas extras no nome, mantendo o prontuário isolado
    if (pareceProntuario(p[p.length - 1]) && !pareceProntuario(p[1])) {
      a = p.slice(1, -1).join(" ");
      b = p[p.length - 1];
      return [leito, limparProntuario(b), limpar(a)];
    }
    a = p[1];
    b = p.slice(2).join(" ");
  } else {
    const t = linha.split(/\s+/);
    if (t.length < 3) return null;
    leito = t[0];
    if (pareceProntuario(t[t.length - 1]) && !pareceProntuario(t[1])) {
      return [leito, limparProntuario(t[t.length - 1]), limpar(t.slice(1, -1).join(" "))];
    }
    a = t[1];
    b = t.slice(2).join(" ");
  }

  // a = 2ª coluna, b = 3ª coluna
  const aEhPront = pareceProntuario(a);
  const bEhPront = pareceProntuario(b);
  if (aEhPront && !bEhPront) return [leito, limparProntuario(a), limpar(b)];
  if (bEhPront && !aEhPront) return [leito, limparProntuario(b), limpar(a)];
  return ordem === "leito-nome-pront"
    ? [leito, limparProntuario(b), limpar(a)]
    : [leito, limparProntuario(a), limpar(b)];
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
