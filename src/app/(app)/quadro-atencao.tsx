"use client";

// Quadro "Atenção" da tela Mês: abre recolhido (uma linha com o resumo); a escolha fica guardada no navegador.
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const CHAVE = "mes-atencao-aberto";

export function QuadroAtencao({ total, passaram, children }: { total: number; passaram: number; children: ReactNode }) {
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o que foi guardado só no navegador
      if (localStorage.getItem(CHAVE) === "1") setAberto(true);
    } catch {}
  }, []);

  const alternar = () => {
    setAberto(!aberto);
    try {
      localStorage.setItem(CHAVE, aberto ? "0" : "1");
    } catch {}
  };

  return (
    <section className="rounded-2xl border border-border bg-card shadow-sm">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls="quadro-atencao"
        onClick={alternar}
        className="flex w-full items-center gap-2 rounded-2xl px-5 py-3 text-start text-sm hover:bg-muted/40"
      >
        <span className="font-semibold">Atenção</span>
        <span className="min-w-0 flex-1 text-xs text-muted-foreground">
          {total} {total === 1 ? "categoria" : "categorias"}
          {passaram > 0 && (
            <>
              , <span className="text-rose-500">{passaram} {passaram === 1 ? "passou" : "passaram"} do limite</span>
            </>
          )}
        </span>
        <ChevronDownIcon className={cn("size-4 shrink-0 text-muted-foreground transition-transform", aberto && "rotate-180")} />
      </button>
      <div id="quadro-atencao" hidden={!aberto} className="px-5 pb-4">
        {children}
      </div>
    </section>
  );
}
