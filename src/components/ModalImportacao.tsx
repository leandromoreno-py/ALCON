"use client";

import { useState } from "react";
import Modal from "./Modal";
import type { LinhaPaciente } from "@/lib/types";

type Props = {
  aberto: boolean;
  nomeArquivo: string;
  linhas: LinhaPaciente[];
  avisos: string[];
  prontuariosAtivos: Set<string>;
  aoFechar: () => void;
  aoConfirmar: (opcoes: { substituir: boolean }) => Promise<void>;
};

export default function ModalImportacao({
  aberto,
  nomeArquivo,
  linhas,
  avisos,
  prontuariosAtivos,
  aoFechar,
  aoConfirmar,
}: Props) {
  const [substituir, setSubstituir] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const novos = linhas.filter((l) => !prontuariosAtivos.has(l.prontuario)).length;
  const noArquivo = new Set(linhas.map((l) => l.prontuario));
  const saem = [...prontuariosAtivos].filter((p) => !noArquivo.has(p)).length;

  return (
    <Modal
      aberto={aberto}
      aoFechar={aoFechar}
      largura="max-w-2xl"
      titulo={
        <div>
          <h2 className="text-lg font-bold text-slate-900">Admitir pacientes</h2>
          <p className="truncate text-sm text-slate-500">{nomeArquivo}</p>
        </div>
      }
    >
      <p className="mb-3 text-sm text-slate-700">
        <strong>{linhas.length}</strong> paciente(s) no arquivo — <strong>{novos}</strong> novo(s),{" "}
        <strong>{linhas.length - novos}</strong> já na lista (leito e nome serão atualizados).
      </p>

      {avisos.length > 0 && (
        <ul className="mb-3 max-h-28 list-disc overflow-y-auto rounded-md bg-amber-50 py-2 pl-8 pr-3 text-xs text-amber-800">
          {avisos.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}

      <div className="mb-4 max-h-72 overflow-y-auto rounded-md border border-slate-200">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-slate-100 text-left text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Leito</th>
              <th className="px-3 py-2">Prontuário</th>
              <th className="px-3 py-2">Nome</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.prontuario} className="border-t border-slate-100">
                <td className="px-3 py-1.5 font-semibold">{l.leito}</td>
                <td className="px-3 py-1.5 font-mono">{l.prontuario}</td>
                <td className="px-3 py-1.5 uppercase">{l.nome}</td>
                <td className="px-3 py-1.5 text-right">
                  {!prontuariosAtivos.has(l.prontuario) && (
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                      novo
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <label className="mb-5 flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={substituir}
          onChange={(e) => setSubstituir(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          Este arquivo é o censo completo: dar alta a quem não está nele
          {substituir && saem > 0 && (
            <strong className="text-red-700"> ({saem} paciente(s) sairão da lista)</strong>
          )}
        </span>
      </label>

      <div className="flex justify-end gap-2">
        <button onClick={aoFechar} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
          Cancelar
        </button>
        <button
          disabled={salvando || linhas.length === 0}
          onClick={async () => {
            setSalvando(true);
            await aoConfirmar({ substituir });
            setSalvando(false);
            setSubstituir(false);
          }}
          className="rounded-lg bg-roxo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-roxo-900 disabled:opacity-60"
        >
          {salvando ? "Admitindo…" : `Admitir ${linhas.length} paciente(s)`}
        </button>
      </div>
    </Modal>
  );
}
