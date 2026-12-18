/**
 * Login unificado ALCON · CCG · CPN — paleta de cada app.
 * Os componentes de acesso usam só estilos próprios (sem Tailwind), então os mesmos
 * arquivos servem nos três apps: muda apenas o tema.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

/** Cliente de qualquer esquema (ALCON usa "public"; CCG e CPN, esquemas próprios). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ClienteSupabase = SupabaseClient<any, any, any>;

export type AppId = "alcon" | "ccg" | "cpn";

export type Tema = {
  app: AppId;
  nome: string;
  subtitulo: string;
  fundo: string; // tela atrás do cartão e barra lateral
  primaria: string; // botões principais
  destaque: string; // borda do item escolhido, links
  clara: string; // fundo do item escolhido, faixas de aviso
  clarissima: string; // fundos de apoio
  borda: string;
  texto: string;
  suave: string;
  titulo: string;
  /** Cores do ícone em ondas: fundo e as quatro faixas, de cima para baixo. */
  icone: [string, string, string, string, string];
};

export const TEMAS: Record<AppId, Tema> = {
  alcon: {
    app: "alcon",
    nome: "ALCON",
    subtitulo: "Alojamento conjunto · HU-UFMA",
    fundo: "#0F2A1D",
    primaria: "#0F2A1D",
    destaque: "#375534",
    clara: "#E3EED4",
    clarissima: "#F3F8EC",
    borda: "#C9D6CB",
    texto: "#33433A",
    suave: "#5B6B60",
    titulo: "#0F2A1D",
    icone: ["#53592F", "#F6FACB", "#86895D", "#252A00", "#BEC093"],
  },
  ccg: {
    app: "ccg",
    nome: "CCG",
    subtitulo: "Altas · HU-UFMA / HUMI",
    fundo: "#0E1B33",
    primaria: "#19508F",
    destaque: "#19508F",
    clara: "#E4EEF8",
    clarissima: "#F3F7FC",
    borda: "#C7D2E3",
    texto: "#2E3A4F",
    suave: "#56627A",
    titulo: "#0E1B33",
    icone: ["#19508F", "#E4EEF8", "#2181E8", "#0C1827", "#A3C9EE"],
  },
  cpn: {
    app: "cpn",
    nome: "CPN Controle",
    subtitulo: "Centro de Parto Normal",
    fundo: "#2A0A3D",
    primaria: "#2A0A3D",
    destaque: "#7A32A3",
    clara: "#F2E6F9",
    clarissima: "#FAF5FD",
    borda: "#E4C7F2",
    texto: "#44364C",
    suave: "#6A5A73",
    titulo: "#2A0A3D",
    icone: ["#7A32A3", "#FAF5FD", "#9548C2", "#2B1238", "#B681D9"],
  },
};

export const NOMES_APP: Record<AppId, string> = { alcon: "ALCON", ccg: "CCG", cpn: "CPN" };

export type Funcao = "Interno" | "R1" | "R2" | "R3" | "Staff";
export const FUNCOES: { id: Funcao; rotulo: string }[] = [
  { id: "Interno", rotulo: "Interno" },
  { id: "R1", rotulo: "Residente R1" },
  { id: "R2", rotulo: "Residente R2" },
  { id: "R3", rotulo: "Residente R3" },
  { id: "Staff", rotulo: "Staff" },
];

export type Perfil = {
  id: string;
  nome: string;
  funcao: Funcao;
  login: string;
  email: string;
  admin: boolean;
  bloqueado: boolean;
  revisado: boolean;
  criado_em: string;
  ultimo_acesso: string | null;
  apps: string[];
};

/** "R1 Fulana de Tal" — como as alterações ficam assinadas. */
export const assinatura = (p: Pick<Perfil, "funcao" | "nome">) => `${p.funcao} ${p.nome}`;
