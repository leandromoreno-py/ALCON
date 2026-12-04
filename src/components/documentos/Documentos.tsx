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
    return { id: doc.id, rotulo: doc.rotulo, html, sig: assinatura(html), cheia: doc.kind === "controle" };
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
  itens: { id: string; sig: string; html: string; rotulo: string; cheia?: boolean }[];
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
              <div className={`doc-via ${d.cheia ? "doc-via-cheia" : ""}`} data-doc={d.id} data-sig={d.sig} dangerouslySetInnerHTML={{ __html: comData(d.html, data) }} />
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
    // Mexe só no trecho de traços, para preservar negrito/itálico/sublinhado do resto da linha
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let noTraco: Text | null = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (/-{2,}/.test(n.nodeValue ?? "")) {
        noTraco = n as Text;
        break;
      }
    }
    const partes = noTraco?.nodeValue?.match(/^([\s\S]*?)\s*-{2,}\s*([\s\S]*)$/);
    const montar = (n: number) => {
      if (noTraco && partes) {
        const antes = partes[1] ? partes[1] + " " : noTraco.previousSibling || noTraco.parentNode !== el ? " " : "";
        const depois = partes[2] ? " " + partes[2] : noTraco.nextSibling || noTraco.parentNode !== el ? " " : "";
        noTraco.nodeValue = `${antes}${"-".repeat(n)}${depois}`;
      } else {
        el.textContent = `${esquerda} ${"-".repeat(n)}${direita ? " " + direita : ""}`;
      }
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

  if (doc.kind === "controle") return <ControleEspecial doc={doc} nome={nome} editar={editar} />;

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

/* ============================================================
 * Receituário de controle especial — réplica do formulário FOR.GAS.795 (A4).
 * Coordenadas em pontos (pt), medidas no .docx oficial.
 * ============================================================ */
type DocControle = Extract<Documento, { kind: "controle" }>;

const Lh = ({ y, x1, x2, g = 1 }: { y: number; x1: number; x2: number; g?: number }) => (
  <span className="rce-h" style={{ top: `${y}pt`, left: `${x1}pt`, width: `${x2 - x1}pt`, borderTopWidth: `${g}pt` }} />
);
const T = ({ x, y, w, c, b, s, children }: { x: number; y: number; w?: number; c?: boolean; b?: boolean; s?: number; children: React.ReactNode }) => (
  <span
    className="rce-t"
    style={{
      left: `${x}pt`,
      top: `${y}pt`,
      width: w ? `${w}pt` : undefined,
      textAlign: c ? "center" : undefined,
      fontWeight: b ? 700 : undefined,
      fontSize: s ? `${s}pt` : undefined,
    }}
  >
    {children}
  </span>
);

/** Quebra o texto em linhas de até ~n caracteres, sem cortar palavras. */
function quebrar(texto: string, n: number) {
  const linhas: string[] = [];
  texto.split(/\n/).forEach((par) => {
    let atual = "";
    par.split(/\s+/).forEach((p) => {
      if ((atual + " " + p).trim().length > n) {
        if (atual) linhas.push(atual);
        atual = p;
      } else atual = (atual + " " + p).trim();
    });
    linhas.push(atual);
  });
  return linhas;
}

function ControleEspecial({ doc, nome, editar }: { doc: DocControle; nome: string; editar: Record<string, unknown> }) {
  // Linhas da prescrição: 1ª após "Prescrição:" (y 389,9) e mais 6 linhas pautadas até y 554
  const linhas: { texto: string; med?: boolean; centro?: boolean }[] = [{ texto: `# ${doc.via}:`, centro: true }];
  doc.itens.forEach((it, i) => {
    linhas.push({ texto: `${i + 1} - ${it.nome} ${"-".repeat(8)} ${it.quantidade}`, med: true });
    quebrar(it.posologia, 84).forEach((l) => l && linhas.push({ texto: l }));
  });
  const L = linhas.length <= 7 ? 27.3 : (27.3 * 6) / (linhas.length - 1);
  const fonte = linhas.length <= 7 ? 11.5 : Math.max(8, 11.5 * (L / 27.3));
  const topo = 389.9 - (L / 2 + 0.36 * fonte) - 3;

  return (
    <div className="rce">
      {/* Moldura e cabeçalho */}
      <span className="rce-v" style={{ left: "34.6pt", top: "24.1pt", height: "793.8pt" }} />
      <span className="rce-v" style={{ left: "559.4pt", top: "24.1pt", height: "793.8pt" }} />
      <Lh y={24.1} x1={34.6} x2={560.9} />
      <Lh y={40.7} x1={222.8} x2={560.9} />
      <Lh y={57.2} x1={34.6} x2={560.9} />
      <Lh y={73.8} x1={34.6} x2={560.9} />
      <Lh y={94.3} x1={34.6} x2={560.9} />
      <Lh y={816.5} x1={34.6} x2={560.9} />
      <span className="rce-v" style={{ left: "222.8pt", top: "24.1pt", height: "49.7pt" }} />
      <span className="rce-v" style={{ left: "397pt", top: "57.2pt", height: "16.6pt" }} />
      <img src={arquivo("/instituicao/faixa-logos.png")} alt="UFMA · Hospital Universitário · EBSERH" className="rce-img" style={{ left: "41pt", top: "26pt", width: "176pt", height: "28.2pt" }} />
      <T x={226} y={26} b s={10.5}>HOSPITAL UNIVERSITÁRIO DA UNIVERSIDADE FEDERAL DO MARANHÃO</T>
      <T x={226} y={42.5} b s={10.5}>GERÊNCIA DE ATENÇÃO À SAÚDE</T>
      <T x={37} y={59.2} s={10}>
        Tipo de Documento: <b>FORMULÁRIO</b>
      </T>
      <T x={226} y={59.2} s={10}>FOR.GAS.795</T>
      <T x={400} y={59.2} s={10}>Versão: 02</T>
      <T x={34.6} y={73.5} w={526} c b s={17}>RECEITUÁRIO CONTROLE ESPECIAL</T>

      {/* Identificação do emitente */}
      <span className="rce-box" style={{ left: "45.7pt", top: "111.6pt", width: "285.1pt", height: "188.3pt" }} />
      <span className="rce-cx" style={{ left: "61.9pt", top: "124.6pt", width: "256.3pt", height: "16.5pt" }} />
      <T x={61.9} y={124.9} w={256.3} c b s={11.5}>IDENTIFICAÇÃO DO EMITENTE</T>
      <T x={45.7} y={153.5} w={285.1} c b s={11.5}>
        HOSPITAL UNIVERSITÁRIO DA UNIVERSIDADE
        <br />
        FEDERAL DO MARANHÃO (HU-UFMA)
      </T>
      <T x={45.7} y={185} w={285.1} c s={11.5}>
        Rua Barão de Itapary, nº 227 - Centro
        <br />
        CEP. 65020-070 - CNPJ 15.126.437/0004-96
        <br />
        Contato: (098) 2109-1000 / huufma@huufma.br
      </T>
      <Lh y={281.2} x1={75.6} x2={304.6} />
      <T x={45.7} y={282} w={285.1} c s={11.5}>Nome completo e CRM do prescritor</T>
      <T x={388} y={154.5} s={11.5}>
        1ª VIA FARMÁCIA
        <br />
        2ª VIA PACIENTE
      </T>

      {/* Paciente / endereço / prescrição */}
      <Lh y={308.5} x1={48.6} x2={560.9} />
      <span className="rce-v" style={{ left: "438.5pt", top: "308.5pt", height: "28.8pt" }} />
      <T x={441} y={308.8} s={11.5}>DT NASC.</T>
      <T x={51} y={321.5} s={14}>Paciente:</T>
      <Lh y={335.9} x1={115.9} x2={546.8} />
      <span className="rce-valor" style={{ left: "120pt", top: "320.5pt", width: "315pt", fontSize: nome.length > 40 ? "10pt" : "12pt" }} {...editar}>
        {nome}
      </span>
      <T x={51} y={348.5} s={14}>Endereço:</T>
      <Lh y={362.9} x1={115.2} x2={550.1} />
      <T x={51} y={375.5} s={14}>Prescrição:</T>
      {[389.9, 417.6, 445.0, 472.3, 499.7, 526.7, 554.0].map((y, i) => (
        <Lh key={y} y={y} x1={i === 0 ? 129.2 : 48.6} x2={i === 0 ? 550.1 : 546.8} />
      ))}
      <div className="rce-presc" style={{ top: `${topo}pt`, fontSize: `${fonte}pt` }} {...editar}>
        {linhas.map((l, i) =>
          l.med ? (
            <p
              key={i}
              className="doc-med"
              data-med=""
              style={{ height: `${L}pt`, lineHeight: `${L}pt`, marginLeft: i === 0 ? "132pt" : "52pt", marginRight: i === 0 ? "45.2pt" : "48.5pt" }}
              dangerouslySetInnerHTML={{ __html: escapar(l.texto) }}
            />
          ) : (
            <p
              key={i}
              style={{
                height: `${L}pt`,
                lineHeight: `${L}pt`,
                marginLeft: i === 0 ? "132pt" : "52pt",
                marginRight: i === 0 ? "45.2pt" : "48.5pt",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textAlign: l.centro ? "center" : undefined,
                fontWeight: l.centro ? 700 : undefined,
              }}
            >
              {l.texto}
            </p>
          )
        )}
      </div>

      {/* Identificação do comprador */}
      <span className="rce-box" style={{ left: "45pt", top: "569.9pt", width: "286.6pt", height: "206.3pt" }} />
      <span className="rce-cx" style={{ left: "88.6pt", top: "582.1pt", width: "176pt", height: "14.4pt" }} />
      <T x={88.6} y={582.3} w={176} c b s={11.5}>IDENTIFICAÇÃO DO COMPRADOR</T>
      <T x={64} y={613.6} s={11.5}>Nome:</T>
      <Lh y={631.1} x1={102.6} x2={318.2} />
      <Lh y={656.6} x1={62.6} x2={318.6} />
      <T x={64} y={660} s={11.5}>Ident.</T>
      <Lh y={677.2} x1={91.8} x2={211} />
      <T x={212} y={660} s={11.5}>Órg. Emis</T>
      <Lh y={677.2} x1={264.6} x2={318.6} />
      <T x={64} y={681} s={11.5}>End.</T>
      <Lh y={697.7} x1={91.8} x2={318.6} />
      <Lh y={718.2} x1={62.6} x2={318.6} />
      <T x={64} y={722} s={11.5}>Cidade:</T>
      <Lh y={738.7} x1={116.6} x2={318.6} />
      <T x={64} y={742} s={11.5}>Telefone:</T>
      <Lh y={759.2} x1={116.6} x2={318.6} />

      {/* Identificação do fornecedor */}
      <span className="rce-box" style={{ left: "334.8pt", top: "569.5pt", width: "216.7pt", height: "205.2pt" }} />
      <span className="rce-cx" style={{ left: "357.8pt", top: "582.1pt", width: "176.1pt", height: "14.4pt" }} />
      <T x={357.8} y={582.3} w={176.1} c b s={11.5}>IDENTIFICAÇÃO DO FORNECEDOR</T>
      <T x={441} y={679} s={11.5}>Data:</T>
      <T x={486} y={679} s={11.5}>/</T>
      <T x={509} y={679} s={11.5}>/</T>
      <Lh y={696.6} x1={466.2} x2={533.5} />
      <Lh y={740.2} x1={358.6} x2={533.5} />
      <T x={334.8} y={740} w={216.7} c s={11.5}>Assinatura do Farmacêutico</T>

      {/* Rodapé */}
      <T x={34.6} y={789} w={526} c b s={11.5}>
        &quot;Somos um hospital 100% SUS.
        <br />
        Caso alguém cobre por qualquer atendimento, NÃO PAGUE e procure a Ouvidoria.&quot;
      </T>
    </div>
  );
}
