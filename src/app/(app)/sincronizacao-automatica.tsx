"use client";

// Ao abrir o app: se a última sincronização com o banco tiver mais de 6 h, busca de novo
// sozinho (a ação confere no servidor) e recarrega a tela. Mostra um aviso pequeno enquanto isso.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { sincronizarSeAntigo } from "./conexoes/acoes";

const CHAVE = "financas-sinc-auto-tentativa";
const INTERVALO_MIN = 15; // não tenta de novo antes disso no mesmo navegador

type Estado = { tipo: "parado" } | { tipo: "rodando" } | { tipo: "pronto"; texto: string } | { tipo: "erro"; texto: string };

export function SincronizacaoAutomatica() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>({ tipo: "parado" });

  useEffect(() => {
    const ultima = Number(localStorage.getItem(CHAVE) ?? 0);
    if (Date.now() - ultima < INTERVALO_MIN * 60 * 1000) return;
    localStorage.setItem(CHAVE, String(Date.now()));
    let vivo = true;
    const aviso = setTimeout(() => vivo && setEstado({ tipo: "rodando" }), 400); // só aparece se demorar
    sincronizarSeAntigo()
      .then((r) => {
        clearTimeout(aviso);
        if (!vivo) return;
        if (!r.feito) {
          setEstado(r.erro ? { tipo: "erro", texto: r.erro } : { tipo: "parado" });
          return;
        }
        router.refresh();
        setEstado(r.erro ? { tipo: "erro", texto: r.erro } : { tipo: "pronto", texto: "Lançamentos do banco atualizados" });
      })
      .catch(() => {
        clearTimeout(aviso);
        if (vivo) setEstado({ tipo: "erro", texto: "Não consegui atualizar os lançamentos do banco agora." });
      });
    return () => {
      vivo = false;
      clearTimeout(aviso);
    };
  }, [router]);

  // O aviso de pronto some sozinho; o de erro fica até clicar.
  useEffect(() => {
    if (estado.tipo !== "pronto") return;
    const t = setTimeout(() => setEstado({ tipo: "parado" }), 4000);
    return () => clearTimeout(t);
  }, [estado]);

  if (estado.tipo === "parado") return null;
  return (
    <div
      role="status"
      className="fixed end-4 bottom-24 z-50 flex max-w-xs items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-xs shadow-lg lg:bottom-4"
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
          {estado.texto}
        </>
      )}
      {estado.tipo === "erro" && (
        <button type="button" onClick={() => setEstado({ tipo: "parado" })} className="flex items-center gap-2 text-start">
          <TriangleAlertIcon className="size-3.5 shrink-0 text-amber-500" aria-hidden />
          {estado.texto}
        </button>
      )}
    </div>
  );
}
