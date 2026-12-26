"use client";

// Editar o previsto na visão do ano: clique no valor, digite e salve, sem sair da tabela.
import { createContext, useContext, useEffect, useRef, useState, useTransition, type CSSProperties, type ReactNode } from "react";
import { botao, botaoSecundario, campo } from "@/components/campos";
import { formatarReais } from "@/lib/dinheiro";
import { nomeDoMes } from "@/lib/datas";
import { salvarPrevisto } from "./acoes";

type Celula = { categoriaId: string; nome: string; mes: string; previsto: number; realizado: number; receita: boolean };
type Alvo = Celula & { posicao: CSSProperties };

const Contexto = createContext<(c: Celula, botao: HTMLElement) => void>(() => {});
const LARGURA = 272;
const ALTURA = 230;

export function EditorDoPrevisto({ children }: { children: ReactNode }) {
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  const janela = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (alvo) janela.current?.showModal();
  }, [alvo]);

  function abrir(c: Celula, elemento: HTMLElement) {
    const r = elemento.getBoundingClientRect();
    const cabeEmbaixo = r.bottom + ALTURA < window.innerHeight;
    setAlvo({
      ...c,
      posicao: {
        left: Math.max(8, Math.min(r.right - LARGURA, window.innerWidth - LARGURA - 8)),
        top: Math.max(8, cabeEmbaixo ? r.bottom + 4 : r.top - ALTURA),
        right: "auto",
        bottom: "auto",
        width: LARGURA,
      },
    });
  }

  return (
    <Contexto.Provider value={abrir}>
      {children}
      <dialog
        ref={janela}
        aria-label="Editar previsto"
        onClose={() => setAlvo(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) janela.current?.close(); // clique fora
        }}
        style={alvo?.posicao}
        className="fixed m-0 rounded-xl border border-border bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/10"
      >
        {alvo && <Formulario alvo={alvo} fechar={() => janela.current?.close()} />}
      </dialog>
    </Contexto.Provider>
  );
}

const paraCampo = (centavos: number) =>
  centavos ? (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "";

function Formulario({ alvo, fechar }: { alvo: Alvo; fechar: () => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);
  useEffect(() => entrada.current?.select(), []);

  function salvar(f: FormData) {
    setErro(null);
    iniciar(async () => {
      try {
        const r = await salvarPrevisto({
          categoriaId: alvo.categoriaId,
          mes: alvo.mes,
          valor: String(f.get("valor") ?? ""),
          repetir: f.get("repetir") === "sim",
        });
        if (r.erro) setErro(r.erro);
        else fechar();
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
      className="space-y-3 p-4 text-sm"
    >
      <p className="truncate font-semibold">
        {alvo.nome} <span className="font-normal text-muted-foreground">· {nomeDoMes(alvo.mes)}</span>
      </p>
      <label className="block">
        <span className="text-xs text-muted-foreground">Previsto (R$)</span>
        <input
          ref={entrada}
          name="valor"
          defaultValue={paraCampo(alvo.previsto)}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          className={`${campo} text-end tabular-nums`}
        />
      </label>
      {alvo.realizado !== 0 && (
        <p className="text-xs text-muted-foreground">
          {alvo.receita ? "Já recebido" : "Já gasto"}: {formatarReais(alvo.realizado)}
          {alvo.realizado > alvo.previsto && ". Passou do previsto, então a tabela mostra esse valor."}
        </p>
      )}
      {!alvo.mes.endsWith("-12") && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" name="repetir" value="sim" className="accent-primary" />
          Repetir até dezembro
        </label>
      )}
      {erro && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {erro}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={fechar} className={`${botaoSecundario} h-8 px-3`}>
          Cancelar
        </button>
        <button disabled={salvando} className={`${botao} h-8 px-3`}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

/** Valor clicável da tabela. */
export function CelulaPrevisto({ celula, children }: { celula: Celula; children: ReactNode }) {
  const abrir = useContext(Contexto);
  return (
    <button
      type="button"
      onClick={(e) => abrir(celula, e.currentTarget)}
      aria-label={`Editar previsto de ${celula.nome} em ${nomeDoMes(celula.mes)}`}
      className="-mx-1 cursor-pointer rounded px-1 text-end underline-offset-2 hover:bg-primary/10 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      style={{ font: "inherit" }}
    >
      {children}
    </button>
  );
}
