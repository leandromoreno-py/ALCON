import { arquivo } from "@/lib/caminho";

// Cabeçalho e rodapé impressos em todos os documentos. Altere aqui se mudar de serviço.
export const INSTITUICAO = {
  nome: "HOSPITAL UNIVERSITÁRIO HUUFMA",
  endereco: "Rua Barão de Itapary, 227. CEP 65020-70. Tel: 21091000. CNES: 2726653",
  cidade: "SÃO LUÍS/MA",
  logos: [
    { src: arquivo("/instituicao/ufma-hospital.png"), alt: "UFMA · Hospital Universitário", altura: 42 },
    { src: arquivo("/instituicao/ebserh.png"), alt: "EBSERH", altura: 30 },
    { src: arquivo("/instituicao/sus.png"), alt: "SUS", altura: 37 },
  ],
};
