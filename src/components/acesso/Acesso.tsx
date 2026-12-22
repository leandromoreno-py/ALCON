"use client";

/**
 * Login unificado ALCON · CCG · CPN.
 * Portão de acesso: cadastro (1º acesso) → confirmação de e-mail → entrar com login e senha.
 * Depois de entrar: aviso aos 28 min sem uso e saída automática aos 30 min.
 * Só estilos próprios (sem Tailwind): o mesmo arquivo serve nos três apps.
 */
import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { FUNCOES, NOMES_APP, assinatura, type Funcao, type Perfil, type Tema } from "./tema";
import type { ClienteSupabase } from "./tema";

const LIMITE_MS = 30 * 60 * 1000;
const AVISO_MS = 28 * 60 * 1000;
const CHAVE_ATIVIDADE = "login-unificado:ultima-atividade";

export type Sessao = { perfil: Perfil; sair: () => void };

type Tela =
  | { t: "carregando" }
  | { t: "entrar"; aviso?: string }
  | { t: "cadastro" }
  | { t: "confirmar"; email: string }
  | { t: "nova-senha" }
  | { t: "bloqueado"; perfil: Perfil | null }
  | { t: "dentro"; perfil: Perfil };

export default function PortaoAcesso({
  supabase,
  tema,
  children,
}: {
  supabase: ClienteSupabase;
  tema: Tema;
  children: (s: Sessao) => ReactNode;
}) {
  const [tela, setTela] = useState<Tela>({ t: "carregando" });

  const carregarPerfil = useCallback(async () => {
    const { data, error } = await supabase.schema("public").rpc("registrar_acesso", { p_app: tema.app });
    const perfil = (data ?? null) as Perfil | null;
    if (error || !perfil || !perfil.id) {
      setTela({ t: "bloqueado", perfil: null });
      return;
    }
    if (perfil.bloqueado) {
      setTela({ t: "bloqueado", perfil });
      return;
    }
    marcarAtividade();
    setTela({ t: "dentro", perfil });
  }, [supabase, tema.app]);

  useEffect(() => {
    let vivo = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!vivo) return;
      const s = data.session;
      if (!s || s.user.is_anonymous) setTela({ t: "entrar" });
      else if (Date.now() - ultimaAtividade() > LIMITE_MS) {
        // Ficou aberto e parado além do limite (ex.: computador desligado): sai.
        supabase.auth.signOut().then(() => vivo && setTela({ t: "entrar", aviso: "Sessão encerrada após 30 minutos sem uso." }));
      } else carregarPerfil();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((evento) => {
      if (evento === "PASSWORD_RECOVERY") setTela({ t: "nova-senha" });
      // Saiu por outra aba, ou o token expirou: o quadro não pode continuar aberto.
      if (evento === "SIGNED_OUT") setTela((t) => (t.t === "dentro" ? { t: "entrar" } : t));
    });
    return () => {
      vivo = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, carregarPerfil]);

  const sair = useCallback(
    async (aviso?: string) => {
      await supabase.auth.signOut();
      setTela({ t: "entrar", aviso });
    },
    [supabase],
  );

  if (tela.t === "dentro")
    return (
      <>
        {children({ perfil: tela.perfil, sair: () => sair() })}
        <VigiaInatividade tema={tema} aoExpirar={() => sair("Sessão encerrada após 30 minutos sem uso.")} aoSair={() => sair()} />
      </>
    );

  return (
    <Fundo tema={tema}>
      {tela.t === "carregando" && <p style={{ margin: 0, color: tema.suave, textAlign: "center" }}>Carregando…</p>}
      {tela.t === "entrar" && (
        <TelaEntrar
          supabase={supabase}
          tema={tema}
          aviso={tela.aviso}
          aoEntrar={carregarPerfil}
          aoCadastrar={() => setTela({ t: "cadastro" })}
          aoNaoConfirmado={(email) => setTela({ t: "confirmar", email })}
        />
      )}
      {tela.t === "cadastro" && (
        <TelaCadastro
          supabase={supabase}
          tema={tema}
          aoVoltar={() => setTela({ t: "entrar" })}
          aoCadastrar={(email, entrou) => (entrou ? carregarPerfil() : setTela({ t: "confirmar", email }))}
        />
      )}
      {tela.t === "confirmar" && <TelaConfirmar supabase={supabase} tema={tema} email={tela.email} aoEntrar={() => setTela({ t: "entrar" })} />}
      {tela.t === "nova-senha" && <TelaNovaSenha supabase={supabase} tema={tema} aoConcluir={carregarPerfil} />}
      {tela.t === "bloqueado" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Cabecalho tema={tema} titulo={tela.perfil ? "Acesso bloqueado" : "Conta sem cadastro"} />
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: tema.texto }}>
            {tela.perfil
              ? "Seu acesso foi bloqueado pelo administrador. Se for um engano, fale com a coordenação."
              : "Esta conta não tem cadastro nos apps. Saia e crie sua conta pelo Primeiro acesso."}
          </p>
          <Botao tema={tema} onClick={() => sair()}>
            Sair
          </Botao>
        </div>
      )}
    </Fundo>
  );
}

/* ------------------------------------------------------------------ inatividade */

function ultimaAtividade() {
  try {
    return Number(localStorage.getItem(CHAVE_ATIVIDADE) ?? Date.now());
  } catch {
    return Date.now();
  }
}
function marcarAtividade() {
  try {
    localStorage.setItem(CHAVE_ATIVIDADE, String(Date.now()));
  } catch {}
}

/** Qualquer clique, tecla, rolagem ou toque renova os 30 minutos (vale entre abas do mesmo app). */
function VigiaInatividade({ tema, aoExpirar, aoSair }: { tema: Tema; aoExpirar: () => void; aoSair: () => void }) {
  const [resta, setResta] = useState<number | null>(null);
  const ultimaGravacao = useRef(0);

  useEffect(() => {
    const mexeu = () => {
      // Grava no máximo a cada 5 s, e não enquanto o aviso está na tela (lá só o botão renova).
      if (Date.now() - ultimaGravacao.current < 5000) return;
      if (Date.now() - ultimaAtividade() > AVISO_MS) return;
      ultimaGravacao.current = Date.now();
      marcarAtividade();
    };
    const eventos = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    eventos.forEach((e) => window.addEventListener(e, mexeu, { passive: true, capture: true }));
    const t = setInterval(() => {
      const parado = Date.now() - ultimaAtividade();
      if (parado >= LIMITE_MS) aoExpirar();
      else if (parado >= AVISO_MS) setResta(Math.ceil((LIMITE_MS - parado) / 1000));
      else setResta(null);
    }, 1000);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, mexeu, { capture: true }));
      clearInterval(t);
    };
  }, [aoExpirar]);

  if (resta === null) return null;
  const mm = `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, "0")}`;
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: "Inter, system-ui, sans-serif" }}>
      <div role="alertdialog" aria-labelledby="inativo-titulo" style={{ ...cartao, width: 420, alignItems: "center", textAlign: "center" }}>
        <span style={{ width: 84, height: 84, borderRadius: "50%", border: `6px solid ${tema.clara}`, borderTopColor: tema.destaque, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 800, color: tema.titulo, boxSizing: "border-box", fontVariantNumeric: "tabular-nums" }}>
          {mm}
        </span>
        <h2 id="inativo-titulo" style={{ margin: 0, fontSize: 21, fontWeight: 800, color: tema.titulo }}>
          Você ainda está aí?
        </h2>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: tema.texto }}>
          Sem uso há 28 minutos. Para proteger os dados das pacientes, a sessão será encerrada em <b>{mm}</b>. O que você digitou já está salvo.
        </p>
        <div style={{ display: "flex", gap: 10, width: "100%" }}>
          <button type="button" onClick={aoSair} style={{ ...botaoSecundario(tema), flex: 1 }}>
            Sair agora
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => {
              marcarAtividade();
              setResta(null);
            }}
            style={{ ...botaoPrimario(tema), flex: 1.4 }}
          >
            Continuar conectado
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ telas */

function TelaEntrar({
  supabase,
  tema,
  aviso,
  aoEntrar,
  aoCadastrar,
  aoNaoConfirmado,
}: {
  supabase: ClienteSupabase;
  tema: Tema;
  aviso?: string;
  aoEntrar: () => void;
  aoCadastrar: () => void;
  aoNaoConfirmado: (email: string) => void;
}) {
  const [login, setLogin] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [info, setInfo] = useState(aviso ?? "");
  const [ocupado, setOcupado] = useState(false);

  async function emailDe(texto: string) {
    const { data } = await supabase.schema("public").rpc("email_do_login", { p_login: texto.trim() });
    return (data as string | null) ?? null;
  }

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    setInfo("");
    setOcupado(true);
    const email = await emailDe(login);
    if (!email) {
      setOcupado(false);
      setErro("Login ou senha incorretos.");
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    setOcupado(false);
    if (!error) return aoEntrar();
    if (/confirm/i.test(error.message)) return aoNaoConfirmado(email);
    setErro(/invalid/i.test(error.message) ? "Login ou senha incorretos." : `Não foi possível entrar: ${error.message}`);
  }

  async function esqueci() {
    setErro("");
    if (!login.trim()) {
      setErro("Escreva seu login ou e-mail acima e toque de novo em “Esqueci minha senha”.");
      return;
    }
    const email = await emailDe(login);
    if (email) await supabase.auth.resetPasswordForEmail(email, { redirectTo: enderecoDoApp() });
    // Mesma resposta sempre, para não revelar quem tem conta.
    setInfo("Se houver uma conta com esse login, enviamos um link para criar uma senha nova.");
  }

  return (
    <form onSubmit={entrar} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Cabecalho tema={tema} titulo="Entrar" />
      {info && <Faixa tema={tema}>{info}</Faixa>}
      <Campo tema={tema} rotulo="Login ou e-mail">
        <input style={entrada(tema)} value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" required />
      </Campo>
      <Campo tema={tema} rotulo="Senha">
        <EntradaSenha tema={tema} valor={senha} aoMudar={setSenha} autoComplete="current-password" />
      </Campo>
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: -6 }}>
        <button type="button" onClick={esqueci} style={link(tema)}>
          Esqueci minha senha
        </button>
      </div>
      {erro && <Erro>{erro}</Erro>}
      <Botao tema={tema} type="submit" disabled={ocupado}>
        {ocupado ? "Entrando…" : "Entrar"}
      </Botao>
      <span style={{ textAlign: "center", fontSize: 14, color: tema.suave }}>
        Primeiro acesso?{" "}
        <button type="button" onClick={aoCadastrar} style={link(tema)}>
          Criar conta
        </button>
      </span>
      <MesmaConta tema={tema} />
    </form>
  );
}

function TelaCadastro({
  supabase,
  tema,
  aoVoltar,
  aoCadastrar,
}: {
  supabase: ClienteSupabase;
  tema: Tema;
  aoVoltar: () => void;
  aoCadastrar: (email: string, entrou: boolean) => void;
}) {
  const [nome, setNome] = useState("");
  const [funcao, setFuncao] = useState<Funcao | "">("");
  const [login, setLogin] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const loginLimpo = login.trim().toLowerCase();

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro("");
    if (nome.trim().length < 3) return setErro("Escreva seu nome completo.");
    if (!funcao) return setErro("Escolha sua função.");
    if (!/^[a-z0-9._-]{3,30}$/.test(loginLimpo)) return setErro("O login deve ter de 3 a 30 caracteres: letras sem acento, números, ponto, hífen ou sublinhado, sem espaços.");
    if (senha.length < 8) return setErro("A senha precisa de pelo menos 8 caracteres.");
    if (senha !== senha2) return setErro("As duas senhas não são iguais.");
    setOcupado(true);
    const { data: livre } = await supabase.schema("public").rpc("login_disponivel", { p_login: loginLimpo });
    if (livre === false) {
      setOcupado(false);
      return setErro("Esse login já está em uso. Escolha outro.");
    }
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password: senha,
      options: { data: { nome: nome.trim(), funcao, login: loginLimpo }, emailRedirectTo: enderecoDoApp() },
    });
    setOcupado(false);
    if (error) {
      return setErro(
        /registered|already/i.test(error.message)
          ? "Já existe uma conta com esse e-mail. Entre com seu login ou use “Esqueci minha senha”."
          : /password/i.test(error.message)
            ? "Senha fraca demais. Use letras e números, com pelo menos 8 caracteres."
            : `Não foi possível criar a conta: ${error.message}`,
      );
    }
    aoCadastrar(email.trim().toLowerCase(), !!data.session);
  }

  const escolhida = FUNCOES.find((f) => f.id === funcao);
  return (
    <form onSubmit={criar} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Cabecalho tema={tema} titulo="Criar sua conta" />
      <Faixa tema={tema}>
        Uma conta só para <b>ALCON, CCG e CO humi</b>. Você faz isso uma vez; depois entra com login e senha.
      </Faixa>
      <Campo tema={tema} rotulo="Nome completo">
        <input style={entrada(tema)} value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required />
      </Campo>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        <legend style={{ ...rotulo(tema), padding: 0, marginBottom: 6 }}>Função</legend>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {FUNCOES.map((f) => {
            const sel = funcao === f.id;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={sel}
                onClick={() => setFuncao(f.id)}
                style={{
                  height: 44,
                  padding: "0 14px",
                  borderRadius: 10,
                  font: "inherit",
                  fontSize: 14,
                  fontWeight: 600,
                  cursor: "pointer",
                  background: sel ? tema.clara : "#fff",
                  border: sel ? `2px solid ${tema.destaque}` : `1px solid ${tema.borda}`,
                  color: sel ? tema.titulo : tema.texto,
                }}
              >
                {sel ? "✓ " : ""}
                {f.rotulo}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <Campo tema={tema} rotulo="Login">
          <input style={entrada(tema)} value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoCapitalize="none" required />
        </Campo>
        <Campo tema={tema} rotulo="E-mail">
          <input style={entrada(tema)} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </Campo>
        <Campo tema={tema} rotulo="Senha">
          <EntradaSenha tema={tema} valor={senha} aoMudar={setSenha} autoComplete="new-password" />
        </Campo>
        <Campo tema={tema} rotulo="Repita a senha">
          <EntradaSenha tema={tema} valor={senha2} aoMudar={setSenha2} autoComplete="new-password" />
        </Campo>
      </div>
      <span style={{ fontSize: 13, color: tema.suave, marginTop: -6 }}>Senha com pelo menos 8 caracteres. O login não pode ter espaços.</span>
      <div style={{ border: `1px dashed ${tema.borda}`, borderRadius: 10, padding: "10px 12px", fontSize: 14, color: tema.texto, lineHeight: 1.45 }}>
        Suas alterações ficarão assinadas como
        <br />
        <b style={{ color: tema.titulo }}>{escolhida && nome.trim() ? assinatura({ funcao: escolhida.id, nome: nome.trim() }) : "— escolha a função e escreva o nome —"}</b> · com data e hora
      </div>
      {erro && <Erro>{erro}</Erro>}
      <Botao tema={tema} type="submit" disabled={ocupado}>
        {ocupado ? "Criando…" : "Criar conta e confirmar e-mail"}
      </Botao>
      <span style={{ textAlign: "center", fontSize: 14, color: tema.suave }}>
        Já tem conta?{" "}
        <button type="button" onClick={aoVoltar} style={link(tema)}>
          Entrar
        </button>
      </span>
    </form>
  );
}

function TelaConfirmar({ supabase, tema, email, aoEntrar }: { supabase: ClienteSupabase; tema: Tema; email: string; aoEntrar: () => void }) {
  const [espera, setEspera] = useState(45);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);
  const [u, dom] = email.split("@");
  const mascarado = `${u.slice(0, 1)}${"•".repeat(Math.max(3, u.length - 1))}@${dom ?? ""}`;

  async function reenviar() {
    const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: enderecoDoApp() } });
    setMsg(error ? `Não foi possível reenviar: ${error.message}` : "Link reenviado. Confira também o spam.");
    setEspera(45);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <Cabecalho tema={tema} />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center", padding: "10px 0 4px" }}>
        <span style={{ width: 72, height: 72, borderRadius: "50%", background: tema.clara, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke={tema.destaque} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <path d="M3 7l9 6 9-6" />
          </svg>
        </span>
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: tema.titulo }}>Confirme seu e-mail</h2>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: tema.texto }}>
          Enviamos um link para <b>{mascarado}</b>.<br />
          Abra o e-mail e toque em <b>Confirmar</b>.
        </p>
      </div>
      <div style={{ background: tema.clarissima, border: `1px solid ${tema.borda}`, borderRadius: 12, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 8, fontSize: 14, color: tema.texto, lineHeight: 1.45 }}>
        <b style={{ color: tema.titulo }}>Depois de confirmar</b>
        <span>1. Volte aqui e entre com seu login e senha.</span>
        <span>2. Seu cadastro é avisado ao administrador, que revisa quem usa o sistema.</span>
        <span>3. A mesma conta vale para ALCON, CCG e CO humi.</span>
      </div>
      {msg && <Faixa tema={tema}>{msg}</Faixa>}
      <Botao tema={tema} onClick={aoEntrar}>
        Já confirmei · Entrar
      </Botao>
      <span style={{ textAlign: "center", fontSize: 14, color: tema.suave }}>
        Não chegou? Veja o spam ou{" "}
        <button type="button" onClick={reenviar} disabled={espera > 0} style={{ ...link(tema), opacity: espera > 0 ? 0.55 : 1 }}>
          reenviar o link
        </button>
        {espera > 0 && ` (em 0:${String(espera).padStart(2, "0")})`}
      </span>
    </div>
  );
}

function TelaNovaSenha({ supabase, tema, aoConcluir }: { supabase: ClienteSupabase; tema: Tema; aoConcluir: () => void }) {
  const [senha, setSenha] = useState("");
  const [senha2, setSenha2] = useState("");
  const [erro, setErro] = useState("");
  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (senha.length < 8) return setErro("A senha precisa de pelo menos 8 caracteres.");
    if (senha !== senha2) return setErro("As duas senhas não são iguais.");
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) return setErro(`Não foi possível salvar: ${error.message}`);
    aoConcluir();
  }
  return (
    <form onSubmit={salvar} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Cabecalho tema={tema} titulo="Criar senha nova" />
      <Campo tema={tema} rotulo="Senha nova">
        <EntradaSenha tema={tema} valor={senha} aoMudar={setSenha} autoComplete="new-password" />
      </Campo>
      <Campo tema={tema} rotulo="Repita a senha">
        <EntradaSenha tema={tema} valor={senha2} aoMudar={setSenha2} autoComplete="new-password" />
      </Campo>
      {erro && <Erro>{erro}</Erro>}
      <Botao tema={tema} type="submit">
        Salvar e entrar
      </Botao>
    </form>
  );
}

/* ------------------------------------------------------------------ peças */

/** Endereço do próprio app (com a subpasta do GitHub Pages), para os links dos e-mails. */
export function enderecoDoApp() {
  if (typeof window === "undefined") return undefined;
  return window.location.origin + window.location.pathname;
}

export function IconeOndas({ cores, tamanho = 44, raio = 12 }: { cores: Tema["icone"]; tamanho?: number; raio?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 64 64" aria-hidden="true" style={{ borderRadius: raio, flex: "none", display: "block" }}>
      <rect width="64" height="64" fill={cores[0]} />
      <path d="M0 18C14 1 36 32 64 7V64H0Z" fill={cores[1]} />
      <path d="M0 31C15 14 37 45 64 20V64H0Z" fill={cores[2]} />
      <path d="M0 44C14 27 36 58 64 33V64H0Z" fill={cores[3]} />
      <path d="M0 57C15 40 37 71 64 46V64H0Z" fill={cores[4]} />
    </svg>
  );
}

const cartao: CSSProperties = {
  background: "#fff",
  borderRadius: 18,
  padding: 30,
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 16,
  boxShadow: "0 20px 60px rgba(0,0,0,.35)",
};

function Fundo({ tema, children }: { tema: Tema; children: ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: tema.fundo, display: "flex", alignItems: "center", justifyContent: "center", padding: "32px 14px", boxSizing: "border-box", fontFamily: "Inter, system-ui, -apple-system, Segoe UI, sans-serif" }}>
      <div style={{ ...cartao, width: "100%", maxWidth: 470, display: "block" }}>{children}</div>
    </div>
  );
}

function Cabecalho({ tema, titulo }: { tema: Tema; titulo?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <IconeOndas cores={tema.icone} />
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: tema.titulo }}>{titulo ?? tema.nome}</h1>
        <span style={{ fontSize: 13, color: tema.suave }}>{titulo ? `${tema.nome} · ${tema.subtitulo}` : tema.subtitulo}</span>
      </div>
    </div>
  );
}

function MesmaConta({ tema }: { tema: Tema }) {
  const chips: [string, string, string][] = [
    ["alcon", "#E3EED4", "#0F2A1D"],
    ["ccg", "#E4EEF8", "#0E1B33"],
    ["cpn", "#F2E6F9", "#2A0A3D"],
  ];
  return (
    <div style={{ borderTop: `1px solid ${tema.borda}`, paddingTop: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: tema.suave, letterSpacing: ".04em" }}>A MESMA CONTA ABRE</span>
      <div style={{ display: "flex", gap: 8 }}>
        {chips.map(([id, bg, fg]) => (
          <span key={id} style={{ flex: 1, textAlign: "center", padding: "8px 0", borderRadius: 8, fontWeight: 700, fontSize: 13, background: id === tema.app ? tema.primaria : bg, color: id === tema.app ? "#fff" : fg }}>
            {NOMES_APP[id as keyof typeof NOMES_APP]}
          </span>
        ))}
      </div>
      <span style={{ fontSize: 13, lineHeight: 1.45, color: tema.suave }}>
        Por segurança, a sessão se encerra após <b>30 minutos sem uso</b>.
      </span>
    </div>
  );
}

function Campo({ tema, rotulo: r, children }: { tema: Tema; rotulo: string; children: ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={rotulo(tema)}>{r}</span>
      {children}
    </label>
  );
}

/** Caixa de senha com botão para mostrar o que foi digitado (útil no celular e no teclado do posto). */
function EntradaSenha({ tema, valor, aoMudar, autoComplete }: { tema: Tema; valor: string; aoMudar: (v: string) => void; autoComplete: string }) {
  const [visivel, setVisivel] = useState(false);
  return (
    <span style={{ position: "relative", display: "block" }}>
      <input
        style={{ ...entrada(tema), paddingRight: 92 }}
        type={visivel ? "text" : "password"}
        value={valor}
        onChange={(e) => aoMudar(e.target.value)}
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      <button
        type="button"
        onClick={() => setVisivel((v) => !v)}
        aria-pressed={visivel}
        aria-label={visivel ? "Ocultar senha" : "Mostrar senha"}
        style={{ position: "absolute", top: 1, right: 1, bottom: 1, minWidth: 84, border: 0, borderLeft: `1px solid ${tema.borda}`, borderRadius: "0 9px 9px 0", background: tema.clarissima, color: tema.destaque, font: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", padding: "0 10px" }}
      >
        {visivel ? "◉ Ocultar" : "○ Mostrar"}
      </button>
    </span>
  );
}

function Faixa({ tema, children }: { tema: Tema; children: ReactNode }) {
  return <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: tema.texto, background: tema.clarissima, border: `1px solid ${tema.clara}`, borderRadius: 10, padding: "10px 12px" }}>{children}</p>;
}

function Erro({ children }: { children: ReactNode }) {
  return (
    <p role="alert" style={{ margin: 0, fontSize: 14, lineHeight: 1.45, color: "#8A2A1E", background: "#FDECEA", border: "1px solid #F3C4BE", borderRadius: 10, padding: "10px 12px" }}>
      ⚠ {children}
    </p>
  );
}

function Botao({ tema, children, ...p }: { tema: Tema; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" {...p} style={{ ...botaoPrimario(tema), opacity: p.disabled ? 0.6 : 1, width: "100%" }}>
      {children}
    </button>
  );
}

const rotulo = (t: Tema): CSSProperties => ({ fontSize: 13, fontWeight: 600, color: t.texto });
const entrada = (t: Tema): CSSProperties => ({ boxSizing: "border-box", height: 46, border: `1px solid ${t.borda}`, borderRadius: 10, padding: "0 12px", font: "inherit", fontSize: 16, color: t.titulo, background: "#fff", width: "100%" });
const link = (t: Tema): CSSProperties => ({ background: "none", border: 0, padding: 0, font: "inherit", fontSize: 14, fontWeight: 600, color: t.destaque, textDecoration: "underline", cursor: "pointer" });
export const botaoPrimario = (t: Tema): CSSProperties => ({ height: 48, borderRadius: 10, border: 0, background: t.primaria, color: "#fff", font: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer", padding: "0 16px" });
export const botaoSecundario = (t: Tema): CSSProperties => ({ height: 48, borderRadius: 10, border: `1px solid ${t.borda}`, background: "#fff", color: t.texto, font: "inherit", fontSize: 15, fontWeight: 600, cursor: "pointer", padding: "0 16px" });
