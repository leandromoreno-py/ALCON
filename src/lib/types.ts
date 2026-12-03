import type { Destaque, FormAlta } from "./alta/tipos";
import type { Controle } from "./controle";
import type { DadosExtras } from "./equali/formularios";

export type Paciente = {
  id: string;
  leito: string;
  prontuario: string;
  nome: string;
  ativo: boolean;
  admitido_em: string;
  atualizado_em: string;
  data_internacao: string | null; // aaaa-mm-dd
  /** Rascunho completo (formulário + edições das folhas). Só é carregado ao abrir a paciente. */
  alta_dados?: FormAlta | null;
  /** Indica se há rascunho salvo (vem na lista, sem trazer o rascunho inteiro). */
  tem_rascunho?: string | null;
  alta_emitida_em: string | null; // quando os documentos foram impressos
  /** Destaques curtos (vêm do rascunho; aparecem no quadro) */
  destaques?: Destaque[] | null;
  /** Dados extras para os documentos do E-Quali (Cartão SUS, nascimento, mãe…) */
  dados_extras?: DadosExtras | null;
  /** Situação (internado/alta) e estado dos papéis do dia */
  controle?: Controle | null;
};

export type LinhaPaciente = Pick<Paciente, "leito" | "prontuario" | "nome"> & {
  /** aaaa-mm-dd, quando a lista traz a data de internação */
  data_internacao?: string | null;
};

/** Colunas da lista (leve: não traz o rascunho, só se ele existe). */
export const COLUNAS_PACIENTE =
  "id, leito, prontuario, nome, ativo, admitido_em, atualizado_em, data_internacao, alta_emitida_em, controle, tem_rascunho:alta_dados->>prontuario, destaques:alta_dados->destaques, dados_extras";
