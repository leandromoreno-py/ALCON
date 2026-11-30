import type { FormAlta } from "./alta/tipos";

export type Paciente = {
  id: string;
  leito: string;
  prontuario: string;
  nome: string;
  ativo: boolean;
  admitido_em: string;
  atualizado_em: string;
  data_internacao: string | null; // aaaa-mm-dd
  alta_dados: FormAlta | null; // último formulário de alta preenchido
  alta_emitida_em: string | null; // quando os documentos foram impressos
};

export type LinhaPaciente = Pick<Paciente, "leito" | "prontuario" | "nome"> & {
  /** aaaa-mm-dd, quando a lista traz a data de internação */
  data_internacao?: string | null;
};

export const COLUNAS_PACIENTE =
  "id, leito, prontuario, nome, ativo, admitido_em, atualizado_em, data_internacao, alta_dados, alta_emitida_em";
