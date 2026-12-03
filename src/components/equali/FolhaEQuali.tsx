/* eslint-disable @next/next/no-img-element */
import { arquivo } from "@/lib/caminho";
import type { Formulario, Marca } from "@/lib/equali/formularios";

/** Reduz a fonte para o texto caber na largura (estimativa por caracteres, Arial). */
function caber(texto: string, w: number | undefined, tam: number) {
  if (!w || !texto) return tam;
  const larg = texto.length * 0.54 * tam;
  return larg > w ? Math.max(6, (w / (texto.length * 0.54)) * 0.98) : tam;
}

/** Texto em caixa (várias linhas): reduz a fonte até caber na altura. */
function caberCaixa(texto: string, w: number, h: number, tam: number) {
  let t = tam;
  const linhas = (tt: number) =>
    texto.split("\n").reduce((n, l) => n + Math.max(1, Math.ceil((l.length * 0.52 * tt) / w)), 0);
  while (t > 6 && linhas(t) * t * 1.18 > h) t -= 0.25;
  return t;
}

function MarcaView({ m, valor }: { m: Marca; valor: string }) {
  const tam = m.tam ?? 10;
  const base: React.CSSProperties = { position: "absolute", top: `${m.y}pt`, fontWeight: m.negrito ? 700 : 400, lineHeight: 1.18 };

  if (m.marcaSe !== undefined) {
    if (valor !== m.marcaSe) return null;
    return <span style={{ ...base, left: `${m.x}pt`, fontSize: `${tam}pt`, ...(m.w ? { width: `${m.w}pt`, textAlign: "center" } : {}) }}>X</span>;
  }
  if (!valor) return null;

  if (m.data) {
    const p = valor.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!p) return null;
    return (
      <>
        {[p[1], p[2], p[3]].map((parte, i) => (
          <span key={i} style={{ ...base, left: `${m.data![i]}pt`, fontSize: `${tam}pt`, ...(m.dataW ? { width: `${m.dataW[i]}pt`, textAlign: "center" } : {}) }}>
            {parte}
          </span>
        ))}
      </>
    );
  }

  if (m.casas) {
    const digitos = valor.replace(/\D/g, "").split("");
    const [x0, passo0, xMax] = m.casas;
    const passo = digitos.length > 0 && x0 + digitos.length * passo0 > xMax ? (xMax - x0) / digitos.length : passo0;
    return (
      <>
        {digitos.map((d, i) => (
          <span key={i} style={{ ...base, left: `${x0 + i * passo + passo / 2 - tam * 0.28}pt`, fontSize: `${tam}pt` }}>
            {d}
          </span>
        ))}
      </>
    );
  }

  if (m.h && m.w) {
    return (
      <span
        style={{
          ...base,
          left: `${m.x}pt`,
          width: `${m.w}pt`,
          height: `${m.h}pt`,
          fontSize: `${caberCaixa(valor, m.w, m.h, tam)}pt`,
          whiteSpace: "pre-wrap",
          overflow: "hidden",
        }}
      >
        {valor}
      </span>
    );
  }

  return (
    <span
      style={{
        ...base,
        left: `${m.x}pt`,
        width: m.w ? `${m.w}pt` : undefined,
        textAlign: m.centro ? "center" : undefined,
        fontSize: `${caber(valor, m.w, tam)}pt`,
        whiteSpace: "nowrap",
        overflow: "hidden",
      }}
    >
      {valor}
    </span>
  );
}

/** Uma página do formulário oficial (A4), com os valores escritos por cima. */
export function FolhaEQuali({ form, pagina, valores }: { form: Formulario; pagina: number; valores: Record<string, string> }) {
  const paisagem = form.orientacao === "paisagem";
  return (
    <div className={`eq-pg eq-${form.id} ${paisagem ? "eq-paisagem" : ""}`}>
      <img src={arquivo(`/equali/fundos/${form.id}-${pagina + 1}.png`)} alt="" className="eq-fundo" />
      {form.marcas
        .filter((m) => (m.pag ?? 0) === pagina)
        .map((m, i) => (
          <MarcaView key={i} m={m} valor={valores[m.v] ?? ""} />
        ))}
    </div>
  );
}
