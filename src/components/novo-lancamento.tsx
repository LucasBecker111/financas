"use client";

// Janela "Novo lançamento": abre em qualquer tela (o + da barra do celular e do menu, e o botão em
// Lançamentos), salva e continua na mesma tela. Com erro, fica aberta com o que foi digitado.
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { criarLancamento } from "@/app/(app)/lancamentos/acoes";
import { botao, botaoSecundario, Campo, campo } from "@/components/campos";
import { dataSugerida } from "@/lib/mes";
import { hoje } from "@/lib/datas";

const Contexto = createContext<() => void>(() => {});

/** `escolhas`: conta/cartão e categoria, lidos no servidor. */
export function NovoLancamento({ escolhas, children }: { escolhas: ReactNode; children: ReactNode }) {
  const [aberta, setAberta] = useState<{ vez: number; data: string } | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; mes: string } | null>(null);
  const janela = useRef<HTMLDialogElement>(null);
  const vez = useRef(0);

  useEffect(() => {
    if (aberta && !janela.current?.open) janela.current?.showModal();
  }, [aberta]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  function abrir() {
    // Em Lançamentos, a data segue o mês aberto na tela.
    const { pathname, search } = window.location;
    const mes = pathname === "/lancamentos" ? new URLSearchParams(search).get("mes") : null;
    setAviso(null);
    setAberta({ vez: ++vez.current, data: dataSugerida(mes, hoje()) });
  }
  const fechar = () => janela.current?.close();

  return (
    <Contexto value={abrir}>
      {children}
      <dialog
        ref={janela}
        aria-label="Novo lançamento"
        // O "close" chega depois: se a janela já foi reaberta, não a esvazia.
        onClose={() => !janela.current?.open && setAberta(null)}
        className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-black/40"
      >
        {aberta && (
          <Formulario
            key={aberta.vez}
            data={aberta.data}
            escolhas={escolhas}
            fechar={fechar}
            concluir={(texto, mes) => {
              setAviso({ texto, mes });
              fechar();
            }}
          />
        )}
      </dialog>
      {aviso && (
        <p
          role="status"
          className="fixed inset-x-4 bottom-24 z-50 mx-auto flex w-fit items-center gap-3 rounded-lg border border-border bg-card px-4 py-2 text-sm shadow-lg lg:bottom-4"
        >
          {aviso.texto}
          <Link href={`/lancamentos?mes=${aviso.mes}`} onClick={() => setAviso(null)} className="font-medium text-primary hover:underline">
            Ver
          </Link>
        </p>
      )}
    </Contexto>
  );
}

function Formulario({
  data,
  escolhas,
  fechar,
  concluir,
}: {
  data: string;
  escolhas: ReactNode;
  fechar: () => void;
  concluir: (texto: string, mes: string) => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function salvar(f: FormData) {
    setErro(null);
    iniciar(async () => {
      try {
        const r = await criarLancamento(f);
        if ("erro" in r) setErro(r.erro);
        else concluir(r.ok, r.mes);
      } catch {
        setErro("Não consegui confirmar se salvou. Confira em Lançamentos antes de tentar de novo.");
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!salvando) salvar(new FormData(e.currentTarget));
      }}
      className="grid grid-cols-2 gap-3 *:min-w-0"
    >
      <p className="col-span-2 font-semibold">Novo lançamento</p>
      <div className="col-span-2">
        <Campo rotulo="Descrição">
          <input name="descricao" required autoComplete="off" className={campo} />
        </Campo>
      </div>
      <Campo rotulo="Valor (R$)">
        <input name="valor" required className={campo} inputMode="decimal" autoComplete="off" placeholder="0,00" />
      </Campo>
      <Campo rotulo="Tipo">
        <select name="natureza" className={campo} defaultValue="despesa">
          <option value="despesa">Despesa</option>
          <option value="receita">Receita</option>
          <option value="estorno">Estorno (cartão)</option>
        </select>
      </Campo>
      <Campo rotulo="Data da compra">
        <input name="data" type="date" required defaultValue={data} className={campo} />
      </Campo>
      <Campo rotulo="Parcelas">
        <input name="parcelas" type="number" min={1} max={48} defaultValue={1} className={campo} />
      </Campo>
      <div className="col-span-2 space-y-3">{escolhas}</div>
      {erro && (
        <p role="alert" className="col-span-2 text-sm text-rose-600 dark:text-rose-400">
          {erro}
        </p>
      )}
      <div className="col-span-2 mt-1 flex justify-end gap-2">
        <button type="button" onClick={fechar} className={botaoSecundario}>
          Cancelar
        </button>
        <button disabled={salvando} className={botao}>
          {salvando ? "Lançando…" : "Lançar"}
        </button>
      </div>
    </form>
  );
}

/** Qualquer botão que abre a janela. No menu do celular, também fecha a gaveta (`data-fecha-menu`). */
export function BotaoNovoLancamento({ className, children }: { className?: string; children: ReactNode }) {
  const abrir = useContext(Contexto);
  return (
    <button type="button" data-fecha-menu title="Novo lançamento" aria-label="Novo lançamento" onClick={abrir} className={className}>
      {children}
    </button>
  );
}
