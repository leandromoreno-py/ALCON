import Painel from "@/components/Painel";
import type { Paciente } from "@/lib/types";

// Página de demonstração: dados fictícios, nada é salvo. Útil para testar os documentos.
const FICTICIAS: [string, string, string, string | null][] = [
  ["101", "1234567/8", "Fulana de Tal", "2026-11-28"],
  ["102", "2345678/9", "Beltrana da Silva Souza", "2026-11-29"],
  ["103", "3456789/0", "Ciclana Pereira Lima", null],
  ["104A", "4567890/1", "Maria Exemplo dos Santos", "2026-11-30"],
];

export default function Demo() {
  const pacientes: Paciente[] = FICTICIAS.map(([leito, prontuario, nome, di]) => ({
    id: prontuario,
    leito,
    prontuario,
    nome,
    ativo: true,
    admitido_em: "2026-11-30T08:00:00-03:00",
    atualizado_em: "2026-11-30T08:00:00-03:00",
    data_internacao: di,
    alta_dados: null,
    alta_emitida_em: null,
  }));
  return <Painel pacientesIniciais={pacientes} erroInicial={null} usuario="demonstração" demo />;
}
