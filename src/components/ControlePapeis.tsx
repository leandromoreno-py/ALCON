"use client";

import { useEffect, useRef, useState } from "react";
import {
  COR,
  ESTADOS,
  PAPEIS,
  ROTULO_PAPEL,
  estadoDe,
  situacaoDe,
  type Controle,
  type Estado,
  type PapelId,
  type Situacao,
} from "@/lib/controle";

type Props = {
  controle: Controle | null | undefined;
  hoje: string;
  aoMudar: (m: { situacao?: Situacao; papel?: PapelId; estado?: Estado; texto?: string }) => void;
  desativado?: boolean;
};

/** Seletor INTERNADO | ALTA + papéis com estado (pendente / impresso / finalizado / outro). */
export default function ControlePapeis({ controle, hoje, aoMudar, desativado }: Props) {
  const situacao = situacaoDe(controle);
  const [aberto, setAberto] = useState<PapelId | null>(null);
  const compacto = situacao === "alta"; // 3 papéis: mostra só o nome (a cor indica o estado)

  return (
    <div
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-verde-300 text-[11px] font-bold" role="group" aria-label="Situação">
        {(["internado", "alta"] as Situacao[]).map((s) => (
          <button
            key={s}
            type="button"
            disabled={desativado}
            aria-pressed={situacao === s}
            onClick={() => situacao !== s && aoMudar({ situacao: s })}
            className={`px-2 py-1.5 tracking-wide ${
              situacao === s
                ? s === "alta"
                  ? "bg-verde-950 text-verde-100"
                  : "bg-verde-800 text-white"
                : "bg-white text-verde-600 hover:bg-verde-50"
            }`}
          >
            {s === "alta" ? "ALTA" : "INTERNADO"}
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-wrap gap-1.5">
        {PAPEIS[situacao].map((papel) => {
          const { estado, texto } = estadoDe(controle, papel, hoje);
          const rotuloEstado = estado === "outro" ? texto || "outro" : ESTADOS.find((e) => e.id === estado)!.rotulo.toLowerCase();
          const mostrarEstado = !compacto || estado === "outro";
          return (
            <div key={papel} className="relative">
              <button
                type="button"
                disabled={desativado}
                onClick={() => setAberto(aberto === papel ? null : papel)}
                title={`${ROTULO_PAPEL[papel]}: ${rotuloEstado}`}
                className={`inline-flex max-w-[185px] items-center gap-1.5 rounded-full border py-1 pr-2 pl-2 text-xs font-semibold whitespace-nowrap ${COR[estado].chip} ${
                  aberto === papel ? "ring-2 ring-offset-1 ring-verde-600" : ""
                }`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${COR[estado].dot}`} />
                <span className="shrink-0">{ROTULO_PAPEL[papel]}</span>
                {mostrarEstado && <span className="truncate font-medium opacity-80">· {rotuloEstado}</span>}
                <span className="shrink-0 text-[9px] opacity-60">▾</span>
              </button>
              {aberto === papel && (
                <MenuEstados
                  titulo={ROTULO_PAPEL[papel]}
                  estado={estado}
                  texto={texto}
                  aoFechar={() => setAberto(null)}
                  aoEscolher={(e, t) => {
                    setAberto(null);
                    aoMudar({ papel, estado: e, texto: t });
                  }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MenuEstados({
  titulo,
  estado,
  texto,
  aoFechar,
  aoEscolher,
}: {
  titulo: string;
  estado: Estado;
  texto: string;
  aoFechar: () => void;
  aoEscolher: (e: Estado, texto?: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [outro, setOutro] = useState(estado === "outro" ? texto : "");
  const [digitando, setDigitando] = useState(estado === "outro");

  useEffect(() => {
    const fora = (ev: MouseEvent) => ref.current && !ref.current.contains(ev.target as Node) && aoFechar();
    const esc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        aoFechar();
      }
    };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", fora);
      document.removeEventListener("keydown", esc, true);
    };
  }, [aoFechar]);

  return (
    <div ref={ref} className="absolute top-full left-0 z-30 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-1.5 text-sm shadow-[0_12px_32px_rgba(15,42,29,0.18)]">
      <p className="px-2 pt-1.5 pb-1 text-[10.5px] font-bold tracking-wider text-slate-500 uppercase">{titulo}</p>
      {ESTADOS.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => (e.id === "outro" ? setDigitando(true) : aoEscolher(e.id))}
          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-verde-50 ${estado === e.id ? "bg-verde-50 font-semibold" : ""}`}
        >
          <span className={`h-2.5 w-2.5 rounded-full ${COR[e.id].dot}`} />
          {e.rotulo}
          {e.id === "outro" ? ":" : ""}
          {estado === e.id && e.id !== "outro" && <span className="ml-auto text-verde-700">✓</span>}
        </button>
      ))}
      {digitando && (
        <form
          className="flex gap-1 px-2 pt-1 pb-1.5 pl-7"
          onSubmit={(ev) => {
            ev.preventDefault();
            aoEscolher("outro", outro.trim());
          }}
        >
          <input
            autoFocus
            maxLength={60}
            value={outro}
            onChange={(ev) => setOutro(ev.target.value)}
            placeholder="descreva (ex.: falta carimbo)"
            className="min-w-0 flex-1 rounded-md border border-violet-400 px-2 py-1 text-[12.5px] outline-none focus:ring-2 focus:ring-violet-100"
          />
          <button type="submit" className="rounded-md bg-violet-600 px-2 text-xs font-semibold text-white hover:bg-violet-700">
            OK
          </button>
        </form>
      )}
    </div>
  );
}
