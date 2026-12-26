"use client";

// Seletor de categoria direto na lista (grava ao escolher) e filtro por categoria.
import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Grupo } from "@/lib/categorias";
import { NOVA_CATEGORIA, OpcoesCategoria } from "@/components/categorias";
import { useNovaCategoria } from "@/components/nova-categoria";
import { cn } from "@/lib/utils";
import { definirCategoria } from "./acoes";

export function CategoriaRapida({
  id,
  categoriaId,
  grupos,
  cor,
}: {
  id: string;
  categoriaId: string | null;
  grupos: Grupo[];
  cor: string | null;
}) {
  const [salvando, iniciar] = useTransition();
  const novaCategoria = useNovaCategoria();
  return (
    <span className="relative z-10 flex min-w-0 items-center gap-1.5">
      <span
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: cor ?? "transparent", boxShadow: cor ? undefined : "inset 0 0 0 1px var(--border)" }}
      />
      <select
        aria-label="Categoria"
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
        className={cn(
          "h-7 w-full min-w-0 cursor-pointer truncate rounded-md border border-transparent bg-transparent px-1 text-xs outline-none hover:border-input focus-visible:border-ring",
          categoriaId ? "text-foreground" : "text-muted-foreground",
          salvando && "opacity-50",
        )}
      >
        <OpcoesCategoria grupos={grupos} comNova />
      </select>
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
