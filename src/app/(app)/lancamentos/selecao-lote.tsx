"use client";

// Seleção de lançamentos na lista e barra para aplicar uma categoria a todos de uma vez.
import { createContext, useContext, useState, useTransition } from "react";
import { XIcon } from "lucide-react";
import type { Grupo } from "@/lib/categorias";
import { NOVA_CATEGORIA, OpcoesCategoria } from "@/components/categorias";
import { useNovaCategoria } from "@/components/nova-categoria";
import { cn } from "@/lib/utils";
import { definirCategoriaEmLote } from "./acoes";

type Selecao = {
  marcados: Set<string>;
  alternar: (id: string) => void;
  definir: (ids: string[], marcar: boolean) => void;
  limpar: () => void;
};

const Contexto = createContext<Selecao | null>(null);

function useSelecao() {
  const s = useContext(Contexto);
  if (!s) throw new Error("useSelecao fora de SelecaoLote");
  return s;
}

const caixa = "size-4 cursor-pointer rounded accent-primary align-middle";

/** Guarda a seleção; envolve a tabela e a barra. */
export function SelecaoLote({ children }: { children: React.ReactNode }) {
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const valor: Selecao = {
    marcados,
    alternar: (id) =>
      setMarcados((atual) => {
        const novo = new Set(atual);
        if (novo.has(id)) novo.delete(id);
        else novo.add(id);
        return novo;
      }),
    definir: (ids, marcar) =>
      setMarcados((atual) => {
        const novo = new Set(atual);
        for (const id of ids) {
          if (marcar) novo.add(id);
          else novo.delete(id);
        }
        return novo;
      }),
    limpar: () => setMarcados(new Set()),
  };
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Caixa de uma linha (fica acima do link que cobre a linha). */
export function CaixaLinha({ id, descricao }: { id: string; descricao: string }) {
  const { marcados, alternar } = useSelecao();
  return (
    <input
      type="checkbox"
      aria-label={`Selecionar ${descricao}`}
      checked={marcados.has(id)}
      onChange={() => alternar(id)}
      className={cn(caixa, "relative z-10")}
    />
  );
}

/** Caixa do cabeçalho: marca ou desmarca todos os lançamentos da lista (respeita o filtro). */
export function CaixaTodos({ ids }: { ids: string[] }) {
  const { marcados, definir } = useSelecao();
  const quantos = ids.filter((id) => marcados.has(id)).length;
  const todos = ids.length > 0 && quantos === ids.length;
  return (
    <input
      type="checkbox"
      aria-label="Selecionar todos os lançamentos da lista"
      checked={todos}
      ref={(el) => {
        if (el) el.indeterminate = quantos > 0 && !todos;
      }}
      onChange={() => definir(ids, !todos)}
      className={caixa}
    />
  );
}

const ESCOLHER = "__escolher";

/** Barra fixa no rodapé quando há lançamentos marcados. */
export function BarraLote({ grupos }: { grupos: Grupo[] }) {
  const { marcados, limpar } = useSelecao();
  const [categoria, setCategoria] = useState(ESCOLHER);
  const novaCategoria = useNovaCategoria();
  const [salvando, iniciar] = useTransition();
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  if (!marcados.size && !aviso) return null;

  function aplicar() {
    if (categoria === ESCOLHER) return;
    const ids = [...marcados];
    iniciar(async () => {
      try {
        const n = await definirCategoriaEmLote(ids, categoria || null);
        limpar();
        setCategoria(ESCOLHER);
        setAviso({
          ok: true,
          texto: `${categoria ? "Categoria aplicada a" : "Categoria removida de"} ${n} ${n === 1 ? "lançamento" : "lançamentos"}.`,
        });
        setTimeout(() => setAviso(null), 4000);
      } catch (e) {
        setAviso({ ok: false, texto: e instanceof Error ? e.message : "Não foi possível salvar." });
      }
    });
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-3 lg:bottom-4">
      <div
        role="region"
        aria-label="Ações em lote"
        className="pointer-events-auto flex max-w-full flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 shadow-lg"
      >
        {marcados.size > 0 ? (
          <>
            <span className="text-sm font-semibold tabular-nums">
              {marcados.size} {marcados.size === 1 ? "selecionado" : "selecionados"}
            </span>
            <select
              aria-label="Categoria para os selecionados"
              value={categoria}
              disabled={salvando}
              onChange={(e) => (e.target.value === NOVA_CATEGORIA ? novaCategoria(setCategoria) : setCategoria(e.target.value))}
              className="h-8 max-w-56 cursor-pointer rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring dark:bg-input/30"
            >
              <option value={ESCOLHER} disabled>
                Escolher categoria…
              </option>
              <OpcoesCategoria grupos={grupos} comNova />
            </select>
            <button
              type="button"
              onClick={aplicar}
              disabled={salvando || categoria === ESCOLHER}
              className="h-8 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground transition-opacity disabled:opacity-50"
            >
              {salvando ? "Aplicando…" : "Aplicar"}
            </button>
            <button
              type="button"
              onClick={() => {
                limpar();
                setAviso(null);
              }}
              disabled={salvando}
              className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <XIcon className="size-3.5" />
              Limpar seleção
            </button>
          </>
        ) : null}
        {aviso && (
          <span
            role="status"
            className={cn("text-xs", aviso.ok ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500", marcados.size > 0 && "w-full")}
          >
            {aviso.texto}
          </span>
        )}
      </div>
    </div>
  );
}
