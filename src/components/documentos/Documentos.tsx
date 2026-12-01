/* eslint-disable @next/next/no-img-element */
import { Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { INSTITUICAO } from "@/lib/alta/instituicao";
import { arquivo } from "@/lib/caminho";
import type { Bloco, Documento } from "@/lib/alta/regras";

type Dados = { nome: string; prontuario: string; data: string };

export type Edicoes = Record<string, { sig: string; html: string }>;

/** Assinatura simples (djb2) do HTML gerado: muda quando o formulário muda aquele documento. */
function assinatura(t: string) {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

const DATA_RE = /<span data-hoje="">[^<]*<\/span>/g;

/** Gera o HTML de cada documento (com a data em branco) e sua assinatura. */
export function renderizarDocs(docs: Documento[], dados: Omit<Dados, "data">) {
  return docs.map((doc) => {
    const html = renderToStaticMarkup(<DocumentoView doc={doc} dados={{ ...dados, data: "" }} editavel />);
    return { id: doc.id, rotulo: doc.rotulo, html, sig: assinatura(html) };
  });
}

/** Coloca a data de hoje nos campos de data (rodapé, canhoto). */
export const comData = (html: string, data: string) => html.replace(DATA_RE, `<span data-hoje="">${data}</span>`);

/** Lê o HTML editado de um documento, sem a data (para sempre reabrir com a data do dia). */
export function lerEdicao(el: HTMLElement) {
  const copia = el.cloneNode(true) as HTMLElement;
  copia.querySelectorAll("[data-hoje]").forEach((d) => (d.textContent = ""));
  return copia.innerHTML;
}

/**
 * Uma página A4 (retrato) por documento. O conteúdo é HTML (gerado ou editado pelo usuário),
 * editável na pré-visualização. A caixa no topo de cada página inclui/oculta a página no PDF.
 */
export function Folhas({
  itens,
  data,
  ocultos,
  aoAlternar,
}: {
  itens: { id: string; sig: string; html: string; rotulo: string }[];
  data: string;
  ocultos: Set<string>;
  aoAlternar: (id: string) => void;
}) {
  return (
    <>
      {itens.map((d, i) => {
        const oculto = ocultos.has(d.id);
        return (
          <section key={d.id} className={`doc-pagina ${oculto ? "oculta" : ""}`}>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-verde-950 shadow-sm select-none">
              <input type="checkbox" className="h-5 w-5 accent-verde-800" checked={!oculto} onChange={() => aoAlternar(d.id)} />
              <span className="text-slate-400">{i + 1}.</span> {d.rotulo}
              <span className={`ml-auto text-xs font-medium ${oculto ? "text-slate-500" : "text-verde-700"}`}>{oculto ? "oculta no PDF" : "no PDF"}</span>
            </label>
            <div className="doc-a4">
              <div className="doc-via" data-doc={d.id} data-sig={d.sig} dangerouslySetInnerHTML={{ __html: comData(d.html, data) }} />
            </div>
          </section>
        );
      })}
    </>
  );
}

function Cabecalho() {
  return (
    <header className="doc-cab">
      <div className="doc-logos">
        {INSTITUICAO.logos.map((l) => (
          <img key={l.src} src={l.src} alt={l.alt} style={{ height: l.altura }} />
        ))}
      </div>
      <p className="doc-hosp">{INSTITUICAO.nome}</p>
      <p className="doc-end">{INSTITUICAO.endereco}</p>
    </header>
  );
}

function Rodape({ data, fecho }: { data: string; fecho?: string }) {
  return (
    <footer className="doc-rod">
      {fecho && <p className="doc-fecho">{fecho}</p>}
      <div className="doc-assin" />
      <p>
        {INSTITUICAO.cidade} – <span data-hoje="">{data}</span>
      </p>
    </footer>
  );
}

/** Nome longo no canhoto: reduz a fonte para caber numa linha só (12 pt até ~30 letras). */
function tamanhoNome(nome: string) {
  const n = nome.trim().length;
  return n <= 30 ? "12pt" : `${Math.max(8, (12 * 30) / n).toFixed(1)}pt`;
}

function escapar(t: string) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Ajusta a quantidade de traços entre o medicamento e a quantidade para que o conjunto
 * "Medicamento ------------ quantidade" ocupe exatamente uma linha, sem quebra.
 * Funciona também depois de o texto ser editado na pré-visualização.
 */
export function ajustarTracejados(raiz: HTMLElement | null) {
  if (!raiz) return;
  raiz.querySelectorAll<HTMLElement>("[data-med]").forEach((el) => {
    const texto = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    const m = texto.match(/^(.*?)\s*-{2,}\s*(.*)$/);
    if (!m) return;
    const [, esquerda, direita] = m;
    const montar = (n: number) => {
      el.textContent = `${esquerda} ${"-".repeat(n)}${direita ? " " + direita : ""}`;
    };
    const cabe = () => el.scrollWidth <= el.clientWidth;

    // Se nem com 3 traços cabe, reduz um pouco a fonte desta linha
    el.style.fontSize = "";
    montar(3);
    let tamanho = parseFloat(getComputedStyle(el).fontSize);
    for (let i = 0; i < 12 && !cabe(); i++) {
      tamanho -= 0.5;
      el.style.fontSize = `${tamanho}px`;
    }
    // Busca o maior número de traços que ainda cabe na linha
    let lo = 3;
    let hi = 8;
    montar(hi);
    while (cabe() && hi < 600) {
      lo = hi;
      hi *= 2;
      montar(hi);
    }
    while (hi - lo > 1) {
      const meio = (lo + hi) >> 1;
      montar(meio);
      if (cabe()) lo = meio;
      else hi = meio;
    }
    montar(lo);
  });
}

/** Texto com trechos **em negrito**. */
function Rico({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/(\*\*[^*]+\*\*)/g).map((parte, i) =>
        parte.startsWith("**") ? <strong key={i}>{parte.slice(2, -2)}</strong> : <Fragment key={i}>{parte}</Fragment>
      )}
    </>
  );
}

function BlocoView({ b }: { b: Bloco }) {
  switch (b.t) {
    case "espaco":
      return <div className="doc-espaco" />;
    case "via":
      return (
        <p className="doc-viaHead">
          # <u>{b.texto}</u>:
        </p>
      );
    case "lista":
      return (
        <ul className="doc-lista">
          {b.itens.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      );
    case "itens":
      return (
        <ol className="doc-itens">
          {b.itens.map((it, i) => (
            <li key={i}>
              {/* "1 - Medicamento ------------- quantidade": os traços são recalculados
                  por ajustarTracejados() para o conjunto caber numa linha só. */}
              <p
                className="doc-med"
                data-med=""
                dangerouslySetInnerHTML={{ __html: escapar(`${i + 1} - ${it.nome} ${"-".repeat(8)} ${it.quantidade}`) }}
              />
              <p className="doc-poso">{it.posologia}</p>
            </li>
          ))}
        </ol>
      );
    case "p": {
      const cls = [
        "doc-p",
        b.negrito && "font-bold",
        b.italico && "italic",
        b.centro && "text-center",
        b.justificado && "text-justify",
        b.grande && "doc-grande",
        b.sublinhado && "underline",
      ]
        .filter(Boolean)
        .join(" ");
      return (
        <p className={cls}>
          <Rico texto={b.texto} />
        </p>
      );
    }
  }
}

function DocumentoView({ doc, dados, editavel }: { doc: Documento; dados: Dados; editavel?: boolean }) {
  const editar = editavel ? { contentEditable: true, suppressContentEditableWarning: true, spellCheck: false } : {};
  const nome = dados.nome.toUpperCase();

  if (doc.kind === "folha") {
    return (
      <div className="doc">
        <Cabecalho />
        {doc.titulo && <h2 className="doc-titulo">{doc.titulo}</h2>}
        <div className="doc-corpo" {...editar}>
          {doc.mostrarNome && <p className="doc-nome">NOME: {nome}</p>}
          {doc.blocos.map((b, i) => (
            <BlocoView key={i} b={b} />
          ))}
        </div>
        <Rodape data={dados.data} fecho={doc.fecho} />
      </div>
    );
  }

  if (doc.kind === "canhoto") {
    // Réplica fiel do canhoto "MARCAÇÃO NO PUERPÉRIO HUMI" do modelo oficial (.docx):
    // caixa de 3,66 pol., Calibri 12 pt negrito, Paciente e Prontuário em branco para preencher à mão.
    return (
      <div className="doc">
        <div className="humi" {...editar}>
          <span className="humi-t" style={{ left: "0.07in", top: "0.3in" }}>PUERPÉRIO</span>
          <img src={arquivo("/instituicao/ufma-hospital.png")} alt="UFMA · Hospital Universitário" className="humi-img" style={{ left: "1.09in", top: "0.13in", width: "1.1in", height: "0.53in" }} />
          <span className="humi-t" style={{ left: "2.18in", top: "0.05in", lineHeight: "0.255in" }}>
            MARCAÇÃO NO
            <br />
            HUMI
          </span>
          <img src={arquivo("/instituicao/ebserh.png")} alt="EBSERH" className="humi-img" style={{ left: "1.1in", top: "0.87in", width: "1.04in", height: "0.29in" }} />
          {/* Campos preenchidos sobre as linhas do modelo (posições medidas no .docx oficial) */}
          <span className="humi-t" style={{ left: "0.07in", top: "1.24in" }}>Paciente:</span>
          <span className="humi-linha-campo" style={{ left: "0.717in", width: "2.82in", top: "1.438in" }} />
          <span className="humi-valor" style={{ left: "0.76in", width: "2.76in", top: "1.24in", fontSize: tamanhoNome(nome) }}>
            {nome}
          </span>
          <span className="humi-t" style={{ left: "0.07in", top: "1.68in" }}>Prontuário:</span>
          <span className="humi-linha-campo" style={{ left: "0.903in", width: "2.654in", top: "1.881in" }} />
          <span className="humi-valor" style={{ left: "0.95in", width: "2.58in", top: "1.68in" }}>
            {dados.prontuario}
          </span>
          <span className="humi-t" style={{ left: "0.07in", top: "2.016in", whiteSpace: "pre" }}>
            Data da Alta:   <span data-hoje="">{dados.data}</span>
          </span>
          <span className="humi-linha-campo" style={{ left: "0.713in", width: "2.237in", top: "2.908in" }} />
          <span className="humi-t" style={{ left: 0, right: 0, top: "2.925in", textAlign: "center", fontSize: "10pt" }}>
            Médico assinatura e carimbo
          </span>
        </div>
      </div>
    );
  }

  if (doc.kind === "mrpa") {
    return (
      <div className="doc">
        <h2 className="doc-tituloTabela">AFERIÇÃO DA PRESSÃO ARTERIAL – {nome}</h2>
        <table className="doc-tabela">
          <thead>
            <tr>
              <th>DIA E HORA</th>
              <th>MANHÃ</th>
              <th>TARDE</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 15 }, (_, i) => (
              <tr key={i}>
                <td />
                <td />
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        <div className="doc-orient" {...editar}>
          <p>
            <b>
              <u>Orientações para aferição da pressão arterial:</u>
            </b>
          </p>
          <p>
            <b>Realizar, preferencialmente, 3 aferições no período da manhã e 3 à tarde durante 5 dias.</b>
          </p>
          <p>
            Efetuar as medidas antes da tomada dos medicamentos anti-hipertensivos e antes do desjejum e do jantar, ou
            após duas horas.
          </p>
          <p>Manguito colocado no braço ao nível do coração e sem garroteamento por roupas apertadas.</p>
          <p>
            Pelo menos 5 minutos de repouso, sem estar de bexiga cheia, 30 minutos sem fumar, sem ingerir cafeína ou
            bebida alcoólica e sem ter praticado exercícios físicos.
          </p>
          <p>
            Posição sentada, em sala confortável, costas apoiadas e braço colocado sobre uma mesa com a palma da mão
            voltada para cima e sem movimentação durante as medidas. Permanecer imóvel, relaxado, pernas descruzadas,
            não falar e realizar as medidas com intervalos de 1 minuto.
          </p>
          <p>
            <b>
              <i>
                <u>PROCURAR EMERGÊNCIA SE PA &gt; 180/120 mmHg</u>
              </i>
            </b>
          </p>
        </div>
        <Rodape data={dados.data} />
      </div>
    );
  }

  // glicemia
  return (
    <div className="doc">
      <h2 className="doc-tituloTabela">MAPA PARA CONTROLE DA GLICEMIA – {nome}</h2>
      <table className="doc-tabela">
        <thead>
          <tr>
            <th>DATA</th>
            <th>
              Manhã
              <br />
              <small>(em jejum)</small>
            </th>
            <th>
              Tarde
              <br />
              <small>(2h após almoço)</small>
            </th>
            <th>
              Noite
              <br />
              <small>(antes de dormir)</small>
            </th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 20 }, (_, i) => (
            <tr key={i}>
              <td />
              <td />
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <Rodape data={dados.data} />
    </div>
  );
}
