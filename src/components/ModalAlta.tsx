"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Modal from "./Modal";
import { ajustarTracejados, Folhas, lerEdicao, renderizarDocs, type Edicoes } from "./documentos/Documentos";
import {
  analgesico,
  ferroPorHb,
  formInicial,
  gerarDocumentos,
  hoje,
  ibuprofeno,
  isoParaBr,
  migrarForm,
  normalizarData,
  novaFolhaParte,
  novoLivre,
  novoUid,
  trocarItem,
} from "@/lib/alta/regras";
import {
  ROTULOS,
  type Condicao,
  type FaixaHb,
  type FormAlta,
  type ItemReceita,
  type Planejamento,
  type Puerperio,
  type TipoInternacao,
  VIAS,
} from "@/lib/alta/tipos";
import type { Paciente } from "@/lib/types";
import { situacaoDe } from "@/lib/controle";
import type { Destaque, FolhaParte } from "@/lib/alta/tipos";
import { CORES, estiloCor } from "@/lib/divisao";

type Props = {
  paciente: Paciente;
  aoFechar: () => void;
  /** Busca o rascunho salvo na nuvem (formulário + edições das folhas). */
  carregarRascunho: (p: Paciente) => Promise<Rascunho | null>;
  /** Salva o rascunho (automático, a cada mudança). */
  aoRascunho: (p: Paciente, r: Rascunho) => Promise<void>;
  /** Marca os documentos como emitidos (ao imprimir). */
  aoSalvar: (p: Paciente, r: Rascunho) => Promise<void>;
  /** Apaga o rascunho da nuvem. */
  aoLimpar: (p: Paciente) => Promise<void>;
  aoDarAlta: (p: Paciente) => Promise<void>;
  /** Layout para celular (escolhido no cabeçalho da página principal) */
  celular?: boolean;
};

export type Rascunho = FormAlta & {
  edicoes?: Edicoes;
  /** ids dos documentos ocultos no PDF */
  ocultos?: string[];
};

type Status = "carregando" | "vazio" | "salvando" | "salvo" | "erro";

export default function ModalAlta({ paciente, aoFechar, carregarRascunho, aoRascunho, aoSalvar, aoLimpar, aoDarAlta, celular = false }: Props) {
  const base = useMemo(
    () =>
      formInicial({
        nome: paciente.nome,
        prontuario: paciente.prontuario,
        dataInternacao: isoParaBr(paciente.data_internacao),
      }),
    [paciente.nome, paciente.prontuario, paciente.data_internacao]
  );
  const [form, setForm] = useState<FormAlta>(base);
  // Abre na Evolução se a paciente está internada; nos Dados da alta se está de alta
  const [etapa, setEtapa] = useState<"evolucao" | "form" | "preview">(() =>
    situacaoDe(paciente.controle) === "alta" ? "form" : "evolucao"
  );
  const [resumoAberto, setResumoAberto] = useState(false);
  const [confirmandoAlta, setConfirmandoAlta] = useState(false);
  const [confirmandoLimpar, setConfirmandoLimpar] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("carregando");
  const previewRef = useRef<HTMLDivElement>(null);

  // Edições feitas nas folhas: ficam num ref (para não redesenhar a folha enquanto se digita)
  // e numa "foto" usada só quando a pré-visualização é aberta.
  const edicoesRef = useRef<Edicoes>({});
  const [edicoesAbertas, setEdicoesAbertas] = useState<Edicoes>({});
  const sujos = useRef<Set<string>>(new Set());
  // Páginas ocultas no PDF (caixa de seleção no topo de cada página)
  const [ocultos, setOcultos] = useState<Set<string>>(new Set());
  const ocultosRef = useRef<string[]>([]);

  // ---------- Carregar rascunho salvo ----------
  const carregado = useRef(false);
  const pularAutosave = useRef(true);
  useEffect(() => {
    let vivo = true;
    carregarRascunho(paciente)
      .then((r) => {
        if (!vivo) return;
        if (r) {
          const { edicoes, ocultos: ocultosSalvos, ...resto } = r;
          const f = migrarForm(base, resto as unknown as Record<string, unknown>);
          edicoesRef.current = edicoes ?? {};
          ocultosRef.current = ocultosSalvos ?? [];
          setOcultos(new Set(ocultosSalvos ?? []));
          pularAutosave.current = true;
          // Nome, prontuário e internação sempre vêm da lista (podem ter sido atualizados na admissão)
          setForm({ ...f, nome: paciente.nome, prontuario: paciente.prontuario, dataInternacao: base.dataInternacao || f.dataInternacao });
          setStatus("salvo");
        } else setStatus("vazio");
        carregado.current = true;
      })
      .catch(() => {
        if (!vivo) return;
        carregado.current = true;
        setStatus("erro");
        setAviso("Não foi possível carregar o rascunho salvo.");
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paciente.id]);

  // ---------- Salvamento automático ----------
  const formRef = useRef(form);
  const rascunhoRef = useRef(aoRascunho);
  const pendente = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    formRef.current = form;
    rascunhoRef.current = aoRascunho;
  });

  const salvarAgora = useCallback(async () => {
    if (pendente.current) clearTimeout(pendente.current);
    pendente.current = null;
    setStatus("salvando");
    try {
      await rascunhoRef.current(paciente, { ...formRef.current, edicoes: edicoesRef.current, ocultos: ocultosRef.current });
      setStatus("salvo");
    } catch {
      setStatus("erro");
    }
  }, [paciente]);

  const agendarSalvamento = useCallback(() => {
    if (!carregado.current) return;
    if (pendente.current) clearTimeout(pendente.current);
    pendente.current = setTimeout(salvarAgora, 800);
  }, [salvarAgora]);

  useEffect(() => {
    if (pularAutosave.current) {
      pularAutosave.current = false;
      return;
    }
    agendarSalvamento();
  }, [form, agendarSalvamento]);

  // Ao fechar o popup, grava na hora o que ainda estava pendente
  useEffect(
    () => () => {
      if (pendente.current) {
        clearTimeout(pendente.current);
        void rascunhoRef.current(paciente, { ...formRef.current, edicoes: edicoesRef.current, ocultos: ocultosRef.current }).catch(() => {});
      }
    },
    [paciente]
  );

  const docs = useMemo(() => gerarDocumentos(form), [form]);
  const dataEmissao = hoje();

  // HTML de cada folha: a versão editada (se ainda corresponde ao formulário) ou a gerada
  const itensPreview = useMemo(() => {
    if (etapa !== "preview") return [];
    return renderizarDocs(docs, { nome: form.nome, prontuario: form.prontuario }).map((d) => {
      const e = edicoesAbertas[d.id];
      return e && e.sig === d.sig ? { ...d, html: e.html, editado: true } : { ...d, editado: false };
    });
  }, [etapa, docs, form.nome, form.prontuario, edicoesAbertas]);
  const qtdEditados = itensPreview.filter((d) => d.editado).length;
  const paginasNoPdf = itensPreview.filter((d) => !ocultos.has(d.id)).length;

  // Ao abrir a pré-visualização: ajusta os traços "medicamento ----- quantidade" (após carregar as fontes)
  useEffect(() => {
    if (etapa !== "preview") return;
    let vivo = true;
    document.fonts.ready.then(() => vivo && ajustarTracejados(previewRef.current));
    return () => {
      vivo = false;
    };
  }, [etapa, itensPreview]);

  function abrirPreview() {
    setEdicoesAbertas({ ...edicoesRef.current });
    setEtapa("preview");
  }

  /** Guarda as folhas editadas (sem a data, que é sempre a do dia ao reabrir). */
  function guardarEdicoes() {
    const raiz = previewRef.current;
    if (!raiz || sujos.current.size === 0) return;
    const novas = { ...edicoesRef.current };
    sujos.current.forEach((id) => {
      const el = raiz.querySelector<HTMLElement>(`[data-doc="${id}"]`);
      if (el) novas[id] = { sig: el.dataset.sig ?? "", html: lerEdicao(el) };
    });
    sujos.current.clear();
    edicoesRef.current = novas;
    agendarSalvamento();
  }

  const pendenteEdicao = useRef<ReturnType<typeof setTimeout> | null>(null);
  function aoEditarFolha(e: React.FormEvent<HTMLDivElement>) {
    const doc = (e.target as HTMLElement).closest<HTMLElement>("[data-doc]");
    if (doc?.dataset.doc) sujos.current.add(doc.dataset.doc);
    if (pendenteEdicao.current) clearTimeout(pendenteEdicao.current);
    pendenteEdicao.current = setTimeout(guardarEdicoes, 700);
  }

  function alternarOculto(id: string) {
    setOcultos((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      ocultosRef.current = [...n];
      return n;
    });
    agendarSalvamento();
  }

  function mostrarTodas(sim: boolean) {
    const n = sim ? new Set<string>() : new Set(itensPreview.map((d) => d.id));
    ocultosRef.current = [...n];
    setOcultos(n);
    agendarSalvamento();
  }

  function desfazerEdicoes() {
    edicoesRef.current = {};
    sujos.current.clear();
    setEdicoesAbertas({});
    agendarSalvamento();
  }

  async function limparTudo() {
    if (pendente.current) clearTimeout(pendente.current);
    pendente.current = null;
    edicoesRef.current = {};
    setEdicoesAbertas({});
    // A evolução não faz parte da alta: é mantida (e salva de novo, se houver texto)
    const evolucao = form.evolucao;
    const destaques = form.destaques;
    pularAutosave.current = !evolucao.trim() && destaques.length === 0;
    setForm({ ...base, evolucao, destaques });
    setEtapa("form");
    setConfirmandoLimpar(false);
    try {
      await aoLimpar(paciente);
      setStatus("vazio");
    } catch {
      setStatus("erro");
    }
  }

  const set = <K extends keyof FormAlta>(k: K, v: FormAlta[K]) => setForm((f) => ({ ...f, [k]: v }));
  const alternar = <T,>(lista: T[], v: T) => (lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]);
  const temIbuprofeno = form.receita.some((i) => i.tag === "ibuprofeno");

  async function imprimir() {
    const origem = previewRef.current;
    if (!origem || paginasNoPdf === 0) return;
    let area = document.getElementById("area-impressao");
    if (!area) {
      area = document.createElement("div");
      area.id = "area-impressao";
      document.body.appendChild(area);
    }
    ajustarTracejados(origem);
    // guarda o que foi ajustado/editado antes de imprimir
    origem.querySelectorAll<HTMLElement>("[data-doc]").forEach((el) => sujos.current.add(el.dataset.doc ?? ""));
    guardarEdicoes();
    // Só as páginas marcadas, uma A4 por documento (leva junto as edições feitas na pré-visualização)
    area.innerHTML = [...origem.querySelectorAll<HTMLElement>(".doc-pagina:not(.oculta) .doc-a4")].map((el) => el.outerHTML).join("");
    area.querySelectorAll("[contenteditable]").forEach((el) => el.removeAttribute("contenteditable"));
    window.print();
    try {
      if (pendente.current) clearTimeout(pendente.current);
      pendente.current = null;
      await aoSalvar(paciente, { ...form, edicoes: edicoesRef.current, ocultos: ocultosRef.current });
      setStatus("salvo");
    } catch {
      setAviso("Documentos impressos, mas não foi possível salvar no banco.");
    }
  }

  const rotuloStatus: Record<Status, string> = {
    carregando: "Carregando rascunho…",
    vazio: "Nada salvo ainda",
    salvando: "Salvando…",
    salvo: "✓ Rascunho salvo na nuvem",
    erro: "⚠ Erro ao salvar",
  };

  const titulo = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="rounded-md bg-verde-100 px-2 py-0.5 text-sm font-bold text-verde-800">Leito {paciente.leito}</span>
      <h2 className="text-lg font-bold uppercase text-verde-950">{paciente.nome}</h2>
      <span className="text-sm text-slate-500">
        Pront. <span className="font-mono">{paciente.prontuario}</span>
      </span>
      <span
        className={`text-xs ${status === "erro" ? "text-red-700" : status === "salvo" ? "text-verde-700" : "text-slate-400"}`}
        title="O formulário e as edições das folhas ficam salvos enquanto o leito estiver ativo"
      >
        {rotuloStatus[status]}
      </span>
      <div className="ml-auto flex items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-200 text-sm">
          <button
            onClick={() => setEtapa("evolucao")}
            className={`whitespace-nowrap ${celular ? "px-2 py-1 text-xs" : "px-3 py-1.5"} ${etapa === "evolucao" ? "bg-verde-900 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            1 · Evolução
          </button>
          <button
            onClick={() => setEtapa("form")}
            className={`whitespace-nowrap ${celular ? "px-2 py-1 text-xs" : "px-3 py-1.5"} ${etapa === "form" ? "bg-verde-900 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            2 · {celular ? "Alta" : "Dados da alta"}
          </button>
          <button
            onClick={abrirPreview}
            disabled={docs.length === 0 || status === "carregando"}
            className={`whitespace-nowrap ${celular ? "px-2 py-1 text-xs" : "px-3 py-1.5"} ${etapa === "preview" ? "bg-verde-900 text-white" : "text-slate-600 hover:bg-slate-50"} disabled:opacity-40`}
          >
            3 · {celular ? "Docs" : "Documentos"} ({docs.length})
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <Modal aberto aoFechar={aoFechar} titulo={titulo} largura="max-w-[1200px]" altura={celular ? "h-[96vh]" : "h-[92vh]"} semPadding>
      <div className="flex h-full flex-col">
      <BarraDestaques destaques={form.destaques} desativado={status === "carregando"} aoMudar={(v) => set("destaques", v)} />
      <div className="min-h-0 flex-1">
      {etapa === "evolucao" ? (
        <div className="flex h-full flex-col gap-2 p-4 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-bold tracking-wide text-verde-900 uppercase">Evolução</h3>
            <span className="text-xs text-slate-400">Salva automaticamente · fica disponível enquanto o leito estiver ativo</span>
          </div>
          <textarea
            value={form.evolucao}
            onChange={(e) => set("evolucao", e.target.value)}
            disabled={status === "carregando"}
            placeholder={status === "carregando" ? "Carregando…" : "Escreva a evolução da paciente…"}
            spellCheck
            className="inp min-h-0 flex-1 resize-none p-4 font-[Arial] text-[15px] leading-relaxed"
          />
        </div>
      ) : etapa === "form" ? (
        <div className={`grid h-full ${celular ? "grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto]" : "lg:grid-cols-[minmax(0,1fr)_320px]"}`}>
          {/* ===== Formulário ===== */}
          <div className={`space-y-5 overflow-y-auto ${celular ? "px-3 py-4" : "px-6 py-5"}`}>
            <datalist id="vias-alcon">
              {VIAS.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
            <Secao titulo="Dados da paciente">
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Nome completo">
                  <input className="inp uppercase" value={form.nome} onChange={(e) => set("nome", e.target.value)} />
                </Campo>
                <Campo rotulo="Prontuário">
                  <input className="inp font-mono" value={form.prontuario} onChange={(e) => set("prontuario", e.target.value)} />
                </Campo>
                <Campo rotulo="Data da internação">
                  <input
                    className="inp"
                    placeholder="dd/mm/aaaa"
                    inputMode="numeric"
                    value={form.dataInternacao}
                    onChange={(e) => set("dataInternacao", e.target.value)}
                    onBlur={(e) => set("dataInternacao", normalizarData(e.target.value))}
                  />
                </Campo>
                <Campo rotulo="Data da alta / emissão">
                  <input className="inp bg-slate-50 text-slate-500" value={`${dataEmissao} (hoje)`} readOnly />
                </Campo>
              </div>
            </Secao>

            <Secao titulo="Tipo de internação" dica="escolha uma">
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(ROTULOS.tipo) as TipoInternacao[]).map((t) => (
                  <div key={t} className={t === "parto_normal" && form.tipo === t ? "rounded-lg ring-1 ring-verde-600" : ""}>
                    <Opcao
                      tipo="radio"
                      marcado={form.tipo === t}
                      aoClicar={() => setForm((f) => ({ ...f, tipo: f.tipo === t ? null : t, rafia: t === "parto_normal" ? f.rafia : null }))}
                      rotulo={ROTULOS.tipo[t]}
                      detalhe={
                        t === "parto_normal"
                          ? "Licença 120 dias (+ orientações se com rafia)"
                          : t === "parto_cesareo"
                            ? "Retirada de pontos + licença 120 dias"
                            : "Histopatológico + atestado 14 dias"
                      }
                    />
                    {t === "parto_normal" && form.tipo === t && (
                      <div className="flex gap-2 px-3 pt-1 pb-2.5 pl-9">
                        {(["sem", "com"] as const).map((r) => (
                          <button
                            key={r}
                            type="button"
                            aria-pressed={form.rafia === r}
                            onClick={() => set("rafia", form.rafia === r ? null : r)}
                            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
                              form.rafia === r ? "border-verde-700 bg-verde-100 text-verde-950" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            <span className={`h-3 w-3 rounded-full border-2 ${form.rafia === r ? "border-verde-700 bg-verde-700" : "border-slate-300"}`} />
                            {r === "sem" ? "Sem rafia" : "Com rafia"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Secao>

            <Secao titulo="Condições" dica="marque todas que se aplicam">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {(Object.keys(ROTULOS.condicao) as Condicao[]).map((c) => (
                  <Opcao
                    key={c}
                    tipo="check"
                    marcado={form.condicoes.includes(c)}
                    aoClicar={() =>
                      setForm((f) => {
                        const condicoes = alternar(f.condicoes, c);
                        // Alto risco: puerpério passa automaticamente para retorno no PNE-HUMI
                        const puerperio = c === "alto_risco" && condicoes.includes(c) ? "pne_humi" : f.puerperio;
                        return { ...f, condicoes, puerperio };
                      })
                    }
                    rotulo={ROTULOS.condicao[c]}
                    detalhe={ROTULOS.condicaoGera[c]}
                  />
                ))}
              </div>
            </Secao>

            <Secao titulo="Receituário">
              <div className="mb-4 grid gap-4 md:grid-cols-[1fr_auto]">
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Hemoglobina</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {(Object.keys(ROTULOS.hb) as FaixaHb[]).map((h) => (
                      <Opcao
                        key={h}
                        tipo="radio"
                        marcado={form.hb === h}
                        aoClicar={() =>
                          setForm((f) => ({ ...f, hb: h, receita: trocarItem(f.receita, ferroPorHb(h)) }))
                        }
                        rotulo={ROTULOS.hb[h]}
                        detalhe={ROTULOS.hbGera[h]}
                      />
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Alergia à dipirona?</p>
                  <div className="flex gap-2">
                    {[false, true].map((sim) => (
                      <Opcao
                        key={String(sim)}
                        tipo="radio"
                        marcado={form.alergiaDipirona === sim}
                        aoClicar={() =>
                          setForm((f) => ({ ...f, alergiaDipirona: sim, receita: trocarItem(f.receita, analgesico(sim)) }))
                        }
                        rotulo={sim ? "Sim" : "Não"}
                        detalhe={sim ? "Paracetamol" : "Dipirona"}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <label className="mb-3 inline-flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="accent-verde-700"
                  checked={temIbuprofeno}
                  onChange={() =>
                    set(
                      "receita",
                      temIbuprofeno ? form.receita.filter((i) => i.tag !== "ibuprofeno") : [...form.receita, ibuprofeno()]
                    )
                  }
                />
                Incluir ibuprofeno (AINE)
              </label>
              <label className="mb-3 ml-5 inline-flex w-fit cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="accent-verde-700" checked={form.sinaisAlarme} onChange={(e) => set("sinaisAlarme", e.target.checked)} />
                Orientações de alta – sinais de alarme
              </label>

              <EditorItens itens={form.receita} aoMudar={(v) => set("receita", v)} />

              {/* ===== Folhas à parte: uma por via ===== */}
              <ListaReceituarios
                titulo="Medicamentos em folha à parte"
                dica="cada via sai em um receituário próprio"
                rotulo="Receituário"
                botao="+ Nova folha à parte (outra via)"
                lista={form.folhasParte}
                aoMudar={(v) => set("folhasParte", v)}
              />

              {/* ===== Receituários livres: título + texto ===== */}
              <div className="mt-5">
                <SubTitulo titulo="Receituário livre" dica="título e texto em caixas separadas" />
                <div className="space-y-3">
                  {form.livres.map((l, i) => (
                    <div key={l.uid} className="rounded-xl border border-verde-300/70 bg-verde-50/60 p-3">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="whitespace-nowrap text-xs font-bold text-verde-800">Livre {i + 1}</span>
                        <input
                          list="vias-alcon"
                          className="inp w-72 font-semibold uppercase"
                          placeholder="Título (ex.: USO ORAL, SOLICITO…)"
                          value={l.titulo}
                          onChange={(e) => set("livres", form.livres.map((x) => (x.uid === l.uid ? { ...x, titulo: e.target.value } : x)))}
                        />
                        <button
                          type="button"
                          onClick={() => set("livres", form.livres.filter((x) => x.uid !== l.uid))}
                          className="ml-auto whitespace-nowrap rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                        >
                          Remover
                        </button>
                      </div>
                      <textarea
                        className="inp min-h-28 font-[Arial]"
                        placeholder="Texto do receituário (prescrição, solicitação ou orientação)."
                        value={l.texto}
                        onChange={(e) => set("livres", form.livres.map((x) => (x.uid === l.uid ? { ...x, texto: e.target.value } : x)))}
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => set("livres", [...form.livres, novoLivre()])}
                    className="w-full rounded-lg border border-dashed border-verde-600/60 py-2 text-sm font-medium text-verde-800 hover:bg-verde-50"
                  >
                    + Novo receituário livre
                  </button>
                </div>
              </div>

              {/* ===== Antibióticos: 2 vias ===== */}
              <ListaReceituarios
                titulo="Antibióticos"
                dica="cada receituário sai em 2 folhas idênticas"
                rotulo="Antibiótico"
                botao="+ Novo receituário de antibiótico"
                lista={form.antibioticos}
                aoMudar={(v) => set("antibioticos", v)}
              />

              {/* ===== Controle especial: formulário oficial em 2 vias ===== */}
              <ListaReceituarios
                titulo="Receituário de controle especial"
                dica="formulário oficial (FOR.GAS.795), sai em 2 folhas idênticas"
                rotulo="Controle especial"
                botao="+ Novo receituário de controle especial"
                lista={form.controleEspecial}
                aoMudar={(v) => set("controleEspecial", v)}
              />
            </Secao>

            <Secao titulo="Planejamento familiar" dica="cada opção gera seu receituário">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {(Object.keys(ROTULOS.planejamento) as Planejamento[]).map((p) => (
                  <Opcao
                    key={p}
                    tipo="check"
                    marcado={form.planejamento.includes(p)}
                    aoClicar={() => set("planejamento", alternar(form.planejamento, p))}
                    rotulo={ROTULOS.planejamento[p]}
                  />
                ))}
              </div>
            </Secao>

            <Secao titulo="Acompanhamento do puerpério">
              <div className="grid gap-2 sm:grid-cols-2">
                {(Object.keys(ROTULOS.puerperio) as Puerperio[]).map((p) => (
                  <Opcao
                    key={p}
                    tipo="radio"
                    marcado={form.puerperio === p}
                    aoClicar={() => set("puerperio", form.puerperio === p ? null : p)}
                    rotulo={ROTULOS.puerperio[p]}
                    detalhe={p === "ubs" ? "Encaminhamento à UBS" : "Canhoto de marcação + encaminhamento ao PNE"}
                  />
                ))}
              </div>
            </Secao>
          </div>

          {/* ===== Resumo lateral ===== */}
          <aside
            className={`flex flex-col border-t border-slate-200 bg-verde-50 ${celular ? "" : "lg:border-t-0 lg:border-l"}`}
          >
            {celular && (
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  onClick={() => setResumoAberto((a) => !a)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm text-verde-900 hover:bg-white"
                >
                  <span className="text-xs">{resumoAberto ? "▾" : "▸"}</span>
                  <b>{docs.length}</b> documento(s)
                  <span className="truncate text-xs text-slate-500">· {docs.map((d) => d.rotulo).join(", ")}</span>
                </button>
                <button
                  disabled={docs.length === 0}
                  onClick={abrirPreview}
                  className="shrink-0 rounded-lg bg-verde-900 px-3 py-2 text-sm font-semibold text-white hover:bg-verde-800 disabled:opacity-50"
                >
                  Ver →
                </button>
              </div>
            )}
            <div className={celular ? (resumoAberto ? "max-h-[45vh] overflow-y-auto border-t border-verde-100" : "hidden") : "flex min-h-0 flex-1 flex-col"}>
            <div className={`flex-1 overflow-y-auto ${celular ? "px-4 py-3" : "px-5 py-5"}`}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-verde-700">Serão gerados</p>
              <p className="mb-4 text-sm text-slate-600">
                <b className="text-verde-950">{docs.length}</b> documento(s) · uma página A4 cada
              </p>
              <ol className="space-y-1.5">
                {docs.map((d, i) => (
                  <li key={d.id} className="flex items-center gap-2 rounded-md bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-verde-100">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-verde-100 text-[10px] font-bold text-verde-800">
                      {i + 1}
                    </span>
                    {d.rotulo}
                  </li>
                ))}
              </ol>
              {!form.tipo && (
                <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Selecione o tipo de internação para gerar atestado e encaminhamentos.
                </p>
              )}
            </div>
            <div className="space-y-2 border-t border-verde-100 p-4">
              {!celular && (
                <button
                  disabled={docs.length === 0}
                  onClick={abrirPreview}
                  className="w-full rounded-lg bg-verde-900 py-2.5 font-semibold text-white shadow hover:bg-verde-800 disabled:opacity-50"
                >
                  Pré-visualizar e imprimir →
                </button>
              )}
              {confirmandoAlta ? (
                <div className="flex gap-2">
                  <button onClick={() => setConfirmandoAlta(false)} className="flex-1 rounded-lg py-2 text-sm text-slate-600 hover:bg-white">
                    Cancelar
                  </button>
                  <button
                    onClick={async () => {
                      await aoDarAlta(paciente);
                      aoFechar();
                    }}
                    className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-semibold text-white hover:bg-red-700"
                  >
                    Confirmar saída
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmandoAlta(true)}
                  className="w-full rounded-lg py-2 text-sm text-red-700 hover:bg-red-50"
                >
                  Retirar da lista (alta concluída)
                </button>
              )}
              {confirmandoLimpar ? (
                <div className="flex gap-2">
                  <button onClick={() => setConfirmandoLimpar(false)} className="flex-1 rounded-lg py-2 text-sm text-slate-600 hover:bg-white">
                    Cancelar
                  </button>
                  <button onClick={limparTudo} className="flex-1 rounded-lg bg-slate-700 py-2 text-sm font-semibold text-white hover:bg-slate-800">
                    Apagar rascunho
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmandoLimpar(true)}
                  disabled={status === "vazio" || status === "carregando"}
                  className="w-full rounded-lg py-1.5 text-xs text-slate-500 hover:bg-white disabled:opacity-40"
                >
                  Limpar formulário e edições salvas
                </button>
              )}
            </div>
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex h-full flex-col">
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-6 py-3">
            <button onClick={() => setEtapa("form")} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">
              ← Voltar ao formulário
            </button>
            <p className="text-sm text-slate-500">
              ✎ Clique no texto para editar (fica salvo)
            </p>
            <BarraFormatacao raiz={previewRef} />
            {qtdEditados > 0 && (
              <button onClick={desfazerEdicoes} className="rounded-lg px-3 py-1.5 text-sm text-verde-800 underline-offset-2 hover:underline">
                Desfazer edições manuais ({qtdEditados})
              </button>
            )}
            {aviso && <p className="text-sm text-red-700">{aviso}</p>}
            <span className="ml-auto flex items-center gap-1 text-sm text-slate-600">
              <b className="text-verde-950">{paginasNoPdf}</b> de {itensPreview.length} página(s) no PDF ·
              <button onClick={() => mostrarTodas(true)} className="rounded px-1.5 py-0.5 font-bold text-verde-700 hover:bg-verde-50">
                todas
              </button>
              /
              <button onClick={() => mostrarTodas(false)} className="rounded px-1.5 py-0.5 font-bold text-verde-700 hover:bg-verde-50">
                nenhuma
              </button>
            </span>
            <button
              onClick={imprimir}
              disabled={paginasNoPdf === 0}
              title="Uma folha A4 (retrato) por documento. Para 2 por folha, escolha “Páginas por folha: 2” na janela de impressão."
              className="rounded-lg bg-verde-900 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-verde-800 disabled:opacity-40"
            >
              🖨 Imprimir / salvar PDF ({paginasNoPdf})
            </button>
          </div>
          <div className={`flex-1 overflow-auto bg-slate-200/70 ${celular ? "p-3" : "p-6"}`}>
            <div
              ref={previewRef}
              className={`doc-preview ${celular ? "compacto" : ""}`}
              onInput={aoEditarFolha}
              onBlur={() => {
                ajustarTracejados(previewRef.current);
                guardarEdicoes();
              }}
            >
              <Folhas itens={itensPreview} data={dataEmissao} ocultos={ocultos} aoAlternar={alternarOculto} />
            </div>
          </div>
        </div>
      )}
      </div>
      </div>
    </Modal>
  );
}

/* ---------------- peças do formulário ---------------- */

function Secao({ titulo, dica, children }: { titulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,42,29,0.04)]">
      <h3 className="mb-3 flex items-baseline gap-2 text-sm font-bold uppercase tracking-wide text-verde-900">
        {titulo}
        {dica && <span className="text-xs font-normal normal-case tracking-normal text-slate-400">— {dica}</span>}
      </h3>
      {children}
    </section>
  );
}

const SUGESTOES_DESTAQUE = ["HPP", "HAC", "DIU", "Implanon", "PC", "Rafia"];

/** Destaques curtos da paciente (ex.: HPP, DIU), com cor — aparecem também no quadro. */
function BarraDestaques({ destaques, aoMudar, desativado }: { destaques: Destaque[]; aoMudar: (v: Destaque[]) => void; desativado?: boolean }) {
  const [texto, setTexto] = useState("");
  const usadas = new Set(destaques.map((d) => d.cor));
  const [cor, setCor] = useState<string | null>(null);
  const corAtual = cor ?? CORES.find((c) => !usadas.has(c)) ?? CORES[destaques.length % CORES.length];
  const existentes = new Set(destaques.map((d) => d.texto.toLowerCase()));

  function adicionar(t: string) {
    const v = t.trim().slice(0, 24);
    if (!v || existentes.has(v.toLowerCase())) return;
    aoMudar([...destaques, { uid: novoUid(), texto: v, cor: corAtual }]);
    setTexto("");
    setCor(null);
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-verde-50 px-4 py-2 sm:px-6">
      <span className="mr-1 text-[10.5px] font-extrabold tracking-wider text-verde-700">DESTAQUES</span>
      {destaques.map((d) => (
        <span key={d.uid} className="inline-flex items-center gap-1 rounded-md border-2 py-0.5 pr-1 pl-2 text-xs font-extrabold" style={estiloCor(d.cor)}>
          {d.texto}
          <button
            type="button"
            disabled={desativado}
            onClick={() => aoMudar(destaques.filter((x) => x.uid !== d.uid))}
            className="rounded px-1 opacity-60 hover:opacity-100"
            aria-label={`Remover ${d.texto}`}
          >
            ✕
          </button>
        </span>
      ))}
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          adicionar(texto);
        }}
      >
        <input
          value={texto}
          disabled={desativado}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={24}
          placeholder="+ destaque (ex.: HPP)"
          className="inp !w-36 !py-1 text-xs"
        />
        <span className="flex gap-0.5">
          {CORES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCor(c)}
              title={c}
              className={`h-3.5 w-3.5 rounded-full ${corAtual === c ? "ring-2 ring-verde-950 ring-offset-1" : ""}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </span>
      </form>
      {SUGESTOES_DESTAQUE.filter((s) => !existentes.has(s.toLowerCase())).map((s) => (
        <button
          key={s}
          type="button"
          disabled={desativado}
          onClick={() => adicionar(s)}
          className="rounded-md border border-dashed border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 hover:border-verde-600 hover:text-verde-800"
        >
          + {s}
        </button>
      ))}
    </div>
  );
}

/** Lista de receituários, cada um com sua via e seus medicamentos (folha à parte, antibióticos). */
function ListaReceituarios({
  titulo,
  dica,
  rotulo,
  botao,
  lista,
  aoMudar,
}: {
  titulo: string;
  dica: string;
  rotulo: string;
  botao: string;
  lista: FolhaParte[];
  aoMudar: (v: FolhaParte[]) => void;
}) {
  const mudar = (uid: string, m: Partial<FolhaParte>) => aoMudar(lista.map((x) => (x.uid === uid ? { ...x, ...m } : x)));
  return (
    <div className="mt-5">
      <SubTitulo titulo={titulo} dica={dica} />
      <div className="space-y-3">
        {lista.map((fp, i) => (
          <div key={fp.uid} className="rounded-xl border border-verde-300/70 bg-verde-50/60 p-3">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="whitespace-nowrap text-xs font-bold text-verde-800">
                {rotulo} {i + 1}
              </span>
              <input
                list="vias-alcon"
                className="inp w-60 font-semibold uppercase"
                placeholder="Via (ex.: USO ORAL)"
                value={fp.via}
                onChange={(e) => mudar(fp.uid, { via: e.target.value })}
              />
              <button
                type="button"
                onClick={() => aoMudar(lista.filter((x) => x.uid !== fp.uid))}
                className="ml-auto whitespace-nowrap rounded-md px-2 py-1 text-xs text-red-700 hover:bg-red-50"
              >
                Remover
              </button>
            </div>
            <EditorItens itens={fp.itens} aoMudar={(v) => mudar(fp.uid, { itens: v })} />
          </div>
        ))}
        <button
          type="button"
          onClick={() => aoMudar([...lista, novaFolhaParte("USO ORAL")])}
          className="w-full rounded-lg border border-dashed border-verde-600/60 py-2 text-sm font-medium text-verde-800 hover:bg-verde-50"
        >
          {botao}
        </button>
      </div>
    </div>
  );
}

function SubTitulo({ titulo, dica }: { titulo: string; dica?: string }) {
  return (
    <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-verde-700">
      {titulo}
      {dica && <span className="ml-1 font-normal normal-case tracking-normal text-slate-400">— {dica}</span>}
    </p>
  );
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{rotulo}</span>
      {children}
    </label>
  );
}

function Opcao({
  tipo,
  marcado,
  aoClicar,
  rotulo,
  detalhe,
}: {
  tipo: "radio" | "check";
  marcado: boolean;
  aoClicar: () => void;
  rotulo: string;
  detalhe?: string;
}) {
  return (
    <button
      type="button"
      onClick={aoClicar}
      aria-pressed={marcado}
      className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
        marcado ? "border-verde-600 bg-verde-50 ring-1 ring-verde-600" : "border-slate-200 hover:border-verde-600/50 hover:bg-slate-50"
      }`}
    >
      <span
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border-2 ${
          tipo === "radio" ? "rounded-full" : "rounded"
        } ${marcado ? "border-verde-700 bg-verde-700" : "border-slate-300 bg-white"}`}
      >
        {marcado && (tipo === "radio" ? <span className="h-1.5 w-1.5 rounded-full bg-white" /> : <span className="text-[10px] leading-none text-white">✓</span>)}
      </span>
      <span className="min-w-0">
        <span className={`block text-sm font-medium ${marcado ? "text-verde-950" : "text-slate-700"}`}>{rotulo}</span>
        {detalhe && <span className="block text-xs text-slate-500">{detalhe}</span>}
      </span>
    </button>
  );
}

function EditorItens({ itens, aoMudar }: { itens: ItemReceita[]; aoMudar: (v: ItemReceita[]) => void }) {
  const mudar = (uid: string, campo: "nome" | "quantidade" | "posologia", valor: string) =>
    aoMudar(itens.map((i) => (i.uid === uid ? { ...i, [campo]: valor } : i)));
  const mover = (idx: number, d: -1 | 1) => {
    const j = idx + d;
    if (j < 0 || j >= itens.length) return;
    const c = [...itens];
    [c[idx], c[j]] = [c[j], c[idx]];
    aoMudar(c);
  };

  return (
    <div className="space-y-2">
      {itens.map((it, idx) => (
        <div key={it.uid} className="group flex gap-2 rounded-lg border border-slate-200 bg-white p-2">
          <span className="mt-2 w-5 shrink-0 text-center text-sm font-bold text-verde-700">{idx + 1}</span>
          <div className="grid flex-1 gap-1.5 sm:grid-cols-[1fr_120px]">
            <input className="inp font-medium" placeholder="Medicamento e concentração" value={it.nome} onChange={(e) => mudar(it.uid, "nome", e.target.value)} />
            <input className="inp" placeholder="Quantidade" value={it.quantidade} onChange={(e) => mudar(it.uid, "quantidade", e.target.value)} />
            <textarea
              rows={1}
              className="inp resize-y text-slate-600 sm:col-span-2"
              placeholder="Posologia"
              value={it.posologia}
              onChange={(e) => mudar(it.uid, "posologia", e.target.value)}
            />
          </div>
          <div className="flex flex-col items-center gap-0.5 text-slate-400">
            <button type="button" title="Subir" onClick={() => mover(idx, -1)} className="rounded px-1.5 hover:bg-slate-100 hover:text-slate-700">↑</button>
            <button type="button" title="Descer" onClick={() => mover(idx, 1)} className="rounded px-1.5 hover:bg-slate-100 hover:text-slate-700">↓</button>
            <button type="button" title="Remover" onClick={() => aoMudar(itens.filter((i) => i.uid !== it.uid))} className="rounded px-1.5 hover:bg-red-50 hover:text-red-600">✕</button>
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={() => aoMudar([...itens, { uid: novoUid(), nome: "", quantidade: "", posologia: "" }])}
        className="w-full rounded-lg border border-dashed border-verde-600/40 py-2 text-sm font-medium text-verde-700 hover:bg-verde-50"
      >
        + Adicionar medicamento
      </button>
    </div>
  );
}

/* ---------- Negrito / Itálico / Sublinhado na edição das folhas ---------- */
const FORMATOS = [
  { cmd: "bold", rotulo: "N", titulo: "Negrito (Ctrl+B)", cls: "font-black" },
  { cmd: "italic", rotulo: "I", titulo: "Itálico (Ctrl+I)", cls: "italic font-serif font-bold" },
  { cmd: "underline", rotulo: "S", titulo: "Sublinhado (Ctrl+U)", cls: "underline font-bold" },
] as const;

function BarraFormatacao({ raiz }: { raiz: React.RefObject<HTMLDivElement | null> }) {
  const [ativo, setAtivo] = useState<Record<string, boolean>>({});
  const [dentro, setDentro] = useState(false);

  useEffect(() => {
    const atualizar = () => {
      const sel = document.getSelection();
      const no = sel?.anchorNode ?? null;
      const ok = !!(no && raiz.current?.contains(no));
      setDentro(ok);
      if (!ok) return setAtivo({});
      const st: Record<string, boolean> = {};
      FORMATOS.forEach((f) => {
        try {
          st[f.cmd] = document.queryCommandState(f.cmd);
        } catch {
          st[f.cmd] = false;
        }
      });
      setAtivo(st);
    };
    document.addEventListener("selectionchange", atualizar);
    return () => document.removeEventListener("selectionchange", atualizar);
  }, [raiz]);

  return (
    <span
      className={`flex overflow-hidden rounded-lg border shadow-sm ${dentro ? "border-verde-600" : "border-slate-200 opacity-60"}`}
      title={dentro ? "" : "Selecione um trecho da folha para formatar"}
    >
      {FORMATOS.map((f) => (
        <button
          key={f.cmd}
          type="button"
          title={f.titulo}
          disabled={!dentro}
          // mantém a seleção do texto ao clicar no botão
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            document.execCommand("styleWithCSS", false, "false");
            document.execCommand(f.cmd);
            setAtivo((a) => ({ ...a, [f.cmd]: document.queryCommandState(f.cmd) }));
          }}
          className={`h-8 w-9 border-r border-slate-200 text-[15px] last:border-r-0 ${f.cls} ${
            ativo[f.cmd] ? "bg-verde-800 text-white" : "bg-white text-verde-950 hover:bg-verde-50"
          } disabled:cursor-not-allowed`}
        >
          {f.rotulo}
        </button>
      ))}
    </span>
  );
}
