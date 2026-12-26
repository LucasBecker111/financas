"use client";

// Janela "Nova classificação": cria categoria ou subcategoria sem sair da tela. Quem abre pode
// receber o id criado (ex.: para já aplicar ao lançamento).
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { PlusIcon } from "lucide-react";
import type { Grupo, TipoCategoria } from "@/lib/categorias";
import { botao, botaoSecundario, Campo, campo } from "@/components/campos";
import { cn } from "@/lib/utils";
import { criarClassificacao } from "@/app/(app)/categorias/acoes";

type AoCriar = (id: string) => void;
const Contexto = createContext<(aoCriar?: AoCriar) => void>(() => {});

/** Abre a janela; `aoCriar` recebe o id da categoria nova. */
export const useNovaCategoria = () => useContext(Contexto);

export function NovaCategoria({ grupos, children }: { grupos: Grupo[]; children: ReactNode }) {
  const [aberta, setAberta] = useState<{ aoCriar?: AoCriar } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const janela = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (aberta) janela.current?.showModal();
  }, [aberta]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 4000);
    return () => clearTimeout(t);
  }, [aviso]);

  return (
    <Contexto.Provider value={(aoCriar) => setAberta({ aoCriar })}>
      {children}
      <dialog
        ref={janela}
        aria-label="Nova classificação"
        onClose={() => setAberta(null)}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/40"
      >
        {aberta && (
          <Formulario
            grupos={grupos}
            fechar={() => janela.current?.close()}
            aoCriar={(id, nome) => {
              aberta.aoCriar?.(id);
              setAviso(`"${nome}" criada.`);
              janela.current?.close();
            }}
          />
        )}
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

function Formulario({
  grupos,
  fechar,
  aoCriar,
}: {
  grupos: Grupo[];
  fechar: () => void;
  aoCriar: (id: string, nome: string) => void;
}) {
  const [ehSub, setEhSub] = useState(grupos.length > 0);
  const [grupoId, setGrupoId] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const nomeRef = useRef<HTMLInputElement>(null);
  const grupo = grupos.find((g) => g.id === grupoId);

  // A janela foca o primeiro botão; aqui o que se quer é digitar o nome.
  useEffect(() => nomeRef.current?.focus(), []);

  function criar(f: FormData) {
    const nome = String(f.get("nome") ?? "").trim();
    const tipo: TipoCategoria = f.get("tipo") === "receita" ? "receita" : "despesa";
    setErro(null);
    iniciar(async () => {
      try {
        const r = await criarClassificacao({ nome, tipo, grupoId: ehSub ? grupoId : null });
        if ("erro" in r) setErro(r.erro);
        else aoCriar(r.id, nome);
      } catch {
        setErro("Não foi possível criar. Verifique a conexão e tente de novo.");
      }
    });
  }

  const opcao = (sub: boolean, texto: string) => (
    <button
      type="button"
      aria-pressed={ehSub === sub}
      disabled={sub && !grupos.length}
      onClick={() => {
        setEhSub(sub);
        setErro(null);
      }}
      className={cn(
        "h-8 flex-1 rounded-md text-sm font-medium transition-colors disabled:opacity-50",
        ehSub === sub ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {texto}
    </button>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        criar(new FormData(e.currentTarget));
      }}
      className="space-y-4"
    >
      <p className="font-semibold">Nova classificação</p>
      <div className="flex rounded-lg border border-border bg-muted p-0.5">
        {opcao(false, "Categoria")}
        {opcao(true, "Subcategoria")}
      </div>
      <Campo rotulo="Nome">
        <input ref={nomeRef} name="nome" required maxLength={60} autoComplete="off" className={campo} placeholder={ehSub ? "Passagens" : "Educação"} />
      </Campo>
      {ehSub ? (
        <Campo rotulo="Dentro de qual categoria">
          <select required value={grupoId} onChange={(e) => setGrupoId(e.target.value)} className={campo}>
            <option value="" disabled>
              Escolher…
            </option>
            {(["despesa", "receita"] as const).map((t) => (
              <optgroup key={t} label={t === "despesa" ? "Despesas" : "Receitas"}>
                {grupos
                  .filter((g) => g.tipo === t)
                  .map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nome}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Campo>
      ) : (
        <Campo rotulo="Tipo">
          <select name="tipo" defaultValue="despesa" className={campo}>
            <option value="despesa">Despesa</option>
            <option value="receita">Receita</option>
          </select>
        </Campo>
      )}
      {ehSub && grupo && !grupo.subcategorias.length && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {grupo.nome} ainda não tem subcategorias. Com a primeira, o orçamento definido para {grupo.nome} deixa de contar:
          passa a valer o das subcategorias. Os lançamentos que já estão nela continuam lá.
        </p>
      )}
      {erro && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {erro}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={fechar} className={botaoSecundario}>
          Cancelar
        </button>
        <button disabled={salvando} className={botao}>
          {salvando ? "Criando…" : "Criar"}
        </button>
      </div>
    </form>
  );
}

/** Botão + ao lado do filtro de categorias. */
export function BotaoNovaCategoria() {
  const abrir = useNovaCategoria();
  return (
    <button
      type="button"
      onClick={() => abrir()}
      aria-label="Nova categoria ou subcategoria"
      title="Nova categoria ou subcategoria"
      className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md border border-input text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <PlusIcon className="size-4" />
    </button>
  );
}
