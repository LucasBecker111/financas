"use client";

// Janela da categoria: renomear, trocar a cor (grupo) e excluir, mostrando antes o que será afetado.
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { PencilIcon } from "lucide-react";
import type { Categoria, Grupo } from "@/lib/categorias";
import { botao, botaoPerigo, botaoSecundario, Campo, campo } from "@/components/campos";
import { cn } from "@/lib/utils";
import { excluirCategoria, impactoDaExclusao, salvarCategoria } from "@/app/(app)/categorias/acoes";

type Modo = "editar" | "excluir";
const Contexto = createContext<(id: string, modo: Modo) => void>(() => {});

export function JanelaCategoria({ grupos, children }: { grupos: Grupo[]; children: ReactNode }) {
  const [alvo, setAlvo] = useState<{ categoria: Categoria | Grupo; modo: Modo } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const janela = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (alvo && !janela.current?.open) janela.current?.showModal();
  }, [alvo]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  function abrir(id: string, modo: Modo) {
    const categoria = grupos.find((g) => g.id === id) ?? grupos.flatMap((g) => g.subcategorias).find((s) => s.id === id);
    if (categoria) setAlvo({ categoria, modo });
  }
  const fechar = () => janela.current?.close();
  const concluir = (texto: string) => {
    setAviso(texto);
    fechar();
  };

  return (
    <Contexto.Provider value={abrir}>
      {children}
      <dialog
        ref={janela}
        aria-label="Editar categoria"
        onClose={() => setAlvo(null)}
        className="m-auto w-[min(27rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/40"
      >
        {alvo?.modo === "editar" && (
          <Editar
            categoria={alvo.categoria}
            fechar={fechar}
            concluir={concluir}
            excluir={() => setAlvo({ ...alvo, modo: "excluir" })}
          />
        )}
        {alvo?.modo === "excluir" && <Excluir categoria={alvo.categoria} grupos={grupos} fechar={fechar} concluir={concluir} />}
      </dialog>
      {aviso && (
        <p
          role="status"
          className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-lg lg:bottom-4"
        >
          {aviso}
        </p>
      )}
    </Contexto.Provider>
  );
}

const Erro = ({ texto }: { texto: string | null }) =>
  texto && (
    <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
      {texto}
    </p>
  );

function Editar({
  categoria,
  fechar,
  concluir,
  excluir,
}: {
  categoria: Categoria;
  fechar: () => void;
  concluir: (texto: string) => void;
  excluir: () => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const nomeRef = useRef<HTMLInputElement>(null);
  useEffect(() => nomeRef.current?.select(), []);

  function salvar(f: FormData) {
    const nome = String(f.get("nome") ?? "").trim();
    setErro(null);
    iniciar(async () => {
      try {
        const r = await salvarCategoria({ id: categoria.id, nome, cor: categoria.grupo_id ? null : String(f.get("cor") ?? "") });
        if (r.erro) setErro(r.erro);
        else concluir(`"${nome}" salva.`);
      } catch {
        setErro("Não foi possível salvar. Verifique a conexão e tente de novo.");
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        salvar(new FormData(e.currentTarget));
      }}
      className="space-y-4"
    >
      <p className="font-semibold">Editar {categoria.grupo_id ? "subcategoria" : "categoria"}</p>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Campo rotulo="Nome">
            <input ref={nomeRef} name="nome" required maxLength={60} autoComplete="off" defaultValue={categoria.nome} className={campo} />
          </Campo>
        </div>
        {!categoria.grupo_id && (
          <input
            name="cor"
            type="color"
            defaultValue={categoria.cor ?? "#64748b"}
            aria-label="Cor da categoria"
            className="h-9 w-11 cursor-pointer rounded-md border border-input bg-transparent p-1"
          />
        )}
      </div>
      <Erro texto={erro} />
      <div className="flex items-center gap-2">
        <button type="button" onClick={excluir} disabled={salvando} className={`${botaoPerigo} me-auto h-9`}>
          Excluir…
        </button>
        <button type="button" onClick={fechar} className={botaoSecundario}>
          Cancelar
        </button>
        <button disabled={salvando} className={botao}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

function Excluir({
  categoria,
  grupos,
  fechar,
  concluir,
}: {
  categoria: Categoria | Grupo;
  grupos: Grupo[];
  fechar: () => void;
  concluir: (texto: string) => void;
}) {
  const [impacto, setImpacto] = useState<{ lancamentos: number; meses: number } | null>(null);
  const [mover, setMover] = useState(false);
  const [destino, setDestino] = useState("");
  const [comOrcamento, setComOrcamento] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, iniciar] = useTransition();
  const subs = "subcategorias" in categoria ? categoria.subcategorias : [];

  useEffect(() => {
    let vale = true;
    impactoDaExclusao(categoria.id)
      .then((r) => {
        if (!vale) return;
        if ("erro" in r) setErro(r.erro);
        else setImpacto(r);
      })
      .catch(() => vale && setErro("Não foi possível conferir o que será afetado. Feche e tente de novo."));
    return () => {
      vale = false;
    };
  }, [categoria.id]);

  // Destinos: onde se lança (subcategorias e grupos sem subcategorias), do mesmo tipo, fora o que será excluído.
  const destinos = grupos
    .filter((g) => g.tipo === categoria.tipo && g.id !== categoria.id)
    .map((g) => ({ ...g, subcategorias: g.subcategorias.filter((s) => s.id !== categoria.id), folha: !g.subcategorias.length }))
    .filter((g) => g.folha || g.subcategorias.length);
  const temAlgo = !!impacto && (impacto.lancamentos > 0 || impacto.meses > 0);

  function excluir() {
    setErro(null);
    iniciar(async () => {
      try {
        const r = await excluirCategoria({ id: categoria.id, destino: mover && temAlgo ? destino : null, comOrcamento });
        if (r.erro) setErro(r.erro);
        else concluir(`"${categoria.nome}" excluída.`);
      } catch {
        setErro("Não foi possível excluir. Verifique a conexão e tente de novo.");
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        excluir();
      }}
      className="space-y-4 text-sm"
    >
      <p className="text-base font-semibold">Excluir “{categoria.nome}”?</p>
      {subs.length > 0 && (
        <p>
          {subs.length === 1 ? "A subcategoria dela também será excluída: " : `As ${subs.length} subcategorias dela também serão excluídas: `}
          {subs.map((s) => s.nome).join(", ")}.
        </p>
      )}
      {!impacto && !erro && <p className="text-muted-foreground">Conferindo o que será afetado…</p>}
      {impacto && !temAlgo && <p className="text-muted-foreground">Não há lançamentos nem orçamento nela.</p>}
      {temAlgo && (
        <>
          <p>
            Ela tem{" "}
            <strong>
              {[
                impacto.lancamentos > 0 && plural(impacto.lancamentos, "lançamento", "lançamentos"),
                impacto.meses > 0 && `orçamento em ${plural(impacto.meses, "mês", "meses")}`,
              ]
                .filter(Boolean)
                .join(" e ")}
            </strong>
            {impacto.lancamentos > 0 && " (contando todos os meses e cada parcela)"}.
          </p>
          <fieldset className="space-y-2">
            <label className="flex items-start gap-2">
              <input type="radio" name="o_que" checked={!mover} onChange={() => setMover(false)} className="mt-0.5 accent-primary" />
              <span>
                {impacto.lancamentos > 0 ? "Deixar os lançamentos sem categoria" : "Só excluir"}
                {impacto.meses > 0 && " e apagar o orçamento"}
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input type="radio" name="o_que" checked={mover} onChange={() => setMover(true)} className="mt-0.5 accent-primary" />
              <span>Passar para outra categoria</span>
            </label>
          </fieldset>
          {mover && (
            <div className="space-y-2 ps-6">
              <select
                required
                aria-label="Passar para"
                value={destino}
                onChange={(e) => setDestino(e.target.value)}
                className={cn(campo, "mt-0")}
              >
                <option value="" disabled>
                  Escolher…
                </option>
                {destinos.map((g) =>
                  g.folha ? (
                    <option key={g.id} value={g.id}>
                      {g.nome}
                    </option>
                  ) : (
                    <optgroup key={g.id} label={g.nome}>
                      {g.subcategorias.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                    </optgroup>
                  ),
                )}
              </select>
              {impacto.meses > 0 && (
                <label className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={comOrcamento} onChange={(e) => setComOrcamento(e.target.checked)} className="accent-primary" />
                  Somar também o orçamento ao dela, mês a mês
                </label>
              )}
            </div>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">Não dá para desfazer.</p>
      <Erro texto={erro} />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={fechar} className={botaoSecundario}>
          Cancelar
        </button>
        <button disabled={!impacto || excluindo} className={`${botaoPerigo} h-9 disabled:pointer-events-none disabled:opacity-50`}>
          {excluindo ? "Excluindo…" : "Excluir"}
        </button>
      </div>
    </form>
  );
}

/** Nome (ou só o lápis, se não houver filhos) que abre a edição. Não abre/fecha a linha do grupo. */
export function EditarCategoria({ id, nome, children }: { id: string; nome: string; children?: ReactNode }) {
  const abrir = useContext(Contexto);
  return (
    <button
      type="button"
      aria-label={`Editar categoria ${nome}`}
      title="Renomear ou excluir"
      onClick={(e) => {
        e.stopPropagation();
        abrir(id, "editar");
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded text-start underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      style={{ font: "inherit" }}
    >
      {children && <span className="truncate">{children}</span>}
      <PencilIcon className="size-3 shrink-0 text-muted-foreground opacity-40 group-hover:opacity-100" aria-hidden />
    </button>
  );
}

export function BotaoExcluirCategoria({ id, children }: { id: string; children: ReactNode }) {
  const abrir = useContext(Contexto);
  return (
    <button type="button" onClick={() => abrir(id, "excluir")} className={botaoPerigo}>
      {children}
    </button>
  );
}
