"use client";

import { useEffect, useState } from "react";

/** Data e hora atuais, atualizadas a cada 30 s (só no navegador). */
export default function Relogio() {
  const [agora, setAgora] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setAgora(new Date());
    const t0 = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(t0);
      clearInterval(id);
    };
  }, []);
  if (!agora) return <span>&nbsp;</span>;
  return (
    <span>
      {agora.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })} ·{" "}
      {agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
    </span>
  );
}
