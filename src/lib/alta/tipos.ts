export type TipoInternacao = "parto_normal" | "parto_cesareo" | "abortamento" | "amiu";
export type Condicao = "alto_risco" | "has" | "dmg" | "dm2" | "sifilis";
export type FaixaHb = "maior11" | "entre9e11" | "menor9";
export type Planejamento =
  | "diu_humi"
  | "diu_ubs"
  | "implanon"
  | "laqueadura_realizada"
  | "laqueadura_interesse"
  | "injetavel_trimestral"
  | "injetavel_mensal"
  | "desogestrel";
export type Puerperio = "ubs" | "pne_humi";

/** Vias sugeridas (o campo aceita qualquer texto). */
export const VIAS = [
  "USO ORAL",
  "USO SUBCUTÂNEO",
  "USO INTRAMUSCULAR",
  "USO INTRAVENOSO",
  "USO INJETÁVEL",
  "USO TÓPICO",
  "USO VAGINAL",
  "USO RETAL",
  "USO OFTÁLMICO",
  "USO INALATÓRIO",
];

export type ItemReceita = {
  uid: string;
  /** Marca itens gerados pelas regras, para serem trocados quando a regra muda. */
  tag?: "ferro" | "analgesico" | "dimeticona" | "ibuprofeno";
  nome: string;
  quantidade: string;
  posologia: string;
};

export type FormAlta = {
  nome: string;
  prontuario: string;
  dataInternacao: string; // dd/mm/aaaa — também é a data de início do atestado/licença
  tipo: TipoInternacao | null;
  /** Só no parto normal: com ou sem rafia (com rafia gera as orientações de higiene) */
  rafia: "sem" | "com" | null;
  condicoes: Condicao[];
  hb: FaixaHb;
  alergiaDipirona: boolean;
  receita: ItemReceita[];
  /** Receituários extras: cada um com sua via e sua lista de medicamentos. */
  folhasParte: FolhaParte[];
  planejamento: Planejamento[];
  puerperio: Puerperio | null;
  /** Receituários livres: título (ex.: "USO ORAL") + texto. */
  livres: ReceituarioLivre[];
  /** Antibióticos: cada receituário sai em 2 vias */
  antibioticos: FolhaParte[];
  /** Receituário de controle especial (formulário FOR.GAS.795): 2 vias */
  controleEspecial: FolhaParte[];
  /** Orientações de alta – sinais de alarme (padrão: sim) */
  sinaisAlarme: boolean;
  /** Destaques curtos da paciente (ex.: HPP, DIU) */
  destaques: Destaque[];
  /** Evolução do dia (texto livre, só para editar e consultar) */
  evolucao: string;
};

export type Destaque = { uid: string; texto: string; cor: string };
export type FolhaParte = { uid: string; via: string; itens: ItemReceita[] };
export type ReceituarioLivre = { uid: string; titulo: string; texto: string };

export const ROTULOS = {
  tipo: {
    parto_normal: "Parto normal",
    parto_cesareo: "Parto cesáreo",
    abortamento: "Abortamento",
    amiu: "AMIU / Curetagem",
  } satisfies Record<TipoInternacao, string>,
  condicao: {
    alto_risco: "Alto risco",
    has: "HAS / síndrome hipertensiva",
    dmg: "Diabetes gestacional",
    dm2: "DM2",
    sifilis: "Sífilis",
  } satisfies Record<Condicao, string>,
  condicaoGera: {
    alto_risco: "Marcação no puerpério HUMI",
    has: "MRPA",
    dmg: "TOTG 75g",
    dm2: "Mapa de glicemia",
    sifilis: "Prescrição de penicilina",
  } satisfies Record<Condicao, string>,
  hb: {
    maior11: "Hb > 11 g/dL",
    entre9e11: "Hb 9–11 g/dL",
    menor9: "Hb < 9 g/dL",
  } satisfies Record<FaixaHb, string>,
  hbGera: {
    maior11: "Ferro profilático",
    entre9e11: "Ferro terapêutico",
    menor9: "Noripurum IV + ferro terapêutico",
  } satisfies Record<FaixaHb, string>,
  planejamento: {
    diu_humi: "DIU no HUMI",
    diu_ubs: "DIU na UBS",
    implanon: "Implanon",
    laqueadura_realizada: "Laqueadura — já realizou",
    laqueadura_interesse: "Laqueadura — tem interesse",
    injetavel_trimestral: "Injetável trimestral",
    injetavel_mensal: "Injetável mensal",
    desogestrel: "Desogestrel / minipílula",
  } satisfies Record<Planejamento, string>,
  puerperio: {
    ubs: "UBS de referência",
    pne_humi: "Retorno PNE-HUMI",
  } satisfies Record<Puerperio, string>,
};
