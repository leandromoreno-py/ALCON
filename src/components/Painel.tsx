"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { compararLeito } from "@/lib/parsePacientes";
import { compararListas } from "@/lib/comparar";
import { brParaIso, isoParaBr } from "@/lib/alta/regras";
import { COLUNAS_PACIENTE, type LinhaPaciente, type Paciente } from "@/lib/types";
import ModalAlta, { type Rascunho } from "./ModalAlta";
import ModalImportacao from "./ModalImportacao";
import ControlePapeis from "./ControlePapeis";
import ModalDivisao from "./ModalDivisao";
import ModalEQuali from "./equali/ModalEQuali";
import ModalTutorial from "./ModalTutorial";
import type { Sessao } from "./acesso/Acesso";
import AtalhosApps from "@/components/acesso/AtalhosApps";
import { ModalHistorico, ModalUsuarios } from "./acesso/PainelAdmin";
import { TEMAS } from "./acesso/tema";
import { arquivo } from "@/lib/caminho";
import type { DadosExtras } from "@/lib/equali/formularios";
import { estiloCor, iniciais as iniciaisDe, primeiroNome, type Divisao, type Responsavel } from "@/lib/divisao";
import { aplicarControle, hojeFortaleza, todosFinalizados, type Estado, type PapelId, type Situacao } from "@/lib/controle";
import Relogio from "./Relogio";

type Filtro = "todas" | "pendentes" | "emitidas" | "papeis";

/** Ao sair da lista, a paciente perde também o rascunho e as edições salvas. */
const SAIDA = () => ({ ativo: false, alta_em: new Date().toISOString(), alta_dados: null, alta_emitida_em: null, controle: null, dados_extras: null });

/** Colunas: celular (2) · tablet/notebook (5, controle na 2ª faixa) · tela larga (6, tudo numa faixa) */
const GRADE =
  "grid-cols-[96px_minmax(0,1fr)] md:grid-cols-[104px_minmax(0,1fr)_118px_176px_104px] min-[112rem]:grid-cols-[104px_minmax(200px,1fr)_minmax(570px,1.4fr)_118px_176px_100px]";

export default function Painel({
  pacientesIniciais,
  erroInicial,
  usuario,
  demo = false,
  sessao,
}: {
  pacientesIniciais: Paciente[];
  erroInicial: string | null;
  usuario: string;
  demo?: boolean;
  /** Quem entrou (login unificado); ausente na demonstração */
  sessao?: Sessao;
}) {
  const [equipe, setEquipe] = useState<null | "usuarios" | "historico">(null);
  const [pacientes, setPacientes] = useState(pacientesIniciais);
  const [selecionado, setSelecionado] = useState<Paciente | null>(null);
  const [admitindo, setAdmitindo] = useState<null | "admissao" | "renovacao">(null);
  /** Desfazer a última renovação de lista (vale por 30 s) */
  const [desfazer, setDesfazer] = useState<{ ate: number; texto: string; restaurar: () => Promise<void> } | null>(null);
  const [agoraSeg, setAgoraSeg] = useState(0);
  const [desfazendo, setDesfazendo] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  // Divisão dos leitos entre os usuários
  const [responsaveis, setResponsaveis] = useState<Responsavel[]>([]);
  const [divisao, setDivisao] = useState<Divisao>({});
  const [dividindo, setDividindo] = useState(false);
  const [equali, setEquali] = useState(false);
  const [tutorial, setTutorial] = useState(false);
  /** id do responsável, "sem" (sem responsável) ou null (todos) */
  const [filtroResp, setFiltroResp] = useState<string | null>(null);
  const [menuAberto, setMenuAberto] = useState(false);
  // Layout de celular (página inteira e popup). Preferência guardada no aparelho; sem preferência, segue a largura da tela.
  const [celular, setCelular] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      let pref: string | null = null;
      try {
        pref = localStorage.getItem("alcon-celular");
      } catch {}
      setCelular(pref !== null ? pref === "1" : window.innerWidth < 768);
    }, 0);
    return () => clearTimeout(t);
  }, []);
  function alternarCelular() {
    setCelular((c) => {
      try {
        localStorage.setItem("alcon-celular", c ? "0" : "1");
      } catch {}
      return !c;
    });
  }
  /** Escolhe as classes do layout normal (responsivo) ou do layout de celular. */
  const L = (normal: string, cel: string) => (celular ? cel : normal);
  // Data de hoje (Fortaleza): à meia-noite os papéis voltam a "Pendente"
  const [hoje, setHoje] = useState(hojeFortaleza);
  useEffect(() => {
    const id = setInterval(() => setHoje(hojeFortaleza()), 60_000);
    return () => clearInterval(id);
  }, []);
  // Modo "Edição": selecionar leitos para excluir da lista
  const [editando, setEditando] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(
    erroInicial ? { tipo: "erro", texto: `Erro ao carregar pacientes: ${erroInicial}` } : null
  );

  const carregarDivisao = useCallback(async () => {
    if (demo) return;
    const supabase = createClient();
    const [r, d] = await Promise.all([
      supabase.from("responsaveis").select("id, nome, cor").order("criado_em"),
      supabase.from("divisao_leitos").select("leito, responsavel_id"),
    ]);
    if (!r.error && r.data) setResponsaveis(r.data as Responsavel[]);
    if (!d.error && d.data) setDivisao(Object.fromEntries(d.data.map((x) => [x.leito, x.responsavel_id as string])));
  }, [demo]);

  // Multiusuário: qualquer mudança feita por outra pessoa atualiza a lista na hora.
  useEffect(() => {
    if (demo) return;
    const supabase = createClient();
    let fila: ReturnType<typeof setTimeout> | undefined;
    const atualizar = () => {
      clearTimeout(fila);
      fila = setTimeout(async () => {
        const { data, error } = await supabase.from("pacientes").select(COLUNAS_PACIENTE).eq("ativo", true);
        if (!error && data) setPacientes(data as Paciente[]);
      }, 300);
    };
    const canal = supabase
      .channel("pacientes-ao-vivo")
      .on("postgres_changes", { event: "*", schema: "public", table: "pacientes" }, atualizar)
      .on("postgres_changes", { event: "*", schema: "public", table: "responsaveis" }, () => carregarDivisao())
      .on("postgres_changes", { event: "*", schema: "public", table: "divisao_leitos" }, () => carregarDivisao())
      .subscribe();
    const inicial = setTimeout(carregarDivisao, 0);
    window.addEventListener("focus", atualizar);
    return () => {
      clearTimeout(fila);
      clearTimeout(inicial);
      window.removeEventListener("focus", atualizar);
      supabase.removeChannel(canal);
    };
  }, [demo, carregarDivisao]);

  const emitidas = pacientes.filter((p) => p.alta_emitida_em).length;
  const papeisPendentes = pacientes.filter((p) => !todosFinalizados(p.controle, hoje)).length;

  // Leitos ocupados (um quadradinho por leito; RN fica no leito da mãe)
  const leitosOcupados = useMemo(() => {
    const m = new Map<string, boolean>();
    pacientes.forEach((p) => m.set(p.leito, (m.get(p.leito) ?? false) || /^RN\b/.test(p.nome)));
    return [...m.entries()].map(([leito, rn]) => ({ leito, rn }));
  }, [pacientes]);
  const respPorId = useMemo(() => new Map(responsaveis.map((r) => [r.id, r])), [responsaveis]);
  const leitosDe = (id: string) => leitosOcupados.filter((l) => divisao[l.leito] === id).length;
  const leitosSemResp = leitosOcupados.filter((l) => !respPorId.has(divisao[l.leito] ?? "")).length;

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return pacientes
      .filter((p) =>
        filtro === "pendentes"
          ? !p.alta_emitida_em
          : filtro === "emitidas"
            ? !!p.alta_emitida_em
            : filtro === "papeis"
              ? !todosFinalizados(p.controle, hoje)
              : true
      )
      .filter((p) => {
        if (!filtroResp) return true;
        const r = divisao[p.leito];
        return filtroResp === "sem" ? !r || !responsaveis.some((x) => x.id === r) : r === filtroResp;
      })
      .filter(
        (p) =>
          !termo ||
          p.nome.toLowerCase().includes(termo) ||
          p.leito.toLowerCase().includes(termo) ||
          p.prontuario.toLowerCase().includes(termo)
      )
      .sort((a, b) => compararLeito(a.leito, b.leito));
  }, [pacientes, busca, filtro, hoje, filtroResp, divisao, responsaveis]);


  /**
   * Admissão por comparação com a lista atual:
   * - está nas duas (prontuário ou nome) → permanece, mantendo rascunho, evolução e papéis;
   * - só na nova → admissão;
   * - só na atual → alta (sai do quadro), se "substituir" estiver marcado.
   */
  async function admitir(linhas: LinhaPaciente[], { substituir, renovacao }: { substituir: boolean; renovacao: boolean }) {
    const { permanecem: perm, admissoes, altas } = compararListas(pacientes, linhas);
    // Admissão simples: só acrescenta (quem já está no quadro não é tocada, ninguém sai)
    const permanecem = renovacao ? perm : [];
    if (!renovacao) substituir = false;
    const dadosDe = (l: LinhaPaciente) => ({
      leito: l.leito,
      prontuario: l.prontuario,
      nome: l.nome,
      ...(l.data_internacao ? { data_internacao: l.data_internacao } : {}),
    });

    if (demo) {
      const agora = new Date().toISOString();
      if (renovacao) {
        const antes = pacientes;
        const rascAntes = new Map(rascunhosDemo.current);
        oferecerDesfazer(`${admissoes.length} admissão(ões) · ${permanecem.length} permanecem${substituir ? ` · ${altas.length} alta(s)` : ""}`, async () => {
          setPacientes(antes);
          rascunhosDemo.current = rascAntes;
        });
      }
      const atualizados = new Map(permanecem.map((x) => [x.atual.id, dadosDe(x.linha)]));
      const saem = new Set(substituir ? altas.map((a) => a.id) : []);
      setPacientes((lista) => [
        ...lista.filter((p) => !saem.has(p.id)).map((p) => (atualizados.has(p.id) ? { ...p, ...atualizados.get(p.id)! } : p)),
        ...admissoes.map((l) => ({
          ...dadosDe(l),
          id: l.prontuario,
          ativo: true,
          admitido_em: agora,
          atualizado_em: agora,
          data_internacao: l.data_internacao ?? null,
          alta_emitida_em: null,
        })),
      ]);
      altas.forEach((a) => substituir && rascunhosDemo.current.delete(a.id));
      setAdmitindo(null);
      setMensagem({ tipo: "ok", texto: `${admissoes.length} admissão(ões) · ${permanecem.length} permanecem${substituir ? ` · ${altas.length} alta(s)` : ""}.` });
      return;
    }

    const supabase = createClient();
    const erros: string[] = [];

    // Renovação: guarda as linhas completas como estavam, para poder desfazer
    let fotoIds: Record<string, unknown>[] = [];
    let fotoPront: Record<string, unknown>[] = [];
    if (renovacao) {
      const ids = [...permanecem.map((x) => x.atual.id), ...(substituir ? altas.map((a) => a.id) : [])];
      const pront = admissoes.map((l) => l.prontuario);
      const vazio = { data: [] as Record<string, unknown>[], error: null };
      const [r1, r2] = await Promise.all([
        ids.length ? supabase.from("pacientes").select("*").in("id", ids) : Promise.resolve(vazio),
        pront.length ? supabase.from("pacientes").select("*").in("prontuario", pront) : Promise.resolve(vazio),
      ]);
      if (r1.error || r2.error) {
        setMensagem({ tipo: "erro", texto: `Não foi possível preparar o desfazer: ${(r1.error ?? r2.error)!.message}. Nada foi alterado.` });
        return;
      }
      fotoIds = (r1.data ?? []) as Record<string, unknown>[];
      fotoPront = (r2.data ?? []) as Record<string, unknown>[];
    }
    // 1) Altas primeiro (libera prontuários/leitos)
    if (substituir && altas.length) {
      const { error } = await supabase.from("pacientes").update(SAIDA()).in("id", altas.map((a) => a.id));
      if (error) erros.push(`altas: ${error.message}`);
    }
    // 2) Permanecem: atualiza leito/nome/data (e o prontuário, se a paciente foi reconhecida pelo nome)
    for (const x of permanecem) {
      const { error } = await supabase.from("pacientes").update(dadosDe(x.linha)).eq("id", x.atual.id);
      if (error) erros.push(`${x.linha.nome}: ${error.message}`);
    }
    // 3) Admissões (se o prontuário já existia como inativo, é reativado do zero)
    if (admissoes.length) {
      const agora = new Date().toISOString();
      const { error } = await supabase.from("pacientes").upsert(
        admissoes.map((l) => ({
          ...dadosDe(l),
          data_internacao: l.data_internacao ?? null,
          ativo: true,
          alta_em: null,
          alta_dados: null,
          alta_emitida_em: null,
          controle: null,
          dados_extras: null,
          admitido_em: agora,
        })),
        { onConflict: "prontuario" }
      );
      if (error) erros.push(`admissões: ${error.message}`);
    }

    if (renovacao) {
      const prontNovos = admissoes.map((l) => l.prontuario);
      const existiam = new Set(fotoPront.map((r) => r.prontuario as string));
      oferecerDesfazer(`${admissoes.length} admissão(ões) · ${permanecem.length} permanecem${substituir ? ` · ${altas.length} alta(s)` : ""}`, async () => {
        const sb = createClient();
        // 1) admitidas que não existiam antes saem do quadro
        const novas = prontNovos.filter((p) => !existiam.has(p));
        if (novas.length) {
          const { error } = await sb.from("pacientes").update(SAIDA()).in("prontuario", novas);
          if (error) throw error;
        }
        // 2) quem existia volta exatamente como estava (alta, permanência ou reativação)
        const linhas = [...fotoPront, ...fotoIds];
        if (linhas.length) {
          const { error } = await sb.from("pacientes").upsert(linhas, { onConflict: "id" });
          if (error) throw error;
        }
        await recarregar();
      });
    }

    await recarregar();
    setAdmitindo(null);
    setMensagem(
      erros.length
        ? { tipo: "erro", texto: `Lista atualizada com erros — ${erros.slice(0, 3).join("; ")}` }
        : { tipo: "ok", texto: `${admissoes.length} admissão(ões) · ${permanecem.length} permanecem${substituir ? ` · ${altas.length} alta(s)` : ""}.` }
    );
  }

  function oferecerDesfazer(texto: string, restaurar: () => Promise<void>) {
    setDesfazer({ ate: Date.now() + 30_000, texto, restaurar });
  }

  // Contagem regressiva do "Desfazer" (some sozinho após 30 s)
  useEffect(() => {
    if (!desfazer) return;
    const tick = () => {
      const resta = Math.ceil((desfazer.ate - Date.now()) / 1000);
      if (resta <= 0) setDesfazer(null);
      else setAgoraSeg(resta);
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [desfazer]);

  async function executarDesfazer() {
    if (!desfazer || desfazendo) return;
    setDesfazendo(true);
    try {
      await desfazer.restaurar();
      setMensagem({ tipo: "ok", texto: "Renovação desfeita: a lista voltou a ser como era antes." });
    } catch (e) {
      setMensagem({ tipo: "erro", texto: `Não foi possível desfazer: ${(e as Error).message}` });
    }
    setDesfazer(null);
    setDesfazendo(false);
  }

  /** Rascunho guardado só na memória quando em demonstração. */
  const rascunhosDemo = useRef<Map<string, Rascunho>>(new Map());

  async function carregarRascunho(p: Paciente): Promise<Rascunho | null> {
    if (demo) return rascunhosDemo.current.get(p.id) ?? null;
    if (!p.tem_rascunho) return null;
    const { data, error } = await createClient().from("pacientes").select("alta_dados").eq("id", p.id).single();
    if (error) throw error;
    return (data?.alta_dados as Rascunho | null) ?? null;
  }

  async function gravar(p: Paciente, mudancas: Record<string, unknown>, rascunho: Rascunho | null) {
    if (demo) {
      if (rascunho) rascunhosDemo.current.set(p.id, rascunho);
      else rascunhosDemo.current.delete(p.id);
    } else {
      const { error } = await createClient().from("pacientes").update(mudancas).eq("id", p.id);
      if (error) throw error;
    }
    const local = { ...mudancas, tem_rascunho: rascunho ? p.prontuario : null, destaques: rascunho?.destaques ?? null };
    delete (local as Record<string, unknown>).alta_dados;
    setPacientes((lista) => lista.map((x) => (x.id === p.id ? { ...x, ...local } : x)));
  }

  /** Salvamento automático do rascunho (formulário + folhas editadas). */
  async function salvarRascunho(p: Paciente, r: Rascunho) {
    const iso = brParaIso(r.dataInternacao);
    await gravar(p, { alta_dados: r, ...(iso ? { data_internacao: iso } : {}) }, r);
  }

  /** Ao imprimir: salva e marca como emitido. */
  async function salvarAlta(p: Paciente, r: Rascunho) {
    const iso = brParaIso(r.dataInternacao);
    await gravar(p, { alta_dados: r, alta_emitida_em: new Date().toISOString(), ...(iso ? { data_internacao: iso } : {}) }, r);
  }

  /** Apaga o rascunho da nuvem. */
  async function limparRascunho(p: Paciente) {
    await gravar(p, { alta_dados: null, alta_emitida_em: null }, null);
  }

  /** Muda a situação ou o estado de um papel (aparece na hora; grava no banco de forma atômica). */
  async function mudarControle(p: Paciente, mud: { situacao?: Situacao; papel?: PapelId; estado?: Estado; texto?: string }) {
    setPacientes((lista) => lista.map((x) => (x.id === p.id ? { ...x, controle: aplicarControle(x.controle, hoje, mud) } : x)));
    if (demo) return;
    const { data, error } = await createClient().rpc("alcon_controle", {
      p_id: p.id,
      p_situacao: mud.situacao ?? null,
      p_papel: mud.papel ?? null,
      p_estado: mud.estado ?? null,
      p_texto: mud.texto ?? null,
    });
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao salvar o controle: ${error.message}` });
      await recarregar();
      return;
    }
    setPacientes((lista) => lista.map((x) => (x.id === p.id ? { ...x, controle: data } : x)));
  }

  /* ---------- E-Quali: dados extras da paciente ---------- */
  async function salvarExtras(p: Paciente, extras: DadosExtras) {
    if (!demo) {
      const { error } = await createClient().from("pacientes").update({ dados_extras: extras }).eq("id", p.id);
      if (error) throw error;
    }
    setPacientes((lista) => lista.map((x) => (x.id === p.id ? { ...x, dados_extras: extras } : x)));
  }

  /* ---------- Divisão ---------- */
  async function adicionarResponsavel(nome: string, cor: string): Promise<Responsavel | null> {
    if (demo) {
      const novo = { id: `demo-${Date.now()}`, nome, cor };
      setResponsaveis((l) => [...l, novo]);
      return novo;
    }
    const { data, error } = await createClient().from("responsaveis").insert({ nome, cor }).select("id, nome, cor").single();
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao adicionar usuário: ${error.message}` });
      return null;
    }
    setResponsaveis((l) => (l.some((x) => x.id === data.id) ? l : [...l, data as Responsavel]));
    return data as Responsavel;
  }

  async function removerResponsavel(id: string) {
    setResponsaveis((l) => l.filter((r) => r.id !== id));
    setDivisao((d) => Object.fromEntries(Object.entries(d).filter(([, r]) => r !== id)));
    if (filtroResp === id) setFiltroResp(null);
    if (demo) return;
    const { error } = await createClient().from("responsaveis").delete().eq("id", id);
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao remover usuário: ${error.message}` });
      carregarDivisao();
    }
  }

  async function atribuirLeitos(leitos: string[], responsavelId: string | null) {
    setDivisao((d) => {
      const n = { ...d };
      leitos.forEach((l) => (responsavelId ? (n[l] = responsavelId) : delete n[l]));
      return n;
    });
    if (demo) return;
    const supabase = createClient();
    const { error } = responsavelId
      ? await supabase
          .from("divisao_leitos")
          .upsert(leitos.map((leito) => ({ leito, responsavel_id: responsavelId, atualizado_em: new Date().toISOString() })), { onConflict: "leito" })
      : await supabase.from("divisao_leitos").delete().in("leito", leitos);
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao salvar a divisão: ${error.message}` });
      carregarDivisao();
    }
  }

  async function limparDivisao() {
    setDivisao({});
    setFiltroResp(null);
    if (demo) return;
    const { error } = await createClient().from("divisao_leitos").delete().neq("leito", "");
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao limpar a divisão: ${error.message}` });
      carregarDivisao();
    }
  }

  function sairDaEdicao() {
    setEditando(false);
    setMarcados(new Set());
    setConfirmandoExclusao(false);
  }

  function alternarMarcado(id: string) {
    setConfirmandoExclusao(false);
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  /** Exclui da lista (o registro fica no banco como inativo; colar de novo readmite). */
  async function excluirMarcados() {
    const ids = [...marcados];
    if (!ids.length) return;
    if (!demo) {
      const { error } = await createClient()
        .from("pacientes")
        .update(SAIDA())
        .in("id", ids);
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao excluir: ${error.message}` });
        return;
      }
    }
    const fora = new Set(ids);
    ids.forEach((id) => rascunhosDemo.current.delete(id));
    setPacientes((lista) => lista.filter((p) => !fora.has(p.id)));
    setMensagem({ tipo: "ok", texto: `${ids.length} paciente(s) excluída(s) da lista.` });
    sairDaEdicao();
  }

  async function darAlta(p: Paciente) {
    if (!demo) {
      const { error } = await createClient()
        .from("pacientes")
        .update(SAIDA())
        .eq("id", p.id);
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao retirar da lista: ${error.message}` });
        return;
      }
    }
    rascunhosDemo.current.delete(p.id);
    setPacientes((lista) => lista.filter((x) => x.id !== p.id));
    setMensagem({ tipo: "ok", texto: `${p.nome} saiu da lista.` });
  }

  async function recarregar() {
    const { data, error } = await createClient().from("pacientes").select(COLUNAS_PACIENTE).eq("ativo", true);
    if (error) setMensagem({ tipo: "erro", texto: error.message });
    else setPacientes(data as Paciente[]);
  }



  const iniciais = (sessao ? sessao.perfil.nome.split(/\s+/).filter(Boolean).map((p) => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join("") : usuario.slice(0, 2)).toUpperCase();

  return (
    <div className="flex min-h-screen">
      {/* ================= Barra lateral ================= */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-verde-900 text-white transition-transform ${L("lg:sticky lg:top-0 lg:h-screen lg:translate-x-0", "")} ${
          menuAberto ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-3 px-5 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={arquivo("/icone-alcon.svg")} alt="ALCON" className="h-10 w-10 shrink-0 rounded-xl shadow" />
          <div>
            <p className="font-bold tracking-wide">ALCON</p>
            <p className="text-xs text-verde-300">Sistema de alta obstétrica</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          <button
            onClick={() => {
              setFiltro("todas");
              setMenuAberto(false);
            }}
            className="flex w-full items-center justify-between rounded-lg bg-verde-700 px-3 py-2.5 text-left text-sm font-semibold shadow-inner"
          >
            Quadro de pacientes
            <span className="rounded-full bg-white/15 px-2 text-xs">{pacientes.length}</span>
          </button>
          <button
            onClick={() => {
              setFiltro("pendentes");
              setMenuAberto(false);
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-verde-100 hover:bg-white/5"
          >
            Alta pendente
            {pacientes.length - emitidas > 0 && (
              <span className="rounded-full bg-verde-300 px-2 text-xs font-bold text-verde-950">{pacientes.length - emitidas}</span>
            )}
          </button>
          <button
            onClick={() => {
              setFiltro("papeis");
              setMenuAberto(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm hover:bg-white/5 ${filtro === "papeis" ? "bg-white/10 text-white" : "text-verde-100"}`}
          >
            Papéis pendentes
            {papeisPendentes > 0 && <span className="rounded-full bg-amber-400 px-2 text-xs font-bold text-verde-950">{papeisPendentes}</span>}
          </button>
          <button
            onClick={() => {
              setFiltro("emitidas");
              setMenuAberto(false);
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-verde-100 hover:bg-white/5"
          >
            Documentos emitidos
            <span className="text-xs text-verde-300">{emitidas}</span>
          </button>
          <p className="px-3 pt-4 pb-1 text-[10px] font-extrabold tracking-[0.12em] text-verde-600">DOCUMENTOS</p>
          <button
            onClick={() => {
              setEquali(true);
              setMenuAberto(false);
            }}
            className="flex w-full items-center gap-2 rounded-lg bg-gradient-to-r from-amber-400 to-orange-400 px-3 py-2.5 text-left text-sm font-extrabold text-verde-950 shadow hover:brightness-105"
          >
            ⚡ E-Quali 2.0 turbo
          </button>
        </nav>
        {sessao && (
          <div className="space-y-1 px-3 pb-2">
            <p className="px-3 pt-2 pb-1 text-[10px] font-extrabold tracking-[0.12em] text-verde-600">EQUIPE</p>
            <button
              onClick={() => {
                setEquipe("historico");
                setMenuAberto(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-verde-100 hover:bg-white/5"
            >
              ↺ Histórico de alterações
            </button>
            {sessao.perfil.admin && (
              <button
                onClick={() => {
                  setEquipe("usuarios");
                  setMenuAberto(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-verde-100 hover:bg-white/5"
              >
                👥 Usuários <span className="ml-auto rounded bg-verde-100 px-1.5 text-[10px] font-bold text-verde-950">ADMIN</span>
              </button>
            )}
          </div>
        )}
        <AtalhosApps atual="alcon" corRotulo="var(--color-verde-600)" corTexto="var(--color-verde-100)" corSuave="var(--color-verde-300)" />
        <div className="px-3 pb-2">
          <button
            onClick={() => {
              setTutorial(true);
              setMenuAberto(false);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg border border-verde-600/60 px-3 py-2.5 text-left text-sm font-semibold text-verde-100 hover:bg-white/5"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-verde-100 text-[10px] text-verde-950">▶</span>
            Tutorial
            <span className="ml-auto text-[10px] font-bold tracking-wider text-verde-300 uppercase">vídeo</span>
          </button>
        </div>
        <div className="flex items-center gap-3 border-t border-white/10 px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-verde-600 text-xs font-bold">{iniciais}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{usuario}</p>
            <p className="flex items-center gap-1.5 text-xs text-verde-300">
              <span className={`h-1.5 w-1.5 rounded-full ${demo ? "bg-amber-400" : "bg-emerald-400"}`} />
              {demo ? "Demonstração" : sessao ? `${sessao.perfil.login}${sessao.perfil.admin ? " · admin" : ""}` : "Ao vivo · compartilhado"}
            </p>
          </div>
          {sessao && (
            <button onClick={sessao.sair} title="Sair da conta" className="shrink-0 rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-verde-100 hover:bg-white/10">
              Sair
            </button>
          )}
        </div>
      </aside>
      {menuAberto && <div className={`fixed inset-0 z-30 bg-black/40 ${L("lg:hidden", "")}`} onClick={() => setMenuAberto(false)} />}

      {/* ================= Conteúdo ================= */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className={`flex flex-wrap items-center ${L("gap-3 px-4 py-3 sm:px-6", "gap-2 px-3 py-2.5")}`}>
            <button onClick={() => setMenuAberto(true)} className={`rounded-lg border border-slate-200 px-2.5 py-1.5 ${L("lg:hidden", "")}`} aria-label="Menu">
              ☰
            </button>
            <div className="mr-2">
              <h1 className="text-xl font-extrabold tracking-[0.18em] text-verde-950">ALCON</h1>
              <p className="text-xs text-slate-500">
                <Relogio /> · {pacientes.length} paciente(s) ativa(s)
              </p>
            </div>

            <input
              type="search"
              placeholder="Buscar por nome, leito ou prontuário…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className={`inp order-last basis-full ${L("md:order-none md:w-auto md:min-w-32 md:flex-1 md:basis-0", "")}`}
            />

            {/* Barra de comandos — novos comandos entram aqui */}
            <div className={`${L("flex", "hidden")} overflow-hidden rounded-lg border border-slate-200 text-sm`}>
              {(
                [
                  ["todas", "Todas", pacientes.length],
                  ["pendentes", "Pendentes", pacientes.length - emitidas],
                  ["emitidas", "Emitidas", emitidas],
                ] as [Filtro, string, number][]
              ).map(([f, rot, n]) => (
                <button
                  key={f}
                  onClick={() => setFiltro(f)}
                  className={`px-3 py-1.5 ${filtro === f ? "bg-verde-50 font-semibold text-verde-800" : "text-slate-600 hover:bg-slate-50"}`}
                >
                  {rot} <span className="text-xs opacity-60">{n}</span>
                </button>
              ))}
            </div>
            <button
              onClick={alternarCelular}
              aria-pressed={celular}
              title={celular ? "Voltar ao layout de computador" : "Layout para celular"}
              className={`rounded-lg px-2 py-1.5 text-base leading-none ${celular ? "ml-auto bg-verde-100 text-verde-900" : "text-slate-400 hover:bg-slate-100 hover:text-slate-600"}`}
            >
              {celular ? "🖥" : "📱"}
            </button>
            <button
              onClick={() => setDividindo(true)}
              className={`rounded-lg border border-verde-800 bg-verde-100 text-sm font-semibold text-verde-950 shadow-sm hover:bg-verde-300/60 ${L("px-3 py-2 min-[100rem]:px-4", "px-2.5 py-1.5")}`}
              title="Divisão dos leitos"
            >
              ▦<span className={celular ? "hidden" : "hidden min-[100rem]:inline"}> Divisão</span>
            </button>
            <button
              onClick={() => (editando ? sairDaEdicao() : setEditando(true))}
              aria-pressed={editando}
              title="Editar / excluir leitos"
              className={`rounded-lg border px-3 py-2 text-sm font-semibold shadow-sm min-[100rem]:px-4 ${
                editando ? "border-verde-800 bg-verde-100 text-verde-950" : "border-verde-300 bg-white text-verde-800 hover:bg-verde-50"
              }`}
            >
              {editando ? "✓ Concluir" : (
                <>
                  ✎<span className={celular ? "hidden" : "hidden min-[100rem]:inline"}> Edição</span>
                </>
              )}
            </button>
            <button
              onClick={() => setAdmitindo("renovacao")}
              title="Compara a lista completa do dia com a atual: admissão · permanece · alta"
              className="rounded-lg border border-verde-800 bg-white px-4 py-2 text-sm font-semibold text-verde-900 shadow-sm hover:bg-verde-50"
            >
              ↻ Renovar<span className={celular ? "hidden" : "hidden min-[100rem]:inline"}> lista</span>
            </button>
            <button
              onClick={() => setAdmitindo("admissao")}
              title="Só acrescenta pacientes novas; ninguém sai do quadro"
              className="rounded-lg bg-verde-900 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-verde-800"
            >
              {celular ? "+ Admitir" : "+ Admissão"}
            </button>
          </div>
          {/* Legenda da divisão dos leitos */}
          <div className={`flex items-center gap-2 border-t border-slate-200 bg-verde-50 py-2 text-[12.5px] ${L("flex-wrap px-4 sm:px-6", "flex-nowrap overflow-x-auto px-3 whitespace-nowrap")}`}>
            <span className="mr-1 text-[10.5px] font-bold tracking-wider text-verde-600">DIVISÃO</span>
            {responsaveis.length === 0 ? (
              <button onClick={() => setDividindo(true)} className="text-verde-700 underline-offset-2 hover:underline">
                Nenhum responsável cadastrado — clique em ▦ Divisão para dividir os leitos
              </button>
            ) : (
              <>
                {responsaveis.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setFiltroResp(filtroResp === r.id ? null : r.id)}
                    aria-pressed={filtroResp === r.id}
                    className={`inline-flex items-center gap-1.5 rounded-full border bg-white py-0.5 pr-2.5 pl-0.5 font-semibold ${
                      filtroResp === r.id ? "border-verde-950 ring-2 ring-verde-300" : "border-slate-200 hover:border-slate-300"
                    }`}
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 text-[9px] font-extrabold" style={estiloCor(r.cor)}>
                      {iniciaisDe(r.nome)}
                    </span>
                    {r.nome}
                    <span className="font-medium text-slate-500">{leitosDe(r.id)}</span>
                  </button>
                ))}
                <button
                  onClick={() => setFiltroResp(filtroResp === "sem" ? null : "sem")}
                  aria-pressed={filtroResp === "sem"}
                  className={`inline-flex items-center gap-1.5 rounded-full border bg-white py-0.5 pr-2.5 pl-0.5 font-semibold ${
                    filtroResp === "sem" ? "border-verde-950 ring-2 ring-verde-300" : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <span className="h-5 w-5 rounded-full border-[1.5px] border-dashed border-slate-400" />
                  Sem responsável
                  <span className="font-medium text-slate-500">{leitosSemResp}</span>
                </button>
                <span className="ml-auto text-xs text-verde-600">
                  {filtroResp ? (
                    <button onClick={() => setFiltroResp(null)} className="font-semibold underline-offset-2 hover:underline">
                      ✕ mostrar todos
                    </button>
                  ) : (
                    "clique num nome para ver só os leitos dele"
                  )}
                </span>
              </>
            )}
          </div>
          {editando && (
            <div className="flex flex-wrap items-center gap-3 border-t border-verde-300 bg-verde-100 px-4 py-2.5 text-sm sm:px-6">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-verde-950">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-verde-800"
                  checked={visiveis.length > 0 && visiveis.every((p) => marcados.has(p.id))}
                  onChange={(e) => {
                    setConfirmandoExclusao(false);
                    setMarcados(e.target.checked ? new Set(visiveis.map((p) => p.id)) : new Set());
                  }}
                />
                Selecionar todos{busca || filtro !== "todas" ? " (filtrados)" : ""}
              </label>
              <span className="text-verde-800">{marcados.size} selecionado(s)</span>
              <div className="ml-auto flex items-center gap-2">
                {confirmandoExclusao ? (
                  <>
                    <span className="font-medium text-red-800">Excluir {marcados.size} paciente(s) da lista?</span>
                    <button onClick={() => setConfirmandoExclusao(false)} className="rounded-md px-3 py-1.5 text-slate-700 hover:bg-white/60">
                      Cancelar
                    </button>
                    <button onClick={excluirMarcados} className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700">
                      Sim, excluir
                    </button>
                  </>
                ) : (
                  <button
                    disabled={marcados.size === 0}
                    onClick={() => setConfirmandoExclusao(true)}
                    className="rounded-md bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                  >
                    Excluir selecionados
                  </button>
                )}
              </div>
            </div>
          )}
          {desfazer && (
            <div className={`flex items-center gap-3 border-t border-amber-300 bg-amber-50 py-2 text-sm text-amber-950 ${L("px-4 sm:px-6", "px-3")}`}>
              <span className="text-lg leading-none">↻</span>
              <span className="min-w-0 flex-1">
                <b>Lista renovada</b> <span className="text-amber-800">— {desfazer.texto}</span>
              </span>
              <span className="relative h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-amber-200 max-sm:hidden">
                <span className="absolute inset-y-0 left-0 bg-amber-500 transition-[width] duration-200" style={{ width: `${(agoraSeg / 30) * 100}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right text-xs font-bold tabular-nums text-amber-800">{agoraSeg}s</span>
              <button
                onClick={executarDesfazer}
                disabled={desfazendo}
                className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-white shadow hover:bg-amber-600 disabled:opacity-50"
              >
                {desfazendo ? "Desfazendo…" : "↶ Desfazer"}
              </button>
              <button onClick={() => setDesfazer(null)} className="shrink-0 text-amber-700 opacity-60 hover:opacity-100" title="Fechar">
                ×
              </button>
            </div>
          )}
          {demo && (
            <p className="border-t border-verde-100 bg-verde-50 px-6 py-1.5 text-xs text-verde-700">
              Ambiente de demonstração — nada é salvo no banco. Não insira dados reais de pacientes.
            </p>
          )}
        </header>

        <main className={L("px-4 py-5 sm:px-6", "px-2 py-3")}>
          {mensagem && (
            <div
              className={`mb-4 flex items-start justify-between gap-4 rounded-lg px-4 py-3 text-sm ${
                mensagem.tipo === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
              }`}
            >
              <span>{mensagem.texto}</span>
              <button onClick={() => setMensagem(null)} className="opacity-60 hover:opacity-100">×</button>
            </div>
          )}

          {pacientes.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-verde-100 bg-white px-6 py-16 text-center">
              <p className="mb-1 font-semibold text-verde-950">Nenhuma paciente na lista</p>
              <p className="mb-5 text-sm text-slate-500">
                Cole a lista do sistema (Leito, Nome, Prontuário) ou carregue um .txt.
              </p>
              <button onClick={() => setAdmitindo("admissao")} className="rounded-lg bg-verde-900 px-4 py-2 text-sm font-semibold text-white hover:bg-verde-800">
                Colar lista / carregar .txt
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(15,42,29,0.05)]">
              <div className={`hidden gap-x-4 rounded-t-2xl border-b border-slate-200 bg-slate-50/80 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 ${L("md:grid", "")} ${GRADE}`}>
                <span>Leito</span>
                <span>Paciente</span>
                <span className="hidden min-[112rem]:block">Controle · situação e papéis</span>
                <span>Prontuário · Internação</span>
                <span>Documentos</span>
                <span className="text-right">Ações</span>
              </div>
              {visiveis.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Nenhuma paciente encontrada.</p>}
              {visiveis.map((p) => (
                <div
                  key={p.id}
                  onClick={() => (editando ? alternarMarcado(p.id) : setSelecionado(p))}
                  className={`group relative grid cursor-pointer grid-flow-row-dense items-center gap-x-4 gap-y-2.5 border-b border-slate-100 px-5 py-3.5 transition last:rounded-b-2xl last:border-b-0 hover:bg-verde-50/60 ${L(GRADE, "grid-cols-[96px_minmax(0,1fr)] px-3")} ${
                    editando && marcados.has(p.id) ? "bg-verde-100/70" : ""
                  } ${todosFinalizados(p.controle, hoje) ? "" : "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-amber-400"}`}
                >
                  <span className="flex items-center gap-2">
                    {editando && (
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0 accent-verde-800"
                        checked={marcados.has(p.id)}
                        onChange={() => alternarMarcado(p.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Selecionar leito ${p.leito}`}
                      />
                    )}
                    {(() => {
                      const r = respPorId.get(divisao[p.leito] ?? "");
                      return r ? (
                        <span
                          className="flex h-11 w-fit min-w-16 flex-col items-center justify-center rounded-lg border-2 px-2 text-sm leading-none font-extrabold"
                          style={estiloCor(r.cor)}
                          title={`Responsável: ${r.nome}`}
                        >
                          {p.leito}
                          <span className="mt-1 max-w-16 truncate text-[9.5px] font-bold uppercase">{primeiroNome(r.nome)}</span>
                        </span>
                      ) : (
                        <span
                          className="flex h-11 w-fit min-w-16 items-center justify-center rounded-lg border-[1.5px] border-dashed border-slate-400 bg-white px-2 text-sm font-bold text-slate-600"
                          title="Sem responsável"
                        >
                          {p.leito}
                        </span>
                      );
                    })()}
                  </span>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold uppercase text-verde-950" title={p.nome}>
                      {/^RN\b/.test(p.nome) && (
                        <span className="shrink-0 rounded bg-pink-100 px-1.5 py-0.5 text-[10px] font-bold text-pink-700">RN</span>
                      )}
                      <span className={L("truncate", "line-clamp-2")}>{p.nome.replace(/^RN\s+/, "")}</span>
                    </p>
                    {p.destaques && p.destaques.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.destaques.map((d) => (
                          <span key={d.uid} className="rounded border-[1.5px] px-1.5 text-[10.5px] leading-4 font-extrabold" style={estiloCor(d.cor)}>
                            {d.texto}
                          </span>
                        ))}
                      </div>
                    )}
                    <p className={`text-xs text-slate-500 ${L("md:hidden", "")}`}>
                      Pront. {p.prontuario}
                      {p.data_internacao ? ` · int. ${isoParaBr(p.data_internacao)}` : ""}
                    </p>
                  </div>
                  {/* Controle: na 2ª faixa em telas menores, na mesma linha em telas largas */}
                  <div className={L("col-span-full md:col-span-4 md:col-start-2 min-[112rem]:col-span-1 min-[112rem]:col-start-auto", "col-span-full")}>
                    <ControlePapeis controle={p.controle} hoje={hoje} desativado={editando} aoMudar={(m) => mudarControle(p, m)} />
                  </div>
                  <span className={`hidden leading-tight ${L("md:block", "")}`}>
                    <span className="block font-mono text-sm text-slate-700">{p.prontuario}</span>
                    <span className="block text-xs text-slate-500">{isoParaBr(p.data_internacao) || "—"}</span>
                  </span>
                  <span className={L("col-start-2 md:col-start-auto", "col-start-2")}>
                    {p.alta_emitida_em ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-verde-100 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-verde-800 ring-1 ring-verde-300">
                        ✓ Emitidos {new Date(p.alta_emitida_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    ) : p.tem_rascunho ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-verde-50 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-verde-700 ring-1 ring-verde-300">
                        ✎ Rascunho salvo
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-amber-700 ring-1 ring-amber-200">
                        Alta pendente
                      </span>
                    )}
                  </span>
                  <span className={`hidden justify-end ${L("md:flex", "")}`}>
                    <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium whitespace-nowrap text-verde-800 shadow-sm group-hover:border-verde-600 group-hover:bg-verde-900 group-hover:text-white">
                      {editando ? (marcados.has(p.id) ? "Selecionada" : "Selecionar") : p.alta_emitida_em ? "Reabrir" : "Gerar alta"}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-right text-xs text-slate-500">
            {pacientes.length} leito(s) ocupado(s) · {papeisPendentes} com papéis pendentes · {emitidas} com documentos emitidos
          </p>
        </main>
      </div>

      {selecionado && (
        <ModalAlta
          celular={celular}
          key={selecionado.id}
          paciente={selecionado}
          aoFechar={() => setSelecionado(null)}
          carregarRascunho={carregarRascunho}
          aoRascunho={salvarRascunho}
          aoSalvar={salvarAlta}
          aoLimpar={limparRascunho}
          aoDarAlta={darAlta}
        />
      )}

      {sessao && equipe === "usuarios" && <ModalUsuarios supabase={createClient()} tema={TEMAS.alcon} eu={sessao.perfil} aoFechar={() => setEquipe(null)} />}
      {sessao && equipe === "historico" && <ModalHistorico supabase={createClient()} tema={TEMAS.alcon} aoFechar={() => setEquipe(null)} />}
      {tutorial && <ModalTutorial aoFechar={() => setTutorial(false)} celular={celular} />}
      {equali && <ModalEQuali pacientes={pacientes} aoFechar={() => setEquali(false)} aoSalvar={salvarExtras} celular={celular} />}

      {dividindo && (
        <ModalDivisao
          leitos={leitosOcupados}
          responsaveis={responsaveis}
          divisao={divisao}
          aoFechar={() => setDividindo(false)}
          aoAdicionar={adicionarResponsavel}
          aoRemover={removerResponsavel}
          aoAtribuir={atribuirLeitos}
          aoLimpar={limparDivisao}
        />
      )}

      {admitindo && (
        <ModalImportacao
          key={admitindo}
          modo={admitindo}
          atuais={pacientes}
          aoFechar={() => setAdmitindo(null)}
          aoConfirmar={(linhas, op) => admitir(linhas, { ...op, renovacao: admitindo === "renovacao" })}
        />
      )}
    </div>
  );
}
