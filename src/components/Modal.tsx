"use client";

import { useEffect } from "react";

type Props = {
  aberto: boolean;
  aoFechar: () => void;
  titulo: React.ReactNode;
  children: React.ReactNode;
  largura?: string;
  altura?: string;
  semPadding?: boolean;
};

export default function Modal({ aberto, aoFechar, titulo, children, largura = "max-w-lg", altura = "max-h-[90vh]", semPadding }: Props) {
  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && aoFechar();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [aberto, aoFechar]);

  if (!aberto) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-verde-950/55 p-3 backdrop-blur-[2px] sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}
      role="dialog"
      aria-modal="true"
    >
      <div className={`flex ${altura} w-full ${largura} flex-col overflow-hidden rounded-2xl bg-white shadow-2xl`}>
        <div className="flex items-center gap-4 border-b border-slate-200 px-6 py-4">
          <div className="min-w-0 flex-1">{titulo}</div>
          <button
            onClick={aoFechar}
            className="rounded-md px-2 text-2xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>
        <div className={`min-h-0 flex-1 ${semPadding ? "" : "overflow-y-auto px-6 py-5"}`}>{children}</div>
      </div>
    </div>
  );
}
