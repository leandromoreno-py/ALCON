"use client";

import { useMemo, useRef, useState } from "react";
import Modal from "./Modal";
import { compararLeito, lerArquivoTexto, parsePacientes } from "@/lib/parsePacientes";
import { isoParaBr } from "@/lib/alta/regras";
import type { LinhaPaciente, Paciente } from "@/lib/types";
import { compararListas } from "@/lib/comparar";

type Props = {
  /** Pacientes que estão no quadro agora (lista atual) */
  atuais: Paciente[];
  aoFechar: () => void;
  aoConfirmar: (linhas: LinhaPaciente[], opcoes: { substituir: boolean }) => Promise<void>;
};

const EXEMPLO = `Leito\tNome\tProntuário\tInternação
2301A\tMARIA DA SILVA\t16111001\t24/11/2026
2301B\tRN MARIA DA SILVA\t16111002\t25/11/2026`;

export default function ModalImportacao({ atuais, aoFechar, aoConfirmar }: Props) {
  const [texto, setTexto] = useState("");
  const [origem, setOrigem] = useState<string | null>(null);
  // Padrão: a lista nova substitui a atual (quem não está nela recebe alta)
  const [substituir, setSubstituir] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const inputArquivo = useRef<HTMLInputElement>(null);

  const { pacientes: linhas, avisos } = useMemo(() => parsePacientes(texto), [texto]);
  const ordenadas = useMemo(() => [...linhas].sort((a, b) => compararLeito(a.leito, b.leito)), [linhas]);

  // Comparação lista atual × lista nova
  const cmp = useMemo(() => compararListas(atuais, linhas), [atuais, linhas]);
  const situacao = useMemo(() => {
    const m = new Map<string, "permanece" | "admissao">();
    cmp.permanecem.forEach((x) => m.set(x.linha.prontuario, "permanece"));
    cmp.admissoes.forEach((l) => m.set(l.prontuario, "admissao"));
    return m;
  }, [cmp]);
  const leitos = new Set(linhas.map((l) => l.leito)).size;
  const rns = linhas.filter((l) => /^RN\b/.test(l.nome)).length;

  async function carregarArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    setTexto(await lerArquivoTexto(arquivo));
    setOrigem(arquivo.name);
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="max-w-5xl"
      altura="h-[90vh]"
      semPadding
      titulo={
        <div>
          <h2 className="text-lg font-bold text-verde-950">Admitir pacientes</h2>
          <p className="text-sm text-slate-500">Cole a lista do sistema (Leito, Nome, Prontuário, Data de internação) ou carregue um .txt</p>
        </div>
      }
    >
      <div className="grid h-full lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* ===== Entrada ===== */}
        <div className="flex min-h-0 flex-col border-b border-slate-200 p-5 lg:border-r lg:border-b-0">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Lista {origem && <span className="normal-case tracking-normal text-verde-700">· {origem}</span>}
            </span>
            <div className="flex gap-1">
              {texto && (
                <button
                  onClick={() => {
                    setTexto("");
                    setOrigem(null);
                  }}
                  className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
                >
                  Limpar
                </button>
              )}
              <button
                onClick={() => inputArquivo.current?.click()}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-verde-800 hover:bg-verde-50"
              >
                Carregar .txt
              </button>
              <input ref={inputArquivo} type="file" accept=".txt,.tsv,.csv,text/plain" className="hidden" onChange={carregarArquivo} />
            </div>
          </div>
          <textarea
            autoFocus
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
              setOrigem(null);
            }}
            placeholder={`Cole aqui (Ctrl+V). Exemplo:\n\n${EXEMPLO}`}
            spellCheck={false}
            wrap="off"
            className="inp min-h-48 flex-1 resize-none font-mono text-[12.5px] leading-relaxed"
            style={{ tabSize: 12 }}
          />
          <p className="mt-2 text-xs text-slate-500">
            Aceita colunas separadas por TAB, “;”, “|” ou espaços, na ordem Leito, Nome, Prontuário, Internação (dd/mm/aaaa). Nome e prontuário podem vir trocados e a data é opcional.
            A lista nova é comparada com a atual: quem continua mantém tudo (rascunho, evolução, papéis), quem é novo é admitido e quem não veio recebe alta.
          </p>
        </div>

        {/* ===== Prévia ===== */}
        <div className="flex min-h-0 flex-col p-5">
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <Contador valor={linhas.length} rotulo="pacientes" forte />
            <Contador valor={leitos} rotulo="leitos" />
            <Contador valor={cmp.permanecem.length} rotulo="permanecem" />
            <Contador valor={cmp.admissoes.length} rotulo="admissões" cor="emerald" />
            {substituir && linhas.length > 0 && <Contador valor={cmp.altas.length} rotulo="altas" cor="red" />}
            {rns > 0 && <Contador valor={rns} rotulo="RN" cor="pink" />}
            {linhas.length > 0 && <Contador valor={linhas.filter((l) => l.data_internacao).length} rotulo="com data" />}
          </div>

          {avisos.length > 0 && (
            <ul className="mb-3 max-h-24 list-disc overflow-y-auto rounded-md bg-amber-50 py-2 pr-3 pl-7 text-xs text-amber-800">
              {avisos.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200">
            {linhas.length === 0 ? (
              <p className="flex h-full min-h-32 items-center justify-center px-6 text-center text-sm text-slate-400">
                A prévia aparece aqui assim que você colar a lista.
              </p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Leito</th>
                    <th className="px-3 py-2">Nome</th>
                    <th className="px-3 py-2">Prontuário</th>
                    <th className="px-3 py-2">Internação</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {ordenadas.map((l) => (
                    <tr key={l.prontuario} className="border-t border-slate-100">
                      <td className="px-3 py-1.5 font-semibold text-verde-800">{l.leito}</td>
                      <td className="px-3 py-1.5">{l.nome}</td>
                      <td className="px-3 py-1.5 font-mono text-slate-600">{l.prontuario}</td>
                      <td className="px-3 py-1.5 whitespace-nowrap text-slate-600">{isoParaBr(l.data_internacao) || <span className="text-slate-300">—</span>}</td>
                      <td className="px-3 py-1.5 text-right">
                        {situacao.get(l.prontuario) === "admissao" ? (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700">admissão</span>
                        ) : (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-500">permanece</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Altas: estavam na lista atual e não vieram na nova */}
          {substituir && linhas.length > 0 && cmp.altas.length > 0 && (
            <details className="mt-3 rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-sm">
              <summary className="cursor-pointer font-semibold text-red-800">
                {cmp.altas.length} alta(s): não estão na lista nova e sairão do quadro
              </summary>
              <ul className="mt-1.5 max-h-28 space-y-0.5 overflow-y-auto text-xs text-red-900">
                {[...cmp.altas]
                  .sort((a, b) => compararLeito(a.leito, b.leito))
                  .map((a) => (
                    <li key={a.id}>
                      <b>{a.leito}</b> · {a.nome}
                    </li>
                  ))}
              </ul>
            </details>
          )}

          <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={substituir} onChange={(e) => setSubstituir(e.target.checked)} className="mt-0.5 accent-verde-700" />
            <span>
              Dar alta a quem não está na lista nova <span className="text-slate-400">(desmarque só se estiver colando uma lista parcial)</span>
            </span>
          </label>

          <div className="mt-4 flex justify-end gap-2">
            <button onClick={aoFechar} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
              Cancelar
            </button>
            <button
              disabled={salvando || linhas.length === 0}
              onClick={async () => {
                setSalvando(true);
                await aoConfirmar(linhas, { substituir });
                setSalvando(false);
              }}
              className="rounded-lg bg-verde-900 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-verde-800 disabled:opacity-50"
            >
              {salvando
                ? "Atualizando…"
                : `Confirmar: ${cmp.admissoes.length} admissão(ões) · ${cmp.permanecem.length} permanecem${substituir ? ` · ${cmp.altas.length} alta(s)` : ""}`}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Contador({ valor, rotulo, forte, cor }: { valor: number; rotulo: string; forte?: boolean; cor?: "emerald" | "pink" | "red" }) {
  const estilo =
    cor === "red"
      ? "bg-red-50 text-red-700 ring-red-200"
      : cor === "emerald"
      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
      : cor === "pink"
        ? "bg-pink-50 text-pink-700 ring-pink-200"
        : forte
          ? "bg-verde-900 text-white ring-verde-900"
          : "bg-white text-slate-600 ring-slate-200";
  return (
    <span className={`rounded-full px-2.5 py-1 ring-1 ${estilo}`}>
      <b>{valor}</b> {rotulo}
    </span>
  );
}
