"use client";

// Abrir/fechar grupos na visão do ano: clique na linha do grupo mostra ou esconde as subcategorias.
// Começa tudo fechado; o que foi aberto fica guardado no navegador (localStorage).
// Subcategorias sem valor no ano ficam escondidas até "Mostrar categorias sem valor".
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const CHAVE = "orcamento-ano-grupos-abertos";

type Ctx = { abertos: Set<string>; alternar: (id: string) => void };
const Contexto = createContext<Ctx>({ abertos: new Set(), alternar: () => {} });

export function GruposRecolhiveis({
  ids,
  comVazias,
  children,
}: {
  ids: string[];
  /** Grupos que têm subcategoria sem valor no ano. */
  comVazias: string[];
  children: ReactNode;
}) {
  const [mostrarVazias, setMostrarVazias] = useState(false);
  const [abertos, setAbertos] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const salvos = JSON.parse(localStorage.getItem(CHAVE) ?? "[]");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê o que foi guardado só no navegador
      if (Array.isArray(salvos)) setAbertos(new Set(salvos.filter((x) => typeof x === "string")));
    } catch {}
  }, []);

  const guardar = (novo: Set<string>) => {
    setAbertos(novo);
    try {
      localStorage.setItem(CHAVE, JSON.stringify([...novo]));
    } catch {}
  };
  const alternar = (id: string) => {
    const novo = new Set(abertos);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    guardar(novo);
  };
  const todosAbertos = ids.length > 0 && ids.every((id) => abertos.has(id));

  return (
    <Contexto.Provider value={{ abertos, alternar }}>
      {/* Subcategorias de grupos fechados ficam escondidas (as linhas vêm prontas do servidor). */}
      <style>
        {ids
          .filter((id) => !abertos.has(id))
          .map((id) => `tr[data-grupo="${id.replace(/[^\w:-]/g, "")}"]{display:none}`)
          .concat(mostrarVazias ? [] : ["tr[data-vazia]{display:none}"])
          .join("")}
      </style>
      <div className="flex flex-wrap justify-end gap-1 border-b border-border px-4 py-2">
        {comVazias.length > 0 && (
          <button
            type="button"
            aria-pressed={mostrarVazias}
            onClick={() => {
              // Ao mostrar, abre os grupos delas: fechados, nada apareceria.
              if (!mostrarVazias) guardar(new Set([...abertos, ...comVazias]));
              setMostrarVazias(!mostrarVazias);
            }}
            className="rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-muted"
          >
            {mostrarVazias ? "Esconder categorias sem valor" : "Mostrar categorias sem valor"}
          </button>
        )}
        <button
          type="button"
          onClick={() => guardar(todosAbertos ? new Set() : new Set(ids))}
          className="rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-muted"
        >
          {todosAbertos ? "Fechar todas" : "Abrir todas"}
        </button>
      </div>
      {children}
    </Contexto.Provider>
  );
}

/** Linha do grupo: clicável quando tem subcategorias. */
export function LinhaDoGrupo({ id, className, children }: { id: string | null; className?: string; children: ReactNode }) {
  const { abertos, alternar } = useContext(Contexto);
  if (!id) return <tr className={className}>{children}</tr>;
  const aberto = abertos.has(id);
  return (
    <tr
      className={cn(className, "cursor-pointer select-none")}
      onClick={() => alternar(id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          alternar(id);
        }
      }}
      tabIndex={0}
      aria-expanded={aberto}
    >
      {children}
    </tr>
  );
}

/** Setinha ao lado do nome do grupo. */
export function Seta({ id }: { id: string }) {
  const { abertos } = useContext(Contexto);
  return (
    <ChevronRightIcon
      className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", abertos.has(id) && "rotate-90")}
      aria-hidden
    />
  );
}
