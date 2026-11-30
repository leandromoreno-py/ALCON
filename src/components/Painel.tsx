"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { compararLeito, lerArquivoTexto, parsePacientes } from "@/lib/parsePacientes";
import { brParaIso, isoParaBr } from "@/lib/alta/regras";
import type { FormAlta } from "@/lib/alta/tipos";
import { COLUNAS_PACIENTE, type LinhaPaciente, type Paciente } from "@/lib/types";
import ModalAlta from "./ModalAlta";
import ModalImportacao from "./ModalImportacao";
import Relogio from "./Relogio";

type Importacao = { nomeArquivo: string; linhas: LinhaPaciente[]; avisos: string[] };
type Filtro = "todas" | "pendentes" | "emitidas";

export default function Painel({
  pacientesIniciais,
  erroInicial,
  usuario,
  demo = false,
}: {
  pacientesIniciais: Paciente[];
  erroInicial: string | null;
  usuario: string;
  demo?: boolean;
}) {
  const inputArquivo = useRef<HTMLInputElement>(null);
  const [pacientes, setPacientes] = useState(pacientesIniciais);
  const [selecionado, setSelecionado] = useState<Paciente | null>(null);
  const [importacao, setImportacao] = useState<Importacao | null>(null);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [menuAberto, setMenuAberto] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(
    erroInicial ? { tipo: "erro", texto: `Erro ao carregar pacientes: ${erroInicial}` } : null
  );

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
      .subscribe();
    window.addEventListener("focus", atualizar);
    return () => {
      clearTimeout(fila);
      window.removeEventListener("focus", atualizar);
      supabase.removeChannel(canal);
    };
  }, [demo]);

  const emitidas = pacientes.filter((p) => p.alta_emitida_em).length;

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return pacientes
      .filter((p) => (filtro === "pendentes" ? !p.alta_emitida_em : filtro === "emitidas" ? !!p.alta_emitida_em : true))
      .filter(
        (p) =>
          !termo ||
          p.nome.toLowerCase().includes(termo) ||
          p.leito.toLowerCase().includes(termo) ||
          p.prontuario.toLowerCase().includes(termo)
      )
      .sort((a, b) => compararLeito(a.leito, b.leito));
  }, [pacientes, busca, filtro]);

  const prontuariosAtivos = useMemo(() => new Set(pacientes.map((p) => p.prontuario)), [pacientes]);

  async function aoEscolherArquivo(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    const { pacientes: linhas, avisos } = parsePacientes(await lerArquivoTexto(arquivo));
    if (linhas.length === 0) {
      setMensagem({ tipo: "erro", texto: "Nenhum paciente encontrado. Formato esperado: Leito, Prontuário, Nome (uma linha por paciente)." });
      return;
    }
    setImportacao({ nomeArquivo: arquivo.name, linhas, avisos });
  }

  async function admitir({ substituir }: { substituir: boolean }) {
    if (!importacao) return;
    if (demo) {
      const agora = new Date().toISOString();
      setPacientes((lista) => {
        const mapa = new Map(lista.map((p) => [p.prontuario, p]));
        for (const l of importacao.linhas) {
          const ex = mapa.get(l.prontuario);
          mapa.set(l.prontuario, ex ? { ...ex, ...l } : { ...l, id: l.prontuario, ativo: true, admitido_em: agora, atualizado_em: agora, data_internacao: null, alta_dados: null, alta_emitida_em: null });
        }
        const noArquivo = new Set(importacao.linhas.map((l) => l.prontuario));
        return [...mapa.values()].filter((p) => !substituir || noArquivo.has(p.prontuario));
      });
      setImportacao(null);
      return;
    }
    const supabase = createClient();
    const { error } = await supabase
      .from("pacientes")
      .upsert(importacao.linhas.map((l) => ({ ...l, ativo: true, alta_em: null })), { onConflict: "prontuario" });
    if (error) {
      setMensagem({ tipo: "erro", texto: `Erro ao admitir: ${error.message}` });
      return;
    }
    let altas = 0;
    if (substituir) {
      const noArquivo = new Set(importacao.linhas.map((l) => l.prontuario));
      const ids = pacientes.filter((p) => !noArquivo.has(p.prontuario)).map((p) => p.id);
      if (ids.length) {
        const { error: e2 } = await supabase.from("pacientes").update({ ativo: false, alta_em: new Date().toISOString() }).in("id", ids);
        if (e2) setMensagem({ tipo: "erro", texto: `Admitidos, mas erro ao dar alta: ${e2.message}` });
        else altas = ids.length;
      }
    }
    await recarregar();
    setImportacao(null);
    setMensagem({ tipo: "ok", texto: `${importacao.linhas.length} paciente(s) admitido(s)/atualizado(s)${altas ? `, ${altas} saída(s)` : ""}.` });
  }

  async function salvarAlta(p: Paciente, form: FormAlta) {
    const mudancas = {
      alta_dados: form,
      alta_emitida_em: new Date().toISOString(),
      data_internacao: brParaIso(form.dataInternacao),
    };
    if (!demo) {
      const { error } = await createClient().from("pacientes").update(mudancas).eq("id", p.id);
      if (error) throw error;
    }
    setPacientes((lista) => lista.map((x) => (x.id === p.id ? { ...x, ...mudancas } : x)));
  }

  async function darAlta(p: Paciente) {
    if (!demo) {
      const { error } = await createClient()
        .from("pacientes")
        .update({ ativo: false, alta_em: new Date().toISOString() })
        .eq("id", p.id);
      if (error) {
        setMensagem({ tipo: "erro", texto: `Erro ao retirar da lista: ${error.message}` });
        return;
      }
    }
    setPacientes((lista) => lista.filter((x) => x.id !== p.id));
    setMensagem({ tipo: "ok", texto: `${p.nome} saiu da lista.` });
  }

  async function recarregar() {
    const { data, error } = await createClient().from("pacientes").select(COLUNAS_PACIENTE).eq("ativo", true);
    if (error) setMensagem({ tipo: "erro", texto: error.message });
    else setPacientes(data as Paciente[]);
  }



  const iniciais = usuario.slice(0, 2).toUpperCase();

  return (
    <div className="flex min-h-screen">
      {/* ================= Barra lateral ================= */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-roxo-900 text-white transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          menuAberto ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400 text-lg font-black text-roxo-950 shadow">A</div>
          <div>
            <p className="font-bold tracking-wide">ALCON</p>
            <p className="text-xs text-roxo-100/70">Sistema de alta obstétrica</p>
          </div>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          <a className="flex items-center justify-between rounded-lg bg-roxo-700 px-3 py-2.5 text-sm font-semibold shadow-inner">
            Quadro de pacientes
            <span className="rounded-full bg-white/15 px-2 text-xs">{pacientes.length}</span>
          </a>
          <button
            onClick={() => {
              setFiltro("pendentes");
              setMenuAberto(false);
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-roxo-100/85 hover:bg-white/5"
          >
            Alta pendente
            {pacientes.length - emitidas > 0 && (
              <span className="rounded-full bg-amber-400 px-2 text-xs font-bold text-roxo-950">{pacientes.length - emitidas}</span>
            )}
          </button>
          <button
            onClick={() => {
              setFiltro("emitidas");
              setMenuAberto(false);
            }}
            className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm text-roxo-100/85 hover:bg-white/5"
          >
            Documentos emitidos
            <span className="text-xs text-roxo-100/60">{emitidas}</span>
          </button>
        </nav>
        <div className="flex items-center gap-3 border-t border-white/10 px-5 py-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-roxo-600 text-xs font-bold">{iniciais}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{usuario}</p>
            <p className="flex items-center gap-1.5 text-xs text-roxo-100/70">
              <span className={`h-1.5 w-1.5 rounded-full ${demo ? "bg-amber-400" : "bg-emerald-400"}`} />
              {demo ? "Demonstração" : "Ao vivo · compartilhado"}
            </p>
          </div>
        </div>
      </aside>
      {menuAberto && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenuAberto(false)} />}

      {/* ================= Conteúdo ================= */}
      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
            <button onClick={() => setMenuAberto(true)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 lg:hidden" aria-label="Menu">
              ☰
            </button>
            <div className="mr-2">
              <h1 className="text-xl font-extrabold tracking-[0.18em] text-roxo-950">ALCON</h1>
              <p className="text-xs text-slate-500">
                <Relogio /> · {pacientes.length} paciente(s) ativa(s)
              </p>
            </div>

            <input
              type="search"
              placeholder="Buscar por nome, leito ou prontuário…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="inp order-last basis-full md:order-none md:w-auto md:min-w-48 md:flex-1 md:basis-0"
            />

            {/* Barra de comandos — novos comandos entram aqui */}
            <div className="flex overflow-hidden rounded-lg border border-slate-200 text-sm">
              {(
                [
                  ["todas", "Todas", pacientes.length],
                  ["pendentes", "Alta pendente", pacientes.length - emitidas],
                  ["emitidas", "Emitidas", emitidas],
                ] as [Filtro, string, number][]
              ).map(([f, rot, n]) => (
                <button
                  key={f}
                  onClick={() => setFiltro(f)}
                  className={`px-3 py-1.5 ${filtro === f ? "bg-roxo-50 font-semibold text-roxo-800" : "text-slate-600 hover:bg-slate-50"}`}
                >
                  {rot} <span className="text-xs opacity-60">{n}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => inputArquivo.current?.click()}
              className="rounded-lg bg-roxo-900 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-roxo-800"
            >
              + Admitir pacientes (.txt)
            </button>
            <input ref={inputArquivo} type="file" accept=".txt,.tsv,.csv,text/plain" className="hidden" onChange={aoEscolherArquivo} />
          </div>
          {demo && (
            <p className="border-t border-roxo-100 bg-roxo-50 px-6 py-1.5 text-xs text-roxo-700">
              Ambiente de demonstração — nada é salvo no banco. Não insira dados reais de pacientes.
            </p>
          )}
        </header>

        <main className="px-4 py-5 sm:px-6">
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
            <div className="rounded-2xl border-2 border-dashed border-roxo-100 bg-white px-6 py-16 text-center">
              <p className="mb-1 font-semibold text-roxo-950">Nenhuma paciente na lista</p>
              <p className="mb-5 text-sm text-slate-500">
                Envie um .txt com 3 colunas: <b>Leito</b>, <b>Prontuário</b>, <b>Nome</b>.
              </p>
              <button onClick={() => inputArquivo.current?.click()} className="rounded-lg bg-roxo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-roxo-800">
                Escolher arquivo
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_1px_3px_rgba(30,10,46,0.05)]">
              <div className="hidden grid-cols-[90px_1fr_150px_130px_170px_130px] gap-4 border-b border-slate-200 bg-slate-50/80 px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 md:grid">
                <span>Leito</span>
                <span>Paciente</span>
                <span>Prontuário</span>
                <span>Internação</span>
                <span>Documentos</span>
                <span className="text-right">Ações</span>
              </div>
              {visiveis.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Nenhuma paciente encontrada.</p>}
              {visiveis.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelecionado(p)}
                  className={`group relative grid cursor-pointer grid-cols-[70px_1fr] items-center gap-x-4 gap-y-2 border-b border-slate-100 px-5 py-3.5 transition last:border-b-0 hover:bg-roxo-50/60 md:grid-cols-[90px_1fr_150px_130px_170px_130px] ${
                    p.alta_emitida_em ? "" : "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-amber-400"
                  }`}
                >
                  <span className="flex h-10 w-fit min-w-12 items-center justify-center rounded-lg border border-roxo-100 bg-roxo-50 px-2 text-sm font-bold text-roxo-800">
                    {p.leito}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold uppercase text-roxo-950" title={p.nome}>{p.nome}</p>
                    <p className="text-xs text-slate-500 md:hidden">Pront. {p.prontuario}</p>
                  </div>
                  <span className="hidden font-mono text-sm text-slate-700 md:block">{p.prontuario}</span>
                  <span className="hidden text-sm text-slate-700 md:block">{isoParaBr(p.data_internacao) || <span className="text-slate-400">—</span>}</span>
                  <span className="col-start-2 md:col-start-auto">
                    {p.alta_emitida_em ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">
                        ✓ Emitidos {new Date(p.alta_emitida_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 ring-1 ring-amber-200">
                        Alta pendente
                      </span>
                    )}
                  </span>
                  <span className="hidden justify-end md:flex">
                    <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-roxo-800 shadow-sm group-hover:border-roxo-600 group-hover:bg-roxo-900 group-hover:text-white">
                      {p.alta_emitida_em ? "Reabrir alta" : "Gerar alta"}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-right text-xs text-slate-500">
            {pacientes.length} leito(s) ocupado(s) · {emitidas} com documentos emitidos
          </p>
        </main>
      </div>

      {selecionado && (
        <ModalAlta
          key={selecionado.id}
          paciente={selecionado}
          aoFechar={() => setSelecionado(null)}
          aoSalvar={salvarAlta}
          aoDarAlta={darAlta}
        />
      )}

      {importacao && (
        <ModalImportacao
          aberto
          nomeArquivo={importacao.nomeArquivo}
          linhas={importacao.linhas}
          avisos={importacao.avisos}
          prontuariosAtivos={prontuariosAtivos}
          aoFechar={() => setImportacao(null)}
          aoConfirmar={admitir}
        />
      )}
    </div>
  );
}
