"use client";

/**
 * Login unificado — telas de quem já entrou:
 *  · Usuários (só administradores): novos cadastros, bloquear/desbloquear, tornar admin.
 *  · Histórico de alterações: gravado pelo banco (tabela auditoria_geral), só leitura.
 * Só estilos próprios: o mesmo arquivo serve nos três apps.
 */
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NOMES_APP, assinatura, type AppId, type Perfil, type Tema } from "./tema";

function Janela({ tema, titulo, sub, aoFechar, children }: { tema: Tema; titulo: string; sub: string; aoFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aoFechar]);
  return (
    <div onClick={aoFechar} style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 14, fontFamily: "Inter, system-ui, sans-serif" }}>
      <div
        role="dialog"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        style={{ width: "min(1240px, 100%)", maxHeight: "94vh", background: tema.clarissima, borderRadius: 16, display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,.35)" }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "20px 24px 12px" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: tema.titulo }}>{titulo}</h2>
            <p style={{ margin: "4px 0 0", fontSize: 14, color: tema.suave }}>{sub}</p>
          </div>
          <button type="button" onClick={aoFechar} aria-label="Fechar" style={{ width: 44, height: 44, borderRadius: 10, border: `1px solid ${tema.borda}`, background: "#fff", fontSize: 20, cursor: "pointer", color: tema.texto }}>
            ×
          </button>
        </div>
        <div style={{ overflow: "auto", padding: "4px 24px 22px", display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>
      </div>
    </div>
  );
}

const fmt = (iso: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const hoje = new Date();
  const hh = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Fortaleza" });
  if (d.toDateString() === hoje.toDateString()) return `hoje ${hh}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Fortaleza" })} · ${hh}`;
};

const th: CSSProperties = { textAlign: "left", fontSize: 12, fontWeight: 700, padding: "10px 12px", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "10px 12px", fontSize: 14, verticalAlign: "top", lineHeight: 1.4 };
const chip = (bg: string, fg: string): CSSProperties => ({ display: "inline-block", padding: "2px 8px", borderRadius: 999, fontSize: 12, fontWeight: 700, background: bg, color: fg, whiteSpace: "nowrap" });
const filtro = (tema: Tema, ativo: boolean): CSSProperties => ({
  minHeight: 40,
  padding: "0 14px",
  borderRadius: 999,
  font: "inherit",
  fontSize: 14,
  fontWeight: ativo ? 700 : 600,
  cursor: "pointer",
  background: ativo ? tema.primaria : "#fff",
  color: ativo ? "#fff" : tema.texto,
  border: ativo ? `1px solid ${tema.primaria}` : `1px solid ${tema.borda}`,
});
const botaoLinha = (tema: Tema): CSSProperties => ({ minHeight: 36, padding: "0 10px", borderRadius: 8, border: `1px solid ${tema.borda}`, background: "#fff", font: "inherit", fontSize: 13, fontWeight: 600, color: tema.texto, cursor: "pointer", whiteSpace: "nowrap" });

/* =================================================================== USUÁRIOS */

export function ModalUsuarios({ supabase, tema, eu, aoFechar }: { supabase: SupabaseClient; tema: Tema; eu: Perfil; aoFechar: () => void }) {
  const [lista, setLista] = useState<Perfil[] | null>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState<"todos" | "novos" | "admins" | "bloqueados">("todos");
  const [busca, setBusca] = useState("");

  const buscar = useCallback(() => supabase.schema("public").from("perfis").select("*").order("criado_em", { ascending: false }), [supabase]);
  const carregar = useCallback(
    () =>
      buscar().then(({ data, error }) => {
        setErro(error ? error.message : "");
        setLista((data ?? []) as Perfil[]);
      }),
    [buscar],
  );
  useEffect(() => {
    let vivo = true;
    buscar().then(({ data, error }) => {
      if (!vivo) return;
      setErro(error ? error.message : "");
      setLista((data ?? []) as Perfil[]);
    });
    return () => {
      vivo = false;
    };
  }, [buscar]);

  async function mudar(p: Perfil, campos: Partial<Pick<Perfil, "admin" | "bloqueado" | "revisado">>) {
    setErro("");
    const { error } = await supabase.schema("public").from("perfis").update(campos).eq("id", p.id);
    if (error) setErro(error.message);
    carregar();
  }
  async function marcarRevisados() {
    const ids = (lista ?? []).filter((p) => !p.revisado).map((p) => p.id);
    if (!ids.length) return;
    const { error } = await supabase.schema("public").from("perfis").update({ revisado: true }).in("id", ids);
    if (error) setErro(error.message);
    carregar();
  }

  const todos = lista ?? [];
  const novos = todos.filter((p) => !p.revisado);
  const q = busca.trim().toLowerCase();
  const vis = todos
    .filter((p) => (aba === "novos" ? !p.revisado : aba === "admins" ? p.admin : aba === "bloqueados" ? p.bloqueado : true))
    .filter((p) => !q || `${p.nome} ${p.login} ${p.email}`.toLowerCase().includes(q));

  return (
    <Janela tema={tema} titulo="Usuários" sub="Mesma conta para ALCON, CCG e CPN · só administradores veem esta tela" aoFechar={aoFechar}>
      {novos.length > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 14, background: "#FFF6DA", border: "1px solid #F1D58A", borderRadius: 12, padding: "12px 16px", flexWrap: "wrap" }}>
          <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#FBC02D", color: "#3A2A00", fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{novos.length}</span>
          <span style={{ flex: "1 1 260px", fontSize: 14, color: "#4A3A00" }}>
            <b>{novos.length} cadastro(s) novo(s)</b> desde sua última revisão. Eles já têm acesso; bloqueie quem não deve usar.
          </span>
          <button type="button" onClick={marcarRevisados} style={{ ...botaoLinha(tema), background: tema.primaria, color: "#fff", borderColor: tema.primaria, minHeight: 40 }}>
            ✓ Marcar como revisados
          </button>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {(
          [
            ["todos", `Todos · ${todos.length}`],
            ["novos", `Novos · ${novos.length}`],
            ["admins", `Administradores · ${todos.filter((p) => p.admin).length}`],
            ["bloqueados", `Bloqueados · ${todos.filter((p) => p.bloqueado).length}`],
          ] as const
        ).map(([id, r]) => (
          <button key={id} type="button" onClick={() => setAba(id)} style={filtro(tema, aba === id)} aria-pressed={aba === id}>
            {r}
          </button>
        ))}
        <input
          aria-label="Buscar usuário"
          placeholder="Buscar por nome, login ou e-mail"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", flex: "0 1 300px", minWidth: 200, height: 42, border: `1px solid ${tema.borda}`, borderRadius: 10, padding: "0 12px", font: "inherit", fontSize: 14, boxSizing: "border-box" }}
        />
      </div>
      {erro && <p style={{ margin: 0, color: "#8A2A1E" }}>⚠ {erro}</p>}
      <div style={{ overflowX: "auto", border: `1px solid ${tema.borda}`, borderRadius: 12, background: "#fff" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
          <thead style={{ background: tema.clarissima, color: tema.suave }}>
            <tr>
              <th scope="col" style={th}>Nome · login</th>
              <th scope="col" style={th}>Função</th>
              <th scope="col" style={th}>E-mail</th>
              <th scope="col" style={th}>Cadastro</th>
              <th scope="col" style={th}>Último acesso</th>
              <th scope="col" style={th}>Apps usados</th>
              <th scope="col" style={th}>Situação</th>
              <th scope="col" style={th}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {lista === null && (
              <tr>
                <td style={td} colSpan={8}>
                  Carregando…
                </td>
              </tr>
            )}
            {vis.map((p) => {
              const souEu = p.id === eu.id;
              return (
                <tr key={p.id} style={{ borderTop: `1px solid ${tema.clara}`, background: !p.revisado ? "#FFFBEE" : undefined, color: p.bloqueado ? "#777" : tema.texto }}>
                  <th scope="row" style={{ ...td, textAlign: "left" }}>
                    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontWeight: 700, color: p.bloqueado ? "#777" : tema.titulo }}>
                        {p.nome} {!p.revisado && <span style={chip("#FBC02D", "#3A2A00")}>NOVO</span>} {p.admin && <span style={chip(tema.primaria, "#fff")}>ADMIN</span>}
                        {souEu && <span style={{ fontWeight: 500, color: tema.suave }}> (você)</span>}
                      </span>
                      <span style={{ fontWeight: 400, fontSize: 13, color: tema.suave }}>{p.login}</span>
                    </span>
                  </th>
                  <td style={td}>{p.funcao}</td>
                  <td style={td}>{p.email}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{fmt(p.criado_em)}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{p.ultimo_acesso ? fmt(p.ultimo_acesso) : "nunca entrou"}</td>
                  <td style={td}>{p.apps.length ? p.apps.map((a) => NOMES_APP[a as AppId] ?? a).join(" · ") : "—"}</td>
                  <td style={td}>{p.bloqueado ? <span style={chip("#FBE3E0", "#8A2A1E")}>⛔ Bloqueado</span> : <span style={chip(tema.clara, tema.titulo)}>✓ Ativo</span>}</td>
                  <td style={td}>
                    <span style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {!souEu && (
                        <button
                          type="button"
                          style={botaoLinha(tema)}
                          onClick={() => {
                            if (p.bloqueado || confirm(`Bloquear ${assinatura(p)}? A pessoa perde o acesso aos três apps na hora. Nada do que ela registrou é apagado.`))
                              mudar(p, { bloqueado: !p.bloqueado, revisado: true });
                          }}
                        >
                          {p.bloqueado ? "Desbloquear" : "Bloquear"}
                        </button>
                      )}
                      {!souEu && !p.bloqueado && (
                        <button
                          type="button"
                          style={botaoLinha(tema)}
                          onClick={() => {
                            if (confirm(p.admin ? `Tirar ${p.nome} dos administradores?` : `Tornar ${p.nome} administrador(a)? Ela poderá bloquear pessoas e ver esta tela.`))
                              mudar(p, { admin: !p.admin, revisado: true });
                          }}
                        >
                          {p.admin ? "Tirar admin" : "Tornar admin"}
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
            {lista !== null && vis.length === 0 && (
              <tr>
                <td style={td} colSpan={8}>
                  Ninguém nesta lista.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <span style={{ fontSize: 13, color: tema.suave }}>Bloquear corta o acesso na hora e impede novas entradas. Nada do que a pessoa já registrou é apagado; continua no histórico.</span>
    </Janela>
  );
}

/* =================================================================== HISTÓRICO */

type Linha = {
  id: number;
  em: string;
  app: string;
  tabela: string;
  acao: string;
  paciente_ref: string | null;
  mudancas: Record<string, unknown> | null;
  usuario_nome: string | null;
  usuario_funcao: string | null;
};

/** Nome legível dos campos que mais aparecem. */
const CAMPOS: Record<string, string> = {
  leito: "Leito",
  nome: "Nome",
  prontuario: "Prontuário",
  ativo: "No quadro",
  data_internacao: "Internação",
  alta_em: "Saída",
  alta_emitida_em: "Documentos emitidos",
  "controle.situacao": "Situação",
  "controle.papeis": "Papéis",
  "controle.dia": "Dia dos papéis",
  "alta_dados.evolucao": "Evolução",
  "alta_dados.destaques": "Destaques",
  "alta_dados.edicoes": "Edição das folhas",
  "alta_dados.tipo": "Tipo de internação",
  "alta_dados.hb": "Hemoglobina",
  "alta_dados.condicoes": "Condições",
  "alta_dados.planejamento": "Planejamento familiar",
  "alta_dados.puerperio": "Puerpério",
  "alta_dados.receita": "Receituário",
  responsavel_id: "Responsável",
  cor: "Cor",
};

const ROTULOS: Record<string, string> = {
  evolucao: "Evolução",
  prescricao: "Prescrição",
  papeis_alta: "Papéis de alta",
  sumario_cardex: "Sumário/cardex",
  maior11: "> 11 g/dL",
  entre9e11: "9–11 g/dL",
  menor9: "< 9 g/dL",
  parto_normal: "Parto normal",
  parto_cesareo: "Parto cesáreo",
  internado: "INTERNADO",
  alta: "ALTA",
};
const texto = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "vazio";
  if (typeof v === "string" && ROTULOS[v]) return ROTULOS[v];
  // Papéis do dia: {evolucao: {estado: "impresso"}} → "Evolução: impresso"
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const partes = Object.entries(v as Record<string, unknown>).map(([k, x]) => {
      const e = x && typeof x === "object" ? ((x as { estado?: string; texto?: string }).texto || (x as { estado?: string }).estado) : x;
      return `${ROTULOS[k] ?? k}: ${typeof e === "string" ? e : JSON.stringify(e)}`;
    });
    if (partes.length) return partes.join(" · ").slice(0, 160);
    return "vazio";
  }
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "string") return v;
  return JSON.stringify(v).slice(0, 120);
};

function Mudancas({ l, tema }: { l: Linha; tema: Tema }) {
  if (l.acao === "retenção") return <span>Retenção: saíram há mais de 7 dias sem alterações; nome, prontuário e dados apagados (também deste histórico).</span>;
  if (!l.mudancas) return <span style={{ color: tema.suave }}>Detalhes apagados pela retenção.</span>;
  if (l.acao === "inclusão") return <span>Incluída{l.tabela === "pacientes" ? " no quadro (admissão)" : ""}</span>;
  if (l.acao === "exclusão") return <span>Excluída</span>;
  const itens = Object.entries(l.mudancas).filter(([k]) => !k.startsWith("alta_dados.atualizado"));
  if (l.tabela === "pacientes" && itens.some(([k, v]) => k === "ativo" && (v as { para: unknown }).para === false)) return <span>Saiu do quadro</span>;
  return (
    <span style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {itens.slice(0, 6).map(([k, v]) => {
        const { de, para } = (v ?? {}) as { de: unknown; para: unknown };
        return (
          <span key={k}>
            <b>{CAMPOS[k] ?? k}</b>: <span style={{ color: "#8A2A1E", textDecoration: "line-through" }}>{texto(de)}</span> → <span style={{ color: "#1F5A2A", fontWeight: 700 }}>{texto(para)}</span>
          </span>
        );
      })}
      {itens.length > 6 && <span style={{ color: tema.suave }}>+ {itens.length - 6} campo(s)</span>}
    </span>
  );
}

export function ModalHistorico({ supabase, tema, aoFechar }: { supabase: SupabaseClient; tema: Tema; aoFechar: () => void }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState("");
  const [app, setApp] = useState<"todos" | AppId>(tema.app);
  const [periodo, setPeriodo] = useState<"hoje" | "7d" | "30d">("hoje");
  const [busca, setBusca] = useState("");

  useEffect(() => {
    let vivo = true;
    const desde = new Date();
    if (periodo === "hoje") desde.setHours(0, 0, 0, 0);
    else desde.setDate(desde.getDate() - (periodo === "7d" ? 7 : 30));
    let q = supabase.schema("public").from("auditoria_geral").select("id, em, app, tabela, acao, paciente_ref, mudancas, usuario_nome, usuario_funcao").gte("em", desde.toISOString()).order("em", { ascending: false }).limit(500);
    if (app !== "todos") q = q.eq("app", app);
    q.then(({ data, error }) => {
      if (!vivo) return;
      setErro(error ? error.message : "");
      setLinhas((data ?? []) as Linha[]);
    });
    return () => {
      vivo = false;
    };
  }, [supabase, app, periodo]);

  const vis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (linhas ?? []).filter((l) => !q || `${l.usuario_funcao ?? ""} ${l.usuario_nome ?? ""} ${l.paciente_ref ?? ""}`.toLowerCase().includes(q));
  }, [linhas, busca]);

  const corApp: Record<string, [string, string]> = { alcon: ["#E3EED4", "#0F2A1D"], ccg: ["#19508F", "#fff"], cpn: ["#F2E6F9", "#2A0A3D"] };

  return (
    <Janela tema={tema} titulo="Histórico de alterações" sub="Gravado pelo próprio banco a cada mudança · não pode ser editado nem apagado pelo app" aoFechar={aoFechar}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {(["todos", "alcon", "ccg", "cpn"] as const).map((a) => (
          <button key={a} type="button" onClick={() => setApp(a)} style={filtro(tema, app === a)} aria-pressed={app === a}>
            {a === "todos" ? "Todos os apps" : NOMES_APP[a]}
          </button>
        ))}
        <span style={{ width: 8 }} />
        {(
          [
            ["hoje", "Hoje"],
            ["7d", "7 dias"],
            ["30d", "30 dias"],
          ] as const
        ).map(([id, r]) => (
          <button key={id} type="button" onClick={() => setPeriodo(id)} style={filtro(tema, periodo === id)} aria-pressed={periodo === id}>
            {r}
          </button>
        ))}
        <input
          aria-label="Buscar por pessoa ou paciente"
          placeholder="Buscar pessoa, paciente ou leito"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          style={{ marginLeft: "auto", flex: "0 1 300px", minWidth: 200, height: 42, border: `1px solid ${tema.borda}`, borderRadius: 10, padding: "0 12px", font: "inherit", fontSize: 14, boxSizing: "border-box" }}
        />
      </div>
      {erro && <p style={{ margin: 0, color: "#8A2A1E" }}>⚠ {erro}</p>}
      <div style={{ overflowX: "auto", border: `1px solid ${tema.borda}`, borderRadius: 12, background: "#fff" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
          <thead style={{ background: tema.clarissima, color: tema.suave }}>
            <tr>
              <th scope="col" style={th}>Quando</th>
              <th scope="col" style={th}>Quem</th>
              <th scope="col" style={th}>App</th>
              <th scope="col" style={th}>Paciente / item</th>
              <th scope="col" style={th}>O que mudou</th>
            </tr>
          </thead>
          <tbody>
            {linhas === null && (
              <tr>
                <td style={td} colSpan={5}>
                  Carregando…
                </td>
              </tr>
            )}
            {vis.map((l) => {
              const [bg, fg] = corApp[l.app] ?? ["#eee", "#333"];
              return (
                <tr key={l.id} style={{ borderTop: `1px solid ${tema.clara}`, color: tema.texto }}>
                  <td style={{ ...td, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{fmt(l.em)}</td>
                  <td style={td}>
                    <b>{l.usuario_funcao ? `${l.usuario_funcao} ` : ""}{l.usuario_nome ?? "—"}</b>
                  </td>
                  <td style={td}>
                    <span style={chip(bg, fg)}>{NOMES_APP[l.app as AppId] ?? l.app}</span>
                  </td>
                  <td style={td}>{l.paciente_ref ?? (l.tabela === "pacientes" ? "—" : l.tabela === "divisao_leitos" ? "Divisão dos leitos" : l.tabela === "responsaveis" ? "Responsáveis" : l.tabela)}</td>
                  <td style={td}>
                    <Mudancas l={l} tema={tema} />
                  </td>
                </tr>
              );
            })}
            {linhas !== null && vis.length === 0 && (
              <tr>
                <td style={td} colSpan={5}>
                  Nenhuma alteração neste período.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <span style={{ fontSize: 13, color: tema.suave }}>Cada linha guarda o valor anterior e o novo. Depois da retenção, as linhas daquela paciente mostram só “Paciente removida”. Mostra até 500 alterações por consulta.</span>
    </Janela>
  );
}
