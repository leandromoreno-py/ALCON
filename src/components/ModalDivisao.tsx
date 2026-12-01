"use client";

import { useMemo, useState } from "react";
import Modal from "./Modal";
import { compararLeito } from "@/lib/parsePacientes";
import { CORES, estiloCor, iniciais, quartoDe, type Divisao, type Responsavel } from "@/lib/divisao";

type Props = {
  /** Leitos ocupados agora (com indicação de RN no leito) */
  leitos: { leito: string; rn: boolean }[];
  responsaveis: Responsavel[];
  divisao: Divisao;
  aoFechar: () => void;
  aoAdicionar: (nome: string, cor: string) => Promise<Responsavel | null>;
  aoRemover: (id: string) => Promise<void>;
  aoAtribuir: (leitos: string[], responsavelId: string | null) => Promise<void>;
  aoLimpar: () => Promise<void>;
};

const APAGAR = "__apagar__";

export default function ModalDivisao({ leitos, responsaveis, divisao, aoFechar, aoAdicionar, aoRemover, aoAtribuir, aoLimpar }: Props) {
  const usadas = new Set(responsaveis.map((r) => r.cor));
  const [nome, setNome] = useState("");
  const [cor, setCor] = useState(() => CORES.find((c) => !usadas.has(c)) ?? CORES[0]);
  const [pincel, setPincel] = useState<string | null>(responsaveis[0]?.id ?? null);
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [limpando, setLimpando] = useState(false);

  const porId = useMemo(() => new Map(responsaveis.map((r) => [r.id, r])), [responsaveis]);

  // Agrupa por quarto: 2301 → [A, B]
  const quartos = useMemo(() => {
    const mapa = new Map<string, { leito: string; letra: string; rn: boolean }[]>();
    [...leitos]
      .sort((a, b) => compararLeito(a.leito, b.leito))
      .forEach((l) => {
        const [q, letra] = quartoDe(l.leito);
        if (!mapa.has(q)) mapa.set(q, []);
        mapa.get(q)!.push({ ...l, letra: letra || l.leito });
      });
    return [...mapa.entries()];
  }, [leitos]);

  const contagem = (id: string) => leitos.filter((l) => divisao[l.leito] === id).length;
  const semResp = leitos.filter((l) => !porId.has(divisao[l.leito] ?? "")).length;
  const ativo = pincel && pincel !== APAGAR ? porId.get(pincel) : null;

  function clicarLeito(leito: string) {
    if (!pincel) return;
    if (pincel === APAGAR || divisao[leito] === pincel) void aoAtribuir([leito], null);
    else void aoAtribuir([leito], pincel);
  }

  function clicarQuarto(lista: { leito: string }[]) {
    if (!pincel) return;
    const ls = lista.map((l) => l.leito);
    const todosMeus = ls.every((l) => divisao[l] === pincel);
    void aoAtribuir(ls, pincel === APAGAR || todosMeus ? null : pincel);
  }

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const n = nome.trim();
    if (!n) return;
    const novo = await aoAdicionar(n, cor);
    if (novo) {
      setPincel(novo.id);
      setNome("");
      const novasUsadas = new Set([...usadas, cor]);
      setCor(CORES.find((c) => !novasUsadas.has(c)) ?? CORES[0]);
    }
  }

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="max-w-4xl"
      altura="h-[90vh]"
      semPadding
      titulo={
        <div>
          <h2 className="text-lg font-bold text-verde-950">Divisão dos leitos</h2>
          <p className="text-sm text-slate-500">{leitos.length} leitos ocupados · escolha um responsável e clique nos leitos dele</p>
        </div>
      }
    >
      <div className="flex h-full flex-col">
        {/* ===== Usuários ===== */}
        <div className="border-b border-slate-200 bg-verde-50 px-6 py-4">
          <form onSubmit={adicionar} className="mb-3 flex flex-wrap items-center gap-3">
            <input
              className="inp w-56"
              placeholder="Nome (ex.: Leandro)"
              maxLength={40}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
            />
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Cor">
              {CORES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={cor === c}
                  title={usadas.has(c) ? "Cor já usada" : c}
                  onClick={() => setCor(c)}
                  className={`h-6 w-6 rounded-full border-2 border-white ${cor === c ? "ring-2 ring-verde-950" : "ring-1 ring-slate-300"} ${usadas.has(c) && cor !== c ? "opacity-40" : ""}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <button type="submit" disabled={!nome.trim()} className="rounded-lg bg-verde-900 px-3 py-2 text-sm font-semibold text-white hover:bg-verde-800 disabled:opacity-40">
              + Adicionar
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {responsaveis.map((r) => (
              <div
                key={r.id}
                className={`inline-flex items-center gap-2 rounded-xl border bg-white py-1 pr-2 pl-1 text-sm font-semibold ${
                  pincel === r.id ? "border-2 border-verde-950 shadow-[0_0_0_3px_#E3EED4]" : "border-slate-200"
                }`}
              >
                <button type="button" onClick={() => setPincel(r.id)} className="inline-flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] font-extrabold" style={estiloCor(r.cor)}>
                    {iniciais(r.nome)}
                  </span>
                  {r.nome}
                  <span className="text-xs font-medium text-slate-500">{contagem(r.id)}</span>
                </button>
                {removendo === r.id ? (
                  <span className="flex items-center gap-1 text-xs">
                    <button type="button" onClick={() => setRemovendo(null)} className="rounded px-1 text-slate-500 hover:bg-slate-100">
                      não
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await aoRemover(r.id);
                        setRemovendo(null);
                        if (pincel === r.id) setPincel(null);
                      }}
                      className="rounded bg-red-600 px-1.5 text-white"
                    >
                      remover
                    </button>
                  </span>
                ) : (
                  <button type="button" title="Remover usuário (os leitos dele ficam sem responsável)" onClick={() => setRemovendo(r.id)} className="px-0.5 text-slate-400 hover:text-red-600">
                    ✕
                  </button>
                )}
              </div>
            ))}
            {responsaveis.length > 0 && (
              <button
                type="button"
                onClick={() => setPincel(APAGAR)}
                className={`inline-flex items-center gap-2 rounded-xl border border-dashed bg-white py-1 pr-3 pl-1 text-sm font-semibold ${
                  pincel === APAGAR ? "border-2 border-solid border-verde-950" : "border-slate-300"
                }`}
              >
                <span className="h-6 w-6 rounded-full border-[1.5px] border-dashed border-slate-400" />
                Apagar (sem responsável)
              </button>
            )}
          </div>

          <p className="mt-2.5 text-xs text-verde-800">
            {responsaveis.length === 0
              ? "Cadastre o primeiro usuário: digite o nome, escolha uma cor e clique em Adicionar."
              : ativo
                ? `✎ Selecionado: ${ativo.nome} — clique nos leitos (ou no número do quarto para pegar o quarto inteiro). Clicar de novo num leito de ${ativo.nome} o libera.`
                : pincel === APAGAR
                  ? "✎ Clique nos leitos para deixá-los sem responsável."
                  : "Clique num usuário para escolher de quem são os leitos."}
          </p>
        </div>

        {/* ===== Leitos (quadradinhos) ===== */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {leitos.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Nenhum leito ocupado no momento.</p>
          ) : (
            <div className="columns-1 gap-8 sm:columns-2 lg:columns-3">
              {quartos.map(([q, lista]) => (
                <div key={q} className="mb-2 flex break-inside-avoid items-center gap-2">
                  <button
                    type="button"
                    onClick={() => clicarQuarto(lista)}
                    disabled={!pincel}
                    title="Atribuir o quarto inteiro"
                    className="w-12 shrink-0 rounded text-left text-xs font-bold text-slate-400 hover:text-verde-800 disabled:hover:text-slate-400"
                  >
                    {q}
                  </button>
                  {lista.map((l) => {
                    const r = porId.get(divisao[l.leito] ?? "");
                    return (
                      <button
                        key={l.leito}
                        type="button"
                        onClick={() => clicarLeito(l.leito)}
                        disabled={!pincel}
                        title={`${l.leito} · ${r ? r.nome : "sem responsável"}`}
                        className={`inline-flex h-10 w-12 flex-col items-center justify-center rounded-lg text-xs leading-none font-extrabold transition hover:scale-105 disabled:hover:scale-100 ${
                          r ? "border-2" : "border-[1.5px] border-dashed border-slate-400 bg-white text-slate-500"
                        }`}
                        style={r ? estiloCor(r.cor) : undefined}
                      >
                        {l.letra}
                        {l.rn && <span className="mt-0.5 text-[8.5px] font-bold">+RN</span>}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ===== Rodapé ===== */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-6 py-3 text-sm text-slate-600">
          <span>
            {responsaveis.map((r) => `${r.nome} ${contagem(r.id)}`).join(" · ")}
            {responsaveis.length > 0 && " · "}
            <b>{semResp} sem responsável</b>
          </span>
          <span className="flex items-center gap-2">
            {limpando ? (
              <>
                <span className="text-red-800">Apagar toda a divisão?</span>
                <button onClick={() => setLimpando(false)} className="rounded-lg px-3 py-1.5 hover:bg-slate-100">
                  Cancelar
                </button>
                <button
                  onClick={async () => {
                    await aoLimpar();
                    setLimpando(false);
                  }}
                  className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
                >
                  Sim, limpar
                </button>
              </>
            ) : (
              <button
                onClick={() => setLimpando(true)}
                disabled={Object.keys(divisao).length === 0}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium hover:bg-slate-50 disabled:opacity-40"
              >
                Limpar divisão
              </button>
            )}
            <button onClick={aoFechar} className="rounded-lg bg-verde-900 px-4 py-1.5 font-semibold text-white hover:bg-verde-800">
              Concluir
            </button>
          </span>
        </div>
      </div>
    </Modal>
  );
}
