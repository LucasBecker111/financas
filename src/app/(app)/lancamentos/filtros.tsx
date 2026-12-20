"use client";

// Busca por descrição (grafia semelhante) e filtro Todas / Receitas / Despesas.
// Ficam no endereço da página (?busca=…&todos=1&tipo=…), junto do mês e da categoria.
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchIcon, XIcon } from "lucide-react";
import type { FiltroTipo } from "@/lib/lancamentos";

const campo =
  "h-8 rounded-md border border-input bg-transparent text-xs outline-none focus-visible:border-ring dark:bg-input/30";

/** Troca alguns parâmetros do endereço e mantém os outros. */
function useTrocarFiltros() {
  const router = useRouter();
  const caminho = usePathname();
  const params = useSearchParams();
  return (mudar: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(mudar)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    p.delete("ok");
    p.delete("erro");
    router.replace(`${caminho}?${p}`, { scroll: false });
  };
}

/**
 * O que está sendo digitado, fora do componente: trocar a busca no endereço recria a
 * página (o Next separa a página por parâmetros), e o campo voltaria sem foco e sem as
 * letras digitadas durante a atualização. Guardado aqui, ele volta igual.
 */
let rascunho: { texto: string; foco: boolean; cursor: number; quando: number } | null = null;

/** Só vale o rascunho de agora há pouco (a atualização da lista); voltar à página depois começa do endereço. */
function rascunhoRecente() {
  return rascunho && Date.now() - rascunho.quando < 5000 ? rascunho : null;
}

export function BuscaLancamentos({ busca, todos }: { busca: string; todos: boolean }) {
  const trocar = useTrocarFiltros();
  const [texto, setTexto] = useState(() => rascunhoRecente()?.texto ?? busca);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const campoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const r = rascunhoRecente();
    if (r?.foco && campoRef.current) {
      campoRef.current.focus();
      campoRef.current.setSelectionRange(r.cursor, r.cursor);
    }
    // Letras digitadas enquanto a lista atualizava: busca de novo com o texto completo.
    if (r && r.texto.trim() !== busca.trim()) aplicar(r.texto);
    return () => {
      if (espera.current) clearTimeout(espera.current);
    };
    // Só ao montar: o texto e o foco vêm do rascunho.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function guardar(valor: string, foco = true) {
    rascunho = { texto: valor, foco, cursor: campoRef.current?.selectionStart ?? valor.length, quando: Date.now() };
  }

  function aplicar(valor: string, imediato = false) {
    if (espera.current) clearTimeout(espera.current);
    const ir = () => trocar({ busca: valor.trim() ? valor : null, todos: valor.trim() && todos ? "1" : null });
    if (imediato) ir();
    else espera.current = setTimeout(ir, 350);
  }

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
      <label className="relative min-w-48 flex-1">
        <span className="sr-only">Buscar lançamento</span>
        <SearchIcon className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={campoRef}
          type="search"
          value={texto}
          onBlur={() => {
            if (rascunho) rascunho.foco = false;
          }}
          placeholder="Buscar lançamento…"
          onChange={(e) => {
            setTexto(e.target.value);
            guardar(e.target.value);
            aplicar(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") aplicar(texto, true);
            if (e.key === "Escape" && texto) {
              setTexto("");
              guardar("");
              aplicar("", true);
            }
          }}
          className={`${campo} w-full ps-8 pe-8 [&::-webkit-search-cancel-button]:hidden`}
        />
        {texto && (
          <button
            type="button"
            aria-label="Limpar busca"
            onClick={() => {
              setTexto("");
              guardar("", false);
              aplicar("", true);
            }}
            className="absolute end-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-3.5" />
          </button>
        )}
      </label>
      <label
        className={`flex shrink-0 items-center gap-1.5 text-xs ${texto.trim() ? "cursor-pointer text-muted-foreground" : "text-muted-foreground/50"}`}
        title={texto.trim() ? undefined : "Digite algo para buscar em todos os meses"}
      >
        <input
          type="checkbox"
          checked={todos}
          disabled={!texto.trim()}
          onChange={(e) => trocar({ busca: texto, todos: e.target.checked ? "1" : null })}
          className="size-3.5 cursor-pointer accent-primary disabled:cursor-not-allowed"
        />
        em todos os meses
      </label>
    </div>
  );
}

export function FiltroDeTipo({ atual }: { atual: FiltroTipo }) {
  const trocar = useTrocarFiltros();
  return (
    <select
      aria-label="Filtrar por tipo"
      defaultValue={atual}
      onChange={(e) => trocar({ tipo: e.target.value === "todas" ? null : e.target.value })}
      className={`${campo} cursor-pointer px-2`}
    >
      <option value="todas">Todas</option>
      <option value="receitas">Receitas</option>
      <option value="despesas">Despesas</option>
      <option value="parcelas">Parcelas</option>
    </select>
  );
}
