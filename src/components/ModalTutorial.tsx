"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "./Modal";
import { arquivo } from "@/lib/caminho";

type Capitulo = { t: number; titulo: string };

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Vídeo tutorial do ALCON, com capítulos clicáveis (public/tutorial/). */
export default function ModalTutorial({ aoFechar, celular }: { aoFechar: () => void; celular?: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [capitulos, setCapitulos] = useState<Capitulo[]>([]);
  const [agora, setAgora] = useState(0);

  useEffect(() => {
    fetch(arquivo("/tutorial/capitulos.json"))
      .then((r) => r.json())
      .then(setCapitulos)
      .catch(() => setCapitulos([]));
  }, []);

  const atual = capitulos.reduce((i, c, k) => (agora >= c.t ? k : i), 0);
  const pular = (t: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = t + 0.05;
    v.play().catch(() => {});
  };

  return (
    <Modal
      aberto
      aoFechar={aoFechar}
      largura="max-w-[1320px]"
      semPadding
      titulo={
        <div className="flex items-center gap-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-verde-900 text-sm text-white">▶</span>
          <div>
            <h2 className="text-lg font-bold text-verde-950">Tutorial do ALCON</h2>
            <p className="text-xs text-slate-500">Clique num capítulo para ir direto à função</p>
          </div>
        </div>
      }
    >
      <div className={`grid ${celular ? "grid-cols-[minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)_290px]"}`}>
        <div className="bg-black">
          <video
            ref={video}
            src={arquivo("/tutorial/alcon-tutorial.mp4")}
            poster={arquivo("/tutorial/capa.jpg")}
            controls
            autoPlay
            playsInline
            preload="metadata"
            onTimeUpdate={(e) => setAgora(e.currentTarget.currentTime)}
            className="aspect-video w-full"
          />
        </div>
        <ol className={`overflow-y-auto border-slate-200 bg-verde-50 p-2 ${celular ? "max-h-64 border-t" : "max-h-[min(60vh,560px)] border-t lg:max-h-none lg:border-t-0 lg:border-l"}`}>
          {capitulos.map((c, i) => (
            <li key={c.t}>
              <button
                onClick={() => pular(c.t)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${
                  i === atual ? "bg-verde-900 font-semibold text-white" : "text-verde-950 hover:bg-white"
                }`}
              >
                <span className={`w-10 shrink-0 text-xs tabular-nums ${i === atual ? "text-verde-100" : "text-verde-600"}`}>{mmss(c.t)}</span>
                {c.titulo}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </Modal>
  );
}
