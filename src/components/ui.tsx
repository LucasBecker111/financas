import type { ReactNode } from "react";
import { formatarReais } from "@/lib/dinheiro";

export const campo =
  "mt-1 w-full rounded border border-neutral-300 bg-transparent px-2 py-1.5 text-sm dark:border-neutral-700";
export const botao =
  "rounded bg-neutral-900 px-3 py-1.5 text-sm text-white hover:bg-neutral-700 dark:bg-neutral-100 dark:text-neutral-900";
export const botaoSecundario =
  "rounded border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800";
export const botaoPerigo =
  "rounded border border-red-400 px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950";
export const cartaoUi = "rounded-lg border border-neutral-200 p-4 dark:border-neutral-800";

export function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="text-neutral-600 dark:text-neutral-400">{rotulo}</span>
      {children}
    </label>
  );
}

export function Valor({ centavos, className = "" }: { centavos: number; className?: string }) {
  const cor = centavos < 0 ? "text-red-600" : centavos > 0 ? "text-green-700 dark:text-green-500" : "";
  return <span className={`tabular-nums ${cor} ${className}`}>{formatarReais(centavos)}</span>;
}

/** Mostra ?erro= e ?ok= vindos de uma Server Action. */
export function Mensagens({ erro, ok }: { erro?: string | string[]; ok?: string | string[] }) {
  return (
    <>
      {typeof erro === "string" && (
        <p className="rounded border border-red-400 p-3 text-sm text-red-600">{erro}</p>
      )}
      {typeof ok === "string" && (
        <p className="rounded border border-green-500 p-3 text-sm text-green-700 dark:text-green-500">
          {ok}
        </p>
      )}
    </>
  );
}

const rotulos: Record<string, { texto: string; cor: string }> = {
  aberta: { texto: "Aberta", cor: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300" },
  fechada: { texto: "Fechada", cor: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  parcial: { texto: "Paga em parte", cor: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  paga: { texto: "Paga", cor: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300" },
  atrasada: { texto: "Atrasada", cor: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300" },
};

export function Selo({ situacao }: { situacao: string }) {
  const r = rotulos[situacao] ?? { texto: situacao, cor: "" };
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${r.cor}`}>{r.texto}</span>;
}
