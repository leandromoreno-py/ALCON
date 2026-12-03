/* ============================================================
 * E-Quali 2.0 turbo — formulários oficiais preenchidos a partir do quadro.
 * Cada formulário usa o modelo oficial como fundo (imagem) e escreve os
 * valores por cima, em coordenadas medidas no .docx (pontos, A4).
 * ============================================================ */

export type Orientacao = "retrato" | "paisagem";

/** Campos da paciente (preenchidos uma vez, valem para todos os documentos). */
export type CampoPaciente =
  | "nasc"
  | "cns"
  | "mae"
  | "responsavel"
  | "endereco"
  | "municipio"
  | "ibge"
  | "uf"
  | "cep"
  | "sexo"
  | "raca"
  | "etnia"
  | "clinica"
  | "procedimento";

export const ROTULO_PACIENTE: Record<CampoPaciente, string> = {
  nasc: "Data de nascimento",
  cns: "Cartão SUS (CNS)",
  mae: "Nome da mãe",
  responsavel: "Nome do responsável",
  endereco: "Endereço (rua, nº, bairro)",
  municipio: "Município de residência",
  ibge: "Cód. IBGE do município",
  uf: "UF",
  cep: "CEP",
  sexo: "Sexo",
  raca: "Raça/cor",
  etnia: "Etnia",
  clinica: "Clínica",
  procedimento: "Cirurgia / procedimento proposto",
};

/** Campo próprio de um documento (aba do documento). */
export type CampoDoc = {
  chave: string;
  rotulo: string;
  tipo?: "texto" | "longo" | "cid" | "doc" | "data";
  dica?: string;
  /** Lembrar neste aparelho (dados do médico) */
  lembrar?: boolean;
};

/** Um texto escrito sobre o formulário. Coordenadas em pt (canto superior esquerdo do texto). */
export type Marca = {
  /** chave do valor (ver valores()) */
  v: string;
  pag?: number;
  x: number;
  y: number;
  w?: number;
  h?: number;
  tam?: number;
  centro?: boolean;
  negrito?: boolean;
  /** "dd/mm/aaaa" escrito em 3 partes nas posições dadas */
  data?: [number, number, number];
  /** Largura de cada parte da data (centraliza na caixa) */
  dataW?: [number, number, number];
  /** dígitos em casas (x inicial, espaçamento, x máximo) */
  casas?: [number, number, number];
  /** escreve "X" se o valor for igual a este */
  marcaSe?: string;
};

export type Formulario = {
  id: string;
  codigo: string;
  titulo: string;
  curto: string;
  /** Fora de uso até chegar um modelo novo (não aparece como selecionável) */
  emAjuste?: boolean;
  categoria: "Cirurgia" | "Internação" | "Exames";
  orientacao: Orientacao;
  paginas: number;
  /** Campos da paciente que este documento usa */
  paciente: CampoPaciente[];
  /** Campos próprios do documento */
  campos: CampoDoc[];
  marcas: Marca[];
  busca: string;
};

export const FORMULARIOS: Formulario[] = [
  {
    id: "tcle",
    codigo: "FOR.GAS.1430",
    titulo: "TCLE – Cirurgia de laqueadura tubária",
    curto: "TCLE laqueadura",
    categoria: "Cirurgia",
    orientacao: "retrato",
    paginas: 2,
    paciente: ["nasc"],
    campos: [],
    busca: "tcle termo consentimento livre esclarecido laqueadura tubaria 1430",
    marcas: [
      { v: "nome", x: 103.5, y: 80.2, w: 450 },
      { v: "nasc", x: 85.5, y: 97.5, w: 210 },
      { v: "prontuario", x: 356, y: 97.5, w: 200 },
      { v: "nome", x: 64, y: 127.4, w: 415, centro: true, negrito: true },
    ],
  },
  {
    id: "pedido",
    codigo: "FOR.GAS.038",
    titulo: "Pedido de marcação de cirurgia",
    curto: "Pedido de cirurgia",
    categoria: "Cirurgia",
    orientacao: "retrato",
    paginas: 1,
    paciente: ["nasc", "procedimento"],
    campos: [{ chave: "especialidade", rotulo: "Especialidade", dica: "ex.: Ginecologia e Obstetrícia" }],
    busca: "pedido marcacao cirurgia 038",
    marcas: [
      { v: "nome", x: 104, y: 94.6, w: 328 },
      { v: "prontuario", x: 479, y: 94.6, w: 85 },
      { v: "nasc", x: 88, y: 133.3, w: 98 },
      { v: "idade", x: 216, y: 133.3, w: 132 },
      { v: "leito", x: 377, y: 133.3, w: 150 },
      { v: "especialidade", x: 86.6, y: 162.3, w: 262 },
      { v: "procedimento", x: 101, y: 191.3, w: 455 },
    ],
  },
  {
    id: "aviso",
    codigo: "FOR.GAS.516",
    titulo: "Aviso de cirurgia ginecológica",
    curto: "Aviso de cirurgia",
    categoria: "Cirurgia",
    orientacao: "paisagem",
    paginas: 1,
    paciente: ["nasc", "procedimento"],
    campos: [],
    busca: "aviso cirurgia ginecologica 516",
    marcas: [
      { v: "nome", x: 83, y: 83.2, w: 700, tam: 9.5 },
      { v: "prontuario", x: 60, y: 109.9, w: 300, tam: 9.5 },
      { v: "nasc", x: 419, y: 109.9, w: 200, tam: 9.5 },
      { v: "procedimento", x: 70, y: 226.6, w: 720, tam: 9.5 },
      { v: "hoje", x: 42, y: 248, w: 120, tam: 9.5 },
    ],
  },
  {
    id: "aih",
    codigo: "FOR.GAS.211",
    titulo: "Laudo AIH – autorização de internação hospitalar",
    curto: "AIH",
    categoria: "Internação",
    orientacao: "retrato",
    paginas: 1,
    paciente: ["cns", "nasc", "sexo", "raca", "etnia", "mae", "responsavel", "endereco", "municipio", "ibge", "uf", "cep", "clinica", "procedimento"],
    campos: [
      { chave: "sinais", rotulo: "20 – Principais sinais e sintomas clínicos", tipo: "longo" },
      { chave: "condicoes", rotulo: "21 – Condições que justificam a internação", tipo: "longo" },
      { chave: "resultados", rotulo: "22 – Principais resultados de provas diagnósticas", tipo: "longo" },
      { chave: "diagnostico", rotulo: "23 – Diagnóstico inicial" },
      { chave: "cid", rotulo: "24 – CID-10 principal", tipo: "cid" },
      { chave: "docTipo", rotulo: "31 – Documento do profissional", tipo: "doc", lembrar: true },
      { chave: "docNum", rotulo: "32 – Nº do documento (CNS/CPF)", lembrar: true },
      { chave: "medico", rotulo: "33 – Nome do profissional solicitante/assistente", lembrar: true },
      { chave: "dataSolic", rotulo: "34 – Data da solicitação", tipo: "data", dica: "em branco = hoje" },
    ],
    busca: "aih laudo autorizacao internacao hospitalar 211 cid",
    // Posições tiradas das caixas do modelo editável (FOR.GAS.211 – Laudo AIH editável.docx)
    marcas: [
      { v: "nome", x: 36, y: 166, w: 352, tam: 9 },
      { v: "prontuario", x: 401, y: 166, w: 156, tam: 9 },
      { v: "cns", x: 0, y: 199.5, tam: 9, casas: [43.2, 15.37, 273.8] },
      { v: "nasc", x: 0, y: 199, tam: 9, data: [283, 306, 333], dataW: [18, 22, 31] },
      { v: "sexo", x: 385.6, y: 199.8, w: 7.2, tam: 8, negrito: true, marcaSe: "M" },
      { v: "sexo", x: 412.3, y: 199.8, w: 7.2, tam: 8, negrito: true, marcaSe: "F" },
      { v: "raca", x: 438, y: 198, w: 58, tam: 8 },
      { v: "etnia", x: 502, y: 198, w: 58, tam: 8 },
      { v: "mae", x: 36, y: 228, w: 306, tam: 9 },
      { v: "responsavel", x: 36, y: 262, w: 306, tam: 9 },
      { v: "endereco", x: 36, y: 293, w: 528, tam: 9 },
      { v: "municipio", x: 36, y: 318, w: 231, tam: 9 },
      { v: "ibge", x: 279, y: 318, w: 119, tam: 9 },
      { v: "uf", x: 407, y: 318, w: 27, tam: 9 },
      { v: "cep", x: 444, y: 318, w: 116, tam: 9 },
      { v: "sinais", x: 36, y: 356, w: 528, h: 33, tam: 8.5 },
      { v: "condicoes", x: 36, y: 402, w: 528, h: 45, tam: 8.5 },
      { v: "resultados", x: 36, y: 460, w: 528, h: 46, tam: 8.5 },
      { v: "diagnostico", x: 36, y: 518, w: 207, tam: 9 },
      { v: "cidCodigo", x: 256, y: 518, w: 92, tam: 9, negrito: true },
      { v: "procedimento", x: 36, y: 556, w: 276, tam: 9 },
      { v: "clinica", x: 36, y: 582, w: 64, tam: 7.5 },
      { v: "docTipo", x: 242.5, y: 580.5, w: 17, tam: 9, negrito: true, marcaSe: "CNS" },
      { v: "docTipo", x: 283.5, y: 580.5, w: 16.5, tam: 9, negrito: true, marcaSe: "CPF" },
      { v: "docNum", x: 0, y: 584, tam: 8.5, casas: [331.4, 15.36, 561.8] },
      { v: "medico", x: 36, y: 607, w: 194, tam: 9 },
      { v: "dataSolic", x: 0, y: 609, tam: 9, data: [240, 266, 294], dataW: [22, 23, 34] },
    ],
  },
  {
    id: "requisicao",
    codigo: "FOR.GAS.059",
    titulo: "Requisição de exames de imagem",
    curto: "Requisição de imagem",
    categoria: "Exames",
    orientacao: "paisagem",
    paginas: 1,
    paciente: ["nasc", "cns", "clinica"],
    campos: [
      { chave: "dadosClinicos", rotulo: "Dados clínicos", tipo: "longo" },
      { chave: "exames", rotulo: "Exames solicitados", tipo: "longo" },
    ],
    busca: "requisicao exames imagem ultrassom usg raio x tomografia 059",
    marcas: [
      { v: "nome", x: 58, y: 110.9, w: 750, tam: 10.5 },
      { v: "nasc", x: 127, y: 156.5, w: 250, tam: 10.5 },
      { v: "prontuario", x: 87, y: 196.6, w: 300, tam: 10.5 },
      { v: "cns", x: 475, y: 196.6, w: 330, tam: 10.5 },
      { v: "clinica", x: 63, y: 236.8, w: 320, tam: 10.5 },
      { v: "leito", x: 448, y: 236.8, w: 300, tam: 10.5 },
      { v: "dadosClinicos", x: 27, y: 293, w: 785, h: 68, tam: 10 },
      { v: "exames", x: 27, y: 382, w: 785, h: 68, tam: 10 },
      { v: "hoje", x: 57, y: 454.8, w: 150, tam: 10.5 },
    ],
  },
];

export const FORM_POR_ID = Object.fromEntries(FORMULARIOS.map((f) => [f.id, f])) as Record<string, Formulario>;

/** Dados guardados na paciente (coluna dados_extras). */
/** Dados que vêm do quadro, mas podem ser corrigidos só para os documentos */
export type CampoQuadro = "nome" | "prontuario" | "leito" | "internacao" | "idade";

export type DadosExtras = {
  paciente?: Partial<Record<CampoPaciente | CampoQuadro, string>>;
  docs?: Record<string, Record<string, string>>;
};

export function idadeDe(nasc: string, ref = new Date()): string {
  const m = nasc.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return "";
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  let a = ref.getFullYear() - d.getFullYear();
  if (ref.getMonth() < d.getMonth() || (ref.getMonth() === d.getMonth() && ref.getDate() < d.getDate())) a--;
  return a >= 0 && a < 130 ? `${a} anos` : "";
}

export const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
