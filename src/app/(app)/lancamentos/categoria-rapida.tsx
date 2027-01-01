"use client";

// Seletor de categoria direto na lista (grava ao escolher) e filtro por categoria.
import { useTransition } from "react";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Grupo } from "@/lib/categorias";
import { NOVA_CATEGORIA, OpcoesCategoria } from "@/components/categorias";
import { useNovaCategoria } from "@/components/nova-categoria";
import { cn } from "@/lib/utils";
import { confirmarSugestoes, definirCategoria } from "./acoes";

export function CategoriaRapida({
  id,
  categoriaId,
  grupos,
  cor,
  sugestao,
}: {
  id: string;
  categoriaId: string | null;
  grupos: Grupo[];
  cor: string | null;
  /** Categoria sugerida para a linha sem categoria; só grava ao tocar. */
  sugestao?: { id: string; nome: string } | null;
}) {
  const [salvando, iniciar] = useTransition();
  const novaCategoria = useNovaCategoria();
  const seletor = (
    <select
      aria-label={sugestao ? "Outra categoria" : "Categoria"}
      defaultValue={categoriaId ?? ""}
      disabled={salvando}
      onChange={(e) => {
        if (e.target.value === NOVA_CATEGORIA) {
          e.target.value = categoriaId ?? "";
          novaCategoria((nova) => iniciar(() => definirCategoria(id, nova)));
          return;
        }
        const valor = e.target.value || null;
        iniciar(() => definirCategoria(id, valor));
      }}
      className={
        sugestao
          ? "absolute inset-0 size-full cursor-pointer opacity-0"
          : cn(
              "h-7 w-full min-w-0 cursor-pointer truncate rounded-md border border-transparent bg-transparent px-1 text-xs outline-none hover:border-input focus-visible:border-ring",
              categoriaId ? "text-foreground" : "text-muted-foreground",
              salvando && "opacity-50",
            )
      }
    >
      <OpcoesCategoria grupos={grupos} comNova />
    </select>
  );

  if (sugestao) {
    return (
      <span className={cn("relative z-10 flex min-w-0 items-center gap-1.5", salvando && "opacity-50")}>
        <button
          type="button"
          disabled={salvando}
          title={`Confirmar a categoria sugerida: ${sugestao.nome}`}
          aria-label={`Confirmar categoria ${sugestao.nome}`}
          onClick={() => iniciar(() => confirmarSugestoes([{ id, categoriaId: sugestao.id }]))}
          className="inline-flex h-8 min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-dashed border-primary/50 bg-primary/5 px-2 text-xs font-medium text-primary hover:bg-primary/10 md:h-7"
        >
          <span className="truncate">{sugestao.nome}?</span>
          <CheckIcon className="size-3.5 shrink-0" aria-hidden />
        </button>
        {/* A lista fica invisível por cima do botão: no celular só cabe a seta. */}
        <span className="relative inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-0.5 rounded-md border border-border px-1.5 text-xs text-muted-foreground focus-within:border-ring hover:bg-muted md:h-7">
          <span className="hidden md:inline">outra…</span>
          <ChevronDownIcon className="size-3.5" aria-hidden />
          {seletor}
        </span>
      </span>
    );
  }
  return (
    <span className="relative z-10 flex min-w-0 items-center gap-1.5">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: cor ?? "transparent", boxShadow: cor ? undefined : "inset 0 0 0 1px var(--border)" }}
      />
      {seletor}
    </span>
  );
}

export function FiltroCategoria({
  atual,
  grupos,
  semCategoria,
}: {
  atual: string;
  grupos: Grupo[];
  semCategoria: number;
}) {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  return (
    <select
      aria-label="Filtrar por categoria"
      defaultValue={atual}
      onChange={(e) => {
        // Troca só a categoria; mês, busca e tipo continuam.
        const p = new URLSearchParams(params);
        if (e.target.value) p.set("categoria", e.target.value);
        else p.delete("categoria");
        router.push(`${caminho}?${p}`);
      }}
      className="h-8 max-w-56 cursor-pointer rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring dark:bg-input/30"
    >
      <option value="">Todas as categorias</option>
      <option value="sem">Sem categoria ({semCategoria})</option>
      <option disabled>──────────</option>
      {grupos.map((g) =>
        g.subcategorias.length ? (
          <optgroup key={g.id} label={g.nome}>
            <option value={g.id}>{g.nome} (todo o grupo)</option>
            {g.subcategorias.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </optgroup>
        ) : (
          <option key={g.id} value={g.id}>
            {g.nome}
          </option>
        ),
      )}
    </select>
  );
}
