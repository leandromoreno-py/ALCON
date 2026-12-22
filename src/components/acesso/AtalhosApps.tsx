// Atalhos para os outros apps do login unificado, na barra lateral.
//
// Arquivo comum a ALCON, CCG e CPN (mesmo conteúdo nos três repositórios):
// estilos inline, sem Tailwind, para servir em qualquer um.
//
// Cada app vive em dois endereços: GitHub Pages e Vercel. O link segue a
// família de onde a pessoa está: quem abriu pelo github.io continua no
// github.io (mesmo domínio, então o login já vem junto), e quem abriu pela
// Vercel, que é o endereço que passa pelo proxy do hospital, continua na
// Vercel.
import { useSyncExternalStore } from "react";
import { IconeOndas } from "./Acesso";
import { TEMAS, type AppId } from "./tema";

const ENDERECOS: Record<AppId, { pages: string; vercel: string }> = {
  alcon: { pages: "https://leandromoreno-py.github.io/ALCON/", vercel: "https://acolhimentohumi.vercel.app/" },
  ccg: { pages: "https://leandromoreno-py.github.io/ccg/", vercel: "https://ccghumi.vercel.app/" },
  cpn: { pages: "https://leandromoreno-py.github.io/cpn-controle/", vercel: "https://centrodepartohumi.vercel.app/" },
};

const ORDEM: AppId[] = ["alcon", "ccg", "cpn"];

const semInscricao = () => () => {};

export function enderecoDe(app: AppId): string {
  const noPages = typeof window !== "undefined" && window.location.hostname.endsWith("github.io");
  return noPages ? ENDERECOS[app].pages : ENDERECOS[app].vercel;
}

export default function AtalhosApps({
  atual,
  corRotulo,
  corTexto,
  corSuave,
  recuo = 12,
}: {
  atual: AppId;
  /** Cor do título "OUTROS APPS", a mesma dos outros títulos da barra. */
  corRotulo: string;
  /** Cor do nome do app. */
  corTexto: string;
  /** Cor da descrição embaixo do nome. */
  corSuave: string;
  /** Margem lateral do bloco; 0 quando a barra já tem o próprio espaçamento. */
  recuo?: number;
}) {
  // O endereço depende de onde a página abriu: só se sabe no navegador.
  const noNavegador = useSyncExternalStore(semInscricao, () => true, () => false);
  return (
    <nav aria-label="Outros apps" style={{ padding: `0 ${recuo}px 8px` }}>
      <p style={{ margin: 0, padding: "8px 12px 4px", fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", color: corRotulo }}>
        OUTROS APPS
      </p>
      {ORDEM.filter((a) => a !== atual).map((app) => {
        const t = TEMAS[app];
        return (
          <a
            key={app}
            href={noNavegador ? enderecoDe(app) : ENDERECOS[app].vercel}
            target="_blank"
            rel="noopener noreferrer"
            title={`Abrir o ${t.nome} em outra aba — ${t.subtitulo}`}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              minHeight: 44,
              padding: "6px 12px",
              borderRadius: 10,
              textDecoration: "none",
              color: corTexto,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(255,255,255,0.06)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            <IconeOndas cores={t.icone} tamanho={30} raio={8} />
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0, lineHeight: 1.25 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{t.nome}</span>
              <span style={{ fontSize: 11, color: corSuave, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {t.subtitulo}
              </span>
            </span>
            <span aria-hidden="true" style={{ marginLeft: "auto", fontSize: 12, color: corSuave }}>↗</span>
            <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>(abre em outra aba)</span>
          </a>
        );
      })}
    </nav>
  );
}
