"use client";

// Tema claro/escuro. A escolha ("system", "light" ou "dark") fica no localStorage; o script
// SCRIPT_TEMA, no <head>, aplica a classe "dark" antes da página aparecer (sem piscar).
// Ver node_modules/next/dist/docs/app/guides/preventing-flash-before-hydration.md (Themes).
import { useEffect, useSyncExternalStore } from "react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";

type Tema = "system" | "light" | "dark";
const CHAVE = "tema";
const EVENTO = "tema-mudou";

export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem("${CHAVE}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

function lerTema(): Tema {
  try {
    const t = localStorage.getItem(CHAVE);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

function aplicar(tema: Tema) {
  const escuro = tema === "dark" || (tema === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", escuro);
}

function assinar(avisar: () => void) {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener("storage", avisar);
  };
}

const ORDEM: Tema[] = ["system", "light", "dark"];
const ROTULO: Record<Tema, string> = { system: "Tema do sistema", light: "Tema claro", dark: "Tema escuro" };

export function BotaoTema({ className }: { className?: string }) {
  // No servidor (e na hidratação) o tema é desconhecido: null, e o ícone só aparece depois.
  const tema = useSyncExternalStore<Tema | null>(assinar, lerTema, () => null);

  // Seguindo o sistema, acompanha quando o sistema troca entre claro e escuro.
  useEffect(() => {
    if (tema !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const mudou = () => aplicar("system");
    mq.addEventListener("change", mudou);
    return () => mq.removeEventListener("change", mudou);
  }, [tema]);

  const atual = tema ?? "system";
  const proximo = ORDEM[(ORDEM.indexOf(atual) + 1) % ORDEM.length];
  const Icone = atual === "light" ? SunIcon : atual === "dark" ? MoonIcon : MonitorIcon;

  return (
    <button
      type="button"
      className={className}
      title={`${ROTULO[atual]} (clique para ${ROTULO[proximo].toLowerCase()})`}
      aria-label={ROTULO[atual]}
      onClick={() => {
        localStorage.setItem(CHAVE, proximo);
        aplicar(proximo);
        window.dispatchEvent(new Event(EVENTO));
      }}
    >
      {tema === null ? <span className="size-4" /> : <Icone className="size-4" />}
    </button>
  );
}
