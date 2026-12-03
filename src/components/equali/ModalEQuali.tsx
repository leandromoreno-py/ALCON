"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from "react";
import Modal from "../Modal";
import { FolhaEQuali } from "./FolhaEQuali";
import { arquivo } from "@/lib/caminho";
import { compararLeito } from "@/lib/parsePacientes";
import { hoje, isoParaBr, normalizarData } from "@/lib/alta/regras";
import {
  FORMULARIOS,
  FORM_POR_ID,
  ROTULO_PACIENTE,
  idadeDe,
  semAcento,
  type CampoDoc,
  type CampoPaciente,
  type CampoQuadro,
  type DadosExtras,
  type Formulario,
} from "@/lib/equali/formularios";
import type { Paciente } from "@/lib/types";

type Props = {
  pacientes: Paciente[];
  aoFechar: () => void;
  /** Guarda os dados extras na paciente (apagados quando ela sai do quadro) */
  aoSalvar: (p: Paciente, extras: DadosExtras) => Promise<void>;
  celular?: boolean;
};

type Passo = 1 | 2 | 3 | 4;
const CATEGORIAS = ["Todos", "Cirurgia", "Internação", "Exames"] as const;
const RACAS = ["Branca", "Preta", "Parda", "Amarela", "Indígena"];
const MEDICO_KEY = "alcon-medico";

function lerMedico(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(MEDICO_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export default function ModalEQuali({ pacientes, aoFechar, aoSalvar, celular }: Props) {
  const [passo, setPasso] = useState<Passo>(1);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState<(typeof CATEGORIAS)[number]>("Todos");
  const [selecionados, setSelecionados] = useState<string[]>([]);
  const [buscaPac, setBuscaPac] = useState("");
  const [pacId, setPacId] = useState<string | null>(null);
  const [extras, setExtras] = useState<DadosExtras>({});
  const [aba, setAba] = useState<string>("paciente");
  const [ocultas, setOcultas] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<"" | "salvando" | "salvo" | "erro">("");
  const previewRef = useRef<HTMLDivElement>(null);

  const paciente = pacientes.find((p) => p.id === pacId) ?? null;
  const forms = selecionados.map((id) => FORM_POR_ID[id]).filter(Boolean);

  /* ---------- Passo 1: documentos ---------- */
  const casa = (f: Formulario) => {
    const q = semAcento(busca.trim());
    const okBusca = !q || q.split(/\s+/).every((t) => semAcento(`${f.titulo} ${f.codigo} ${f.busca}`).includes(t));
    return okBusca && (categoria === "Todos" || f.categoria === categoria);
  };
  const alternarDoc = (id: string) => {
    if (FORM_POR_ID[id]?.emAjuste) return;
    setSelecionados((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  /* ---------- Passo 2: paciente ---------- */
  const listaPac = useMemo(() => {
    const q = semAcento(buscaPac.trim());
    return [...pacientes]
      .filter((p) => !q || semAcento(`${p.nome} ${p.leito} ${p.prontuario}`).includes(q))
      .sort((a, b) => compararLeito(a.leito, b.leito));
  }, [pacientes, buscaPac]);

  function escolherPaciente(p: Paciente) {
    setPacId(p.id);
    const salvo = (p.dados_extras ?? {}) as DadosExtras;
    // Dados do médico lembrados neste aparelho entram quando a AIH ainda não os tem
    const medico = lerMedico();
    const docs = { ...(salvo.docs ?? {}) };
    docs.aih = { ...medico, ...(docs.aih ?? {}) };
    setExtras({ paciente: { sexo: "F", ...(salvo.paciente ?? {}) }, docs });
  }

  /* ---------- Salvamento automático dos dados extras ---------- */
  const primeira = useRef(true);
  useEffect(() => {
    if (!paciente) return;
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    const t = setTimeout(async () => {
      setStatus("salvando");
      try {
        await aoSalvar(paciente, extras);
        setStatus("salvo");
      } catch {
        setStatus("erro");
      }
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extras]);

  const desfazer = (k: CampoQuadro) =>
    setExtras((e) => {
      const pac = { ...(e.paciente ?? {}) };
      delete pac[k];
      return { ...e, paciente: pac };
    });
  const setPac = (k: CampoPaciente | CampoQuadro, v: string) => setExtras((e) => ({ ...e, paciente: { ...(e.paciente ?? {}), [k]: v } }));
  const setDoc = (doc: string, c: CampoDoc, v: string) => {
    if (c.lembrar) {
      try {
        localStorage.setItem(MEDICO_KEY, JSON.stringify({ ...lerMedico(), [c.chave]: v }));
      } catch {}
    }
    setExtras((e) => ({ ...e, docs: { ...(e.docs ?? {}), [doc]: { ...(e.docs?.[doc] ?? {}), [c.chave]: v } } }));
  };

  /** Campos da paciente pedidos pelos documentos escolhidos (sem repetir, na ordem dos rótulos). */
  const camposPaciente = useMemo(() => {
    const s = new Set<CampoPaciente>();
    forms.forEach((f) => f.paciente.forEach((c) => s.add(c)));
    return (Object.keys(ROTULO_PACIENTE) as CampoPaciente[]).filter((c) => s.has(c));
  }, [forms]);

  /** Valores escritos em cada formulário. */
  function valores(f: Formulario): Record<string, string> {
    const pp = extras.paciente ?? {};
    const dd = extras.docs?.[f.id] ?? {};
    const v: Record<string, string> = {
      nome: paciente?.nome ?? "",
      prontuario: paciente?.prontuario ?? "",
      leito: paciente?.leito ?? "",
      internacao: isoParaBr(paciente?.data_internacao),
      hoje: hoje(),
      idade: idadeDe(pp.nasc ?? ""),
      ...pp,
      ...dd,
    };
    v.cidCodigo = (dd.cid ?? "").split(/\s/)[0] ?? "";
    if (f.id === "aih" && !dd.dataSolic) v.dataSolic = hoje();
    return v;
  }

  /* ---------- Passo 4: impressão ---------- */
  const paginas = forms.flatMap((f) => Array.from({ length: f.paginas }, (_, i) => ({ f, i, chave: `${f.id}-${i}` })));
  const noPdf = paginas.filter((p) => !ocultas.has(p.chave)).length;

  function imprimir() {
    const origem = previewRef.current;
    if (!origem || noPdf === 0) return;
    let area = document.getElementById("area-impressao");
    if (!area) {
      area = document.createElement("div");
      area.id = "area-impressao";
      document.body.appendChild(area);
    }
    area.innerHTML = [...origem.querySelectorAll<HTMLElement>(".eq-item:not(.oculta) .eq-pg")].map((el) => el.outerHTML).join("");
    window.print();
  }

  const podeAvancar = passo === 1 ? selecionados.length > 0 : passo === 2 ? !!paciente : true;

  const titulo = (
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-lg font-bold text-verde-950">E-Quali</h2>
      <span className="rounded-md bg-gradient-to-r from-amber-400 to-orange-400 px-2 py-0.5 text-[11px] font-extrabold text-verde-950">2.0 turbo</span>
      {paciente && passo > 2 && (
        <span className="text-sm text-slate-600">
          <b className="uppercase text-verde-950">{paciente.nome}</b> · {paciente.leito} · Pront. {paciente.prontuario}
          {status && (
            <span className={`ml-2 text-xs ${status === "erro" ? "text-red-700" : "text-verde-700"}`}>
              {status === "salvando" ? "Salvando…" : status === "salvo" ? "✓ Dados salvos" : "⚠ Erro ao salvar"}
            </span>
          )}
        </span>
      )}
      <div className="ml-auto flex overflow-hidden rounded-lg border border-slate-200 text-sm">
        {(
          [
            [1, `Documentos (${selecionados.length})`],
            [2, "Paciente"],
            [3, "Preencher"],
            [4, "Imprimir"],
          ] as [Passo, string][]
        ).map(([n, r]) => (
          <button
            key={n}
            onClick={() => (n <= 2 || (selecionados.length && paciente) ? setPasso(n) : undefined)}
            className={`whitespace-nowrap ${celular ? "px-2 py-1 text-xs" : "px-3 py-1.5"} ${
              passo === n ? "bg-verde-900 text-white" : passo > n ? "font-semibold text-verde-800" : "text-slate-500"
            }`}
          >
            {passo > n ? `${n} ✓` : celular ? `${n}` : `${n} · ${r}`}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <Modal aberto aoFechar={aoFechar} titulo={titulo} largura="max-w-[1320px]" altura="h-[94vh]" semPadding>
      <div className="flex h-full flex-col">
        <div className="min-h-0 flex-1">
          {/* =============== 1 · DOCUMENTOS =============== */}
          {passo === 1 && (
            <div className={`grid h-full ${celular ? "grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_290px]"}`}>
              <div className="flex min-h-0 flex-col">
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-verde-50 px-5 py-3">
                  <input
                    autoFocus
                    className="inp min-w-48 flex-1 !py-2"
                    placeholder="🔎 Buscar documento (nome ou código: laq, AIH, 038…)"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                  />
                  {CATEGORIAS.map((c) => (
                    <button
                      key={c}
                      onClick={() => setCategoria(c)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                        categoria === c ? "border-verde-800 bg-verde-800 text-white" : "border-verde-300 bg-white text-verde-800"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
                <div className={`grid flex-1 content-start gap-4 overflow-y-auto p-5 ${celular ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"}`}>
                  {FORMULARIOS.map((f) => {
                    const sel = selecionados.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        onClick={() => alternarDoc(f.id)}
                        disabled={f.emAjuste}
                        title={f.emAjuste ? "Em ajuste: aguardando o modelo novo" : undefined}
                        className={`relative rounded-xl border bg-white p-2 text-left transition disabled:cursor-not-allowed disabled:grayscale disabled:opacity-50 ${
                          sel ? "border-2 border-verde-800 shadow-[0_0_0_3px_#E3EED4]" : "border-slate-200 hover:border-verde-600"
                        } ${casa(f) ? "" : "opacity-35"}`}
                      >
                        <span className="absolute top-3 left-3 z-10 rounded bg-verde-950 px-1.5 text-[10px] font-bold text-verde-100">{f.codigo}</span>
                        <span
                          className={`absolute top-3 right-3 z-10 flex h-5 w-5 items-center justify-center rounded-md border-2 text-xs font-black text-white ${
                            sel ? "border-verde-800 bg-verde-800" : "border-verde-300 bg-white"
                          }`}
                        >
                          {sel ? "✓" : ""}
                        </span>
                        <span className="flex h-40 items-center justify-center overflow-hidden rounded-lg bg-slate-100">
                          <img src={arquivo(`/equali/fundos/${f.id}-1.png`)} alt="" className="max-h-40 max-w-full shadow" />
                        </span>
                        <b className="mt-2 block text-[13px] leading-tight text-verde-950">{f.titulo}</b>
                        <small className="text-[11px] font-bold text-verde-600">
                          {f.paginas} página{f.paginas > 1 ? "s" : ""}
                          {f.orientacao === "paisagem" ? " · paisagem" : ""}
                        </small>
                        {f.emAjuste && (
                          <span className="mt-1 block rounded bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-bold text-amber-800">Em ajuste — aguardando modelo novo</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <aside className={`flex flex-col border-slate-200 bg-verde-50 p-4 ${celular ? "border-t" : "border-t lg:border-t-0 lg:border-l"}`}>
                <p className="mb-2 text-[11px] font-extrabold tracking-wider text-verde-700 uppercase">Selecionados ({selecionados.length})</p>
                <ol className={`space-y-1.5 ${celular ? "" : "flex-1 overflow-y-auto"}`}>
                  {forms.map((f, i) => (
                    <li key={f.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-verde-100 text-[10px] font-bold">{i + 1}</span>
                      {f.curto}
                      <button onClick={() => alternarDoc(f.id)} className="ml-auto text-slate-400 hover:text-red-600">
                        ✕
                      </button>
                    </li>
                  ))}
                  {forms.length === 0 && <li className="text-xs text-slate-500">Clique nos documentos para selecionar.</li>}
                </ol>
                <button
                  disabled={!podeAvancar}
                  onClick={() => setPasso(2)}
                  className="mt-3 rounded-lg bg-verde-900 py-2.5 font-semibold text-white hover:bg-verde-800 disabled:opacity-40"
                >
                  Próximo: paciente →
                </button>
              </aside>
            </div>
          )}

          {/* =============== 2 · PACIENTE =============== */}
          {passo === 2 && (
            <div className="flex h-full flex-col">
              <div className="border-b border-slate-200 bg-verde-50 px-5 py-3">
                <input
                  autoFocus
                  className="inp !py-2"
                  placeholder="🔎 Buscar paciente pelo nome, leito ou prontuário"
                  value={buscaPac}
                  onChange={(e) => setBuscaPac(e.target.value)}
                />
              </div>
              <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 py-3">
                {listaPac.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Nenhuma paciente no quadro com esse nome.</p>}
                {listaPac.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => escolherPaciente(p)}
                    onDoubleClick={() => {
                      escolherPaciente(p);
                      setPasso(3);
                    }}
                    className={`grid w-full grid-cols-[64px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border px-3 py-2 text-left ${
                      pacId === p.id ? "border-2 border-verde-800 bg-verde-50" : "border-transparent hover:bg-slate-50"
                    }`}
                  >
                    <span className="flex h-9 items-center justify-center rounded-lg border-2 border-verde-300 bg-verde-50 text-sm font-extrabold text-verde-800">{p.leito}</span>
                    <span className="min-w-0">
                      <b className="block truncate text-sm uppercase text-verde-950">{p.nome}</b>
                      <small className="text-xs text-slate-500">
                        Pront. {p.prontuario}
                        {p.data_internacao ? ` · int. ${isoParaBr(p.data_internacao)}` : ""}
                        {p.dados_extras?.paciente?.cns ? " · dados extras salvos" : ""}
                      </small>
                    </span>
                    <span className={`text-lg ${pacId === p.id ? "text-verde-800" : "text-slate-300"}`}>{pacId === p.id ? "●" : "○"}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-slate-200 bg-verde-50 px-5 py-3 text-sm">
                <span className="text-slate-600">
                  Do quadro entram automaticamente: <b>Nome · Prontuário · Leito · Internação</b>
                </span>
                <button
                  disabled={!paciente}
                  onClick={() => setPasso(3)}
                  className="rounded-lg bg-verde-900 px-4 py-2 font-semibold text-white hover:bg-verde-800 disabled:opacity-40"
                >
                  Próximo: preencher →
                </button>
              </div>
            </div>
          )}

          {/* =============== 3 · PREENCHER =============== */}
          {passo === 3 && paciente && (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-[#fafcf7] px-4 py-2.5">
                {[{ id: "paciente", curto: "Dados da paciente" }, ...forms].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setAba(f.id)}
                    className={`rounded-lg border px-3 py-1.5 text-[13px] font-semibold ${
                      aba === f.id ? "border-verde-950 bg-verde-950 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {f.curto}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                {aba === "paciente" ? (
                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    <Grupo>Do quadro</Grupo>
                    {(
                      [
                        ["nome", "Nome do paciente", paciente.nome],
                        ["prontuario", "Prontuário", paciente.prontuario],
                        ["leito", "Leito", paciente.leito],
                        ["internacao", "Data da internação", isoParaBr(paciente.data_internacao)],
                      ] as [CampoQuadro, string, string][]
                    ).map(([k, r, orig]) => (
                      <Auto key={k} rotulo={r} original={orig} editado={extras.paciente?.[k]} aoMudar={(v) => setPac(k, v)} aoDesfazer={() => desfazer(k)} />
                    ))}
                    {camposPaciente.length > 0 && <Grupo>Pedidos pelos documentos escolhidos</Grupo>}
                    {camposPaciente.map((c) => (
                      <CampoPac key={c} campo={c} valor={extras.paciente?.[c] ?? ""} aoMudar={(v) => setPac(c, v)} />
                    ))}
                    {camposPaciente.includes("nasc") && (
                      <Auto
                        rotulo="Idade"
                        selo="CALCULADA"
                        original={idadeDe(extras.paciente?.nasc ?? "")}
                        editado={extras.paciente?.idade}
                        aoMudar={(v) => setPac("idade", v)}
                        aoDesfazer={() => desfazer("idade")}
                      />
                    )}
                  </div>
                ) : (
                  (() => {
                    const f = FORM_POR_ID[aba];
                    if (!f) return null;
                    if (f.campos.length === 0)
                      return <p className="py-6 text-sm text-slate-500">Este documento usa só os dados da paciente — nada mais a preencher.</p>;
                    return (
                      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                        {f.campos.map((c) => (
                          <CampoDocView key={c.chave} campo={c} valor={extras.docs?.[f.id]?.[c.chave] ?? ""} aoMudar={(v) => setDoc(f.id, c, v)} />
                        ))}
                      </div>
                    );
                  })()
                )}
              </div>
              <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-verde-50 px-5 py-3">
                <span className="mr-auto text-xs text-slate-500">Os dados ficam salvos na paciente enquanto ela estiver no quadro.</span>
                <button onClick={() => setPasso(4)} className="rounded-lg bg-verde-900 px-4 py-2 text-sm font-semibold text-white hover:bg-verde-800">
                  Pré-visualizar e imprimir →
                </button>
              </div>
            </div>
          )}

          {/* =============== 4 · IMPRIMIR =============== */}
          {passo === 4 && paciente && (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-5 py-3">
                <button onClick={() => setPasso(3)} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
                  ← Voltar ao preenchimento
                </button>
                <span className="ml-auto text-sm text-slate-600">
                  <b className="text-verde-950">{noPdf}</b> de {paginas.length} página(s) no PDF ·
                  <button onClick={() => setOcultas(new Set())} className="mx-1 rounded px-1.5 font-bold text-verde-700 hover:bg-verde-50">
                    todas
                  </button>
                  /
                  <button onClick={() => setOcultas(new Set(paginas.map((p) => p.chave)))} className="mx-1 rounded px-1.5 font-bold text-verde-700 hover:bg-verde-50">
                    nenhuma
                  </button>
                </span>
                <button
                  onClick={imprimir}
                  disabled={noPdf === 0}
                  className="rounded-lg bg-verde-900 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-verde-800 disabled:opacity-40"
                >
                  🖨 Imprimir / salvar PDF ({noPdf})
                </button>
              </div>
              <div className="flex-1 overflow-auto bg-slate-200/70 p-5">
                <div ref={previewRef} className={`eq-preview ${celular ? "compacto" : ""}`}>
                  {paginas.map(({ f, i, chave }) => {
                    const oculta = ocultas.has(chave);
                    return (
                      <section key={chave} className={`eq-item ${oculta ? "oculta" : ""}`}>
                        <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-verde-950 shadow-sm select-none">
                          <input
                            type="checkbox"
                            className="h-5 w-5 accent-verde-800"
                            checked={!oculta}
                            onChange={() =>
                              setOcultas((o) => {
                                const n = new Set(o);
                                if (n.has(chave)) n.delete(chave);
                                else n.add(chave);
                                return n;
                              })
                            }
                          />
                          {f.curto}
                          {f.paginas > 1 ? ` · pág. ${i + 1}` : ""}
                          <span
                            className={`ml-auto rounded px-1.5 text-[10px] font-extrabold ${
                              f.orientacao === "paisagem" ? "bg-orange-100 text-orange-800" : "bg-verde-100 text-verde-800"
                            }`}
                          >
                            {f.orientacao === "paisagem" ? "PAISAGEM" : "RETRATO"}
                          </span>
                        </label>
                        <FolhaEQuali form={f} pagina={i} valores={valores(f)} />
                      </section>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- peças ---------------- */

function Grupo({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-1 border-b border-dashed border-verde-300 pb-1 text-[11px] font-extrabold tracking-wider text-verde-700 uppercase sm:col-span-2">
      {children}
    </p>
  );
}

/** Campo importado (do quadro ou calculado), editável só para os documentos. */
function Auto({
  rotulo,
  original,
  editado,
  aoMudar,
  aoDesfazer,
  selo = "QUADRO",
}: {
  rotulo: string;
  original: string;
  editado?: string;
  aoMudar: (v: string) => void;
  aoDesfazer: () => void;
  selo?: string;
}) {
  const mudou = editado !== undefined && editado !== original;
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{rotulo}</span>
      <span
        className={`flex items-center gap-2 rounded-lg border px-3 focus-within:ring-2 focus-within:ring-verde-300 ${
          mudou ? "border-sky-400 bg-sky-50" : "border-verde-300 bg-verde-50"
        }`}
      >
        <input
          className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none"
          value={editado ?? original}
          placeholder="—"
          onChange={(e) => aoMudar(e.target.value)}
        />
        {mudou ? (
          <button
            type="button"
            onClick={aoDesfazer}
            title={`Voltar ao valor original: ${original || "vazio"}`}
            className="shrink-0 rounded bg-sky-100 px-1.5 text-[9.5px] font-extrabold text-sky-800 hover:bg-sky-200"
          >
            EDITADO ↺
          </button>
        ) : (
          <span className="shrink-0 rounded bg-verde-100 px-1.5 text-[9.5px] font-extrabold text-verde-700">{selo}</span>
        )}
      </span>
    </label>
  );
}

function CampoPac({ campo, valor, aoMudar }: { campo: CampoPaciente; valor: string; aoMudar: (v: string) => void }) {
  const falta = !valor.trim();
  const cls = `inp ${falta ? "!border-amber-400 shadow-[0_0_0_3px_#FEF3C7]" : ""}`;
  return (
    <label className={`block ${campo === "endereco" || campo === "procedimento" ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-xs font-medium text-slate-500">{ROTULO_PACIENTE[campo]}</span>
      {campo === "sexo" ? (
        <select className="inp" value={valor || "F"} onChange={(e) => aoMudar(e.target.value)}>
          <option value="F">Feminino</option>
          <option value="M">Masculino</option>
        </select>
      ) : campo === "raca" ? (
        <select className={cls} value={valor} onChange={(e) => aoMudar(e.target.value)}>
          <option value="">—</option>
          {RACAS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      ) : (
        <input
          className={cls}
          value={valor}
          placeholder={campo === "nasc" ? "dd/mm/aaaa" : ""}
          inputMode={["nasc", "cns", "cep", "ibge"].includes(campo) ? "numeric" : undefined}
          onChange={(e) => aoMudar(e.target.value)}
          onBlur={(e) => campo === "nasc" && aoMudar(normalizarData(e.target.value))}
        />
      )}
    </label>
  );
}

function CampoDocView({ campo, valor, aoMudar }: { campo: CampoDoc; valor: string; aoMudar: (v: string) => void }) {
  const largo = campo.tipo === "longo" || campo.tipo === "cid";
  return (
    <label className={`block ${largo ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-xs font-medium text-slate-500">
        {campo.rotulo}
        {campo.lembrar && <span className="ml-1 text-[10px] text-verde-600">(lembrado neste aparelho)</span>}
        {campo.dica && <span className="ml-1 text-[10px] text-slate-400">— {campo.dica}</span>}
      </span>
      {campo.tipo === "longo" ? (
        <textarea className="inp min-h-20" value={valor} onChange={(e) => aoMudar(e.target.value)} />
      ) : campo.tipo === "cid" ? (
        <BuscaCid valor={valor} aoMudar={aoMudar} />
      ) : campo.tipo === "doc" ? (
        <span className="flex gap-2">
          {["CNS", "CPF"].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => aoMudar(valor === t ? "" : t)}
              className={`rounded-lg border px-4 py-2 text-sm font-semibold ${valor === t ? "border-verde-800 bg-verde-100 text-verde-950" : "border-slate-200 text-slate-600"}`}
            >
              {t}
            </button>
          ))}
        </span>
      ) : (
        <input
          className="inp"
          value={valor}
          placeholder={campo.tipo === "data" ? "dd/mm/aaaa" : ""}
          onChange={(e) => aoMudar(e.target.value)}
          onBlur={(e) => campo.tipo === "data" && aoMudar(normalizarData(e.target.value))}
        />
      )}
    </label>
  );
}

/* ---------- Busca de CID-10 (lista enviada pelo usuário, carregada só quando usada) ---------- */
let CID_CACHE: [string, string][] | null = null;

function BuscaCid({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const [lista, setLista] = useState<[string, string][] | null>(CID_CACHE);
  const [q, setQ] = useState("");
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (CID_CACHE) return;
    fetch(arquivo("/equali/cid10.json"))
      .then((r) => r.json())
      .then((d: [string, string][]) => {
        CID_CACHE = d;
        setLista(d);
      })
      .catch(() => setLista([]));
  }, []);

  const sugestoes = useMemo(() => {
    if (!lista) return [];
    const termos = semAcento(q.trim()).split(/\s+/).filter(Boolean);
    if (!termos.length) return [];
    const codigo = q.trim().toUpperCase().replace(/\s/g, "");
    const cod = codigo.replace(".", "");
    const frase = termos.join(" ");
    const pontos = ([c, d]: [string, string]) => {
      const dd = semAcento(d);
      if (c.replace(".", "").startsWith(cod)) return 0;
      if (dd.startsWith(frase)) return 1;
      if (dd.includes(frase)) return 2;
      return 3;
    };
    return lista
      .filter(([c, d]) => c.replace(".", "").startsWith(cod) || termos.every((t) => semAcento(`${c} ${d}`).includes(t)))
      .map((x, i) => ({ x, i, p: pontos(x) }))
      .sort((a, b) => a.p - b.p || a.i - b.i)
      .slice(0, 40)
      .map((o) => o.x);
  }, [lista, q]);

  return (
    <span className="block">
      {valor && (
        <span className="mb-2 flex items-center gap-2 rounded-lg border-2 border-verde-700 bg-verde-50 px-3 py-2 text-sm">
          <b className="text-verde-800">{valor.split(" ")[0]}</b>
          <span className="truncate">{valor.split(" ").slice(1).join(" ")}</span>
          <button type="button" onClick={() => aoMudar("")} className="ml-auto text-slate-400 hover:text-red-600">
            ✕
          </button>
        </span>
      )}
      <input
        className="inp"
        value={q}
        placeholder={lista ? "🔎 Digite um sintoma, diagnóstico ou código (ex.: hemorragia pós, O72)" : "Carregando lista CID-10…"}
        onChange={(e) => {
          setQ(e.target.value);
          setAberto(true);
        }}
        onFocus={() => setAberto(true)}
      />
      {aberto && sugestoes.length > 0 && (
        <span className="mt-1 block max-h-64 overflow-y-auto rounded-lg border border-verde-600 bg-white shadow-lg">
          {sugestoes.map(([c, d]) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                aoMudar(`${c} ${d}`);
                setQ("");
                setAberto(false);
              }}
              className={`flex w-full gap-3 border-t border-slate-100 px-3 py-1.5 text-left text-[13px] hover:bg-verde-50 ${c.length === 3 ? "font-semibold" : ""}`}
            >
              <b className="w-14 shrink-0 text-verde-800">{c}</b>
              {d}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
