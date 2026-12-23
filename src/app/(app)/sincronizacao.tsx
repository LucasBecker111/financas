"use client";

// Atualização dos dados do banco em qualquer tela: o botão do topo busca sempre; ao abrir o app
// ou voltar para a aba, busca sozinho se houver novidade (a ação confere no servidor).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { atualizarDoBanco } from "./conexoes/acoes";

const CHAVE = "financas-sinc-auto-tentativa";
const INTERVALO_MIN = 15; // conferência automática: no máximo uma a cada 15 min neste navegador

type Estado = { tipo: "parado" } | { tipo: "rodando" } | { tipo: "pronto" } | { tipo: "erro"; texto: string };

const Contexto = createContext<{ rodando: boolean; atualizar: () => void }>({ rodando: false, atualizar: () => {} });

/** Roda só se nenhuma outra aba estiver atualizando; null = outra aba já está. */
async function comTrava<T>(f: () => Promise<T>): Promise<T | null> {
  if (!navigator.locks) return f();
  return navigator.locks.request("financas-sincronizacao", { ifAvailable: true }, (trava) => (trava ? f() : null));
}

export function Sincronizacao({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>({ tipo: "parado" });
  const ocupado = useRef(false);

  const executar = useCallback(
    async (forcar: boolean) => {
      if (ocupado.current) return;
      ocupado.current = true;
      // Na automática, o aviso só aparece se demorar (a conferência sem novidade é rápida).
      const aviso = setTimeout(() => setEstado({ tipo: "rodando" }), forcar ? 0 : 2500);
      let fim: Estado = { tipo: "parado" };
      try {
        const r = await comTrava(() => atualizarDoBanco(forcar));
        if (!r) fim = forcar ? { tipo: "erro", texto: "Já está atualizando em outra aba." } : fim;
        else if (r.erro) fim = { tipo: "erro", texto: r.erro };
        else if (r.feito) fim = { tipo: "pronto" };
        router.refresh(); // mesmo sem novidade: outra aba ou aparelho pode ter atualizado
      } catch {
        fim = { tipo: "erro", texto: "Não consegui atualizar os lançamentos do banco agora." };
      } finally {
        clearTimeout(aviso);
        ocupado.current = false;
        setEstado(fim);
      }
    },
    [router],
  );

  // Ao abrir o app e ao voltar para a aba.
  useEffect(() => {
    const conferir = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - Number(localStorage.getItem(CHAVE) ?? 0) < INTERVALO_MIN * 60 * 1000) return;
      localStorage.setItem(CHAVE, String(Date.now()));
      void executar(false);
    };
    conferir();
    document.addEventListener("visibilitychange", conferir);
    window.addEventListener("focus", conferir);
    return () => {
      document.removeEventListener("visibilitychange", conferir);
      window.removeEventListener("focus", conferir);
    };
  }, [executar]);

  // O aviso de pronto some sozinho; o de erro fica até clicar.
  useEffect(() => {
    if (estado.tipo !== "pronto") return;
    const t = setTimeout(() => setEstado({ tipo: "parado" }), 4000);
    return () => clearTimeout(t);
  }, [estado]);

  return (
    <Contexto value={{ rodando: estado.tipo === "rodando", atualizar: () => void executar(true) }}>
      {children}
      {estado.tipo !== "parado" && (
        <div
          role="status"
          className="fixed end-4 bottom-24 z-50 flex max-w-xs items-center gap-2 rounded-2xl border border-border bg-card px-4 py-2 text-xs shadow-lg lg:bottom-4"
        >
          {estado.tipo === "rodando" && (
            <>
              <RefreshCwIcon className="size-3.5 animate-spin text-primary" aria-hidden />
              Atualizando lançamentos do banco…
            </>
          )}
          {estado.tipo === "pronto" && (
            <>
              <CheckIcon className="size-3.5 text-emerald-600" aria-hidden />
              Lançamentos do banco atualizados
            </>
          )}
          {estado.tipo === "erro" && (
            <button type="button" title="Fechar aviso" onClick={() => setEstado({ tipo: "parado" })} className="flex items-center gap-2 text-start">
              <TriangleAlertIcon className="size-3.5 shrink-0 text-amber-500" aria-hidden />
              {estado.texto}
            </button>
          )}
        </div>
      )}
    </Contexto>
  );
}

/** Botão ↻ do topo, em todas as telas. */
export function BotaoAtualizar({ className }: { className?: string }) {
  const { rodando, atualizar } = useContext(Contexto);
  return (
    <button
      type="button"
      onClick={atualizar}
      disabled={rodando}
      title="Atualizar lançamentos do banco"
      aria-label="Atualizar lançamentos do banco"
      className={cn(className, "disabled:opacity-60")}
    >
      <RefreshCwIcon size={16} className={cn(rodando && "animate-spin")} />
    </button>
  );
}

/** "Atualizar agora" em texto (linha de status da tela Mês). */
export function LinkAtualizar() {
  const { rodando, atualizar } = useContext(Contexto);
  return (
    <button type="button" onClick={atualizar} disabled={rodando} className="font-medium text-primary hover:underline disabled:opacity-60">
      {rodando ? "Atualizando…" : "Atualizar agora"}
    </button>
  );
}
