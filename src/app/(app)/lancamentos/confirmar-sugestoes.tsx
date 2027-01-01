"use client";

// Faixa da lista: quantas linhas têm categoria sugerida e o botão para aceitar todas.
import { useState, useTransition } from "react";
import { SparklesIcon } from "lucide-react";
import { confirmarSugestoes } from "./acoes";

export function ConfirmarSugestoes({ sugestoes }: { sugestoes: { id: string; categoriaId: string }[] }) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border bg-primary/5 px-5 py-2.5 text-xs">
      <span className="flex items-center gap-2">
        <SparklesIcon className="size-3.5 shrink-0 text-primary" aria-hidden />
        {sugestoes.length} {sugestoes.length === 1 ? "sugestão" : "sugestões"} de categoria
      </span>
      <button
        type="button"
        disabled={salvando}
        onClick={() => {
          setErro(null);
          iniciar(async () => {
            try {
              await confirmarSugestoes(sugestoes);
            } catch {
              setErro("Não foi possível gravar todas. Recarregue a página e tente de novo.");
            }
          });
        }}
        className="min-h-8 font-semibold text-primary hover:underline disabled:opacity-50"
      >
        {salvando ? "Gravando…" : sugestoes.length === 1 ? "Confirmar" : "Confirmar todas"}
      </button>
      {erro && (
        <p role="alert" className="w-full text-rose-600 dark:text-rose-400">
          {erro}
        </p>
      )}
    </div>
  );
}
