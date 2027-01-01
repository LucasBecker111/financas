"use client";

// Visão do ano no celular: gráfico do saldo dos 12 meses, que também escolhe o mês, e o resumo dele.
// A tabela (children) é a mesma do computador; aqui só se escondem as colunas dos outros meses
// (células com data-m). No computador, nada disto aparece e a tabela fica inteira.
import { useState, type ReactNode } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import type { Situacao } from "@/lib/orcamento";
import { nomeDoMes } from "@/lib/datas";
import { cn } from "@/lib/utils";

type Mes = { mes: string; situacao: Situacao; receitas: number; despesas: number; saldo: number; acumulado: number };

const SITUACAO: Record<Situacao, string> = { realizado: "realizado", atual: "em andamento", previsto: "previsto" };
const ALTURA = 88; // px, área das barras

const reais = (centavos: number, sinal = false) =>
  `${sinal && centavos > 0 ? "+" : ""}${Math.round(centavos / 100).toLocaleString("pt-BR")}`;
const corDoSaldo = (x: number) => (x < 0 ? "text-rose-500" : "text-emerald-600 dark:text-emerald-400");

export function MesNoCelular({ meses, inicial, children }: { meses: Mes[]; inicial: number; children: ReactNode }) {
  const [sel, setSel] = useState(inicial);
  const m = meses[sel];
  // Mesma escala para cima e para baixo do zero.
  const maior = Math.max(0, ...meses.map((x) => x.saldo));
  const menor = Math.min(0, ...meses.map((x) => x.saldo));
  const faixa = maior - menor || 1;
  const zero = (maior / faixa) * ALTURA;

  return (
    <div data-ano-celular className="space-y-5">
      <style>{`@media (max-width: 1023.98px) { [data-ano-celular] [data-m]:not([data-m="${sel}"]) { display: none } }`}</style>

      <div className="rounded-xl border border-border bg-card px-3 py-4 shadow-sm lg:hidden">
        <p className="px-2 text-sm font-semibold">Saldo por mês</p>
        <div className="mt-3 grid grid-cols-12">
          {meses.map((x, i) => {
            const altura = Math.max(x.saldo ? 2 : 0, (Math.abs(x.saldo) / faixa) * ALTURA);
            return (
              <button
                key={x.mes}
                type="button"
                aria-pressed={i === sel}
                aria-label={`${nomeDoMes(x.mes)}, ${SITUACAO[x.situacao]}: saldo de ${reais(x.saldo)} reais`}
                onClick={() => setSel(i)}
                className={cn("min-w-0 rounded-md pt-1.5 pb-1", i === sel && "bg-primary/10")}
              >
                <span className="relative block" style={{ height: ALTURA }}>
                  <span className="absolute inset-x-0 h-px bg-border" style={{ top: zero }} />
                  <span
                    className={cn(
                      "absolute inset-x-[22%]",
                      x.saldo < 0 ? "rounded-b bg-rose-500" : "rounded-t bg-emerald-500",
                      x.situacao === "atual" && "opacity-45",
                    )}
                    style={{ top: x.saldo < 0 ? zero : zero - altura, height: altura }}
                  />
                </span>
                <span className={cn("mt-1.5 block text-center text-[10px] capitalize", i === sel ? "font-bold text-primary" : "text-muted-foreground")}>
                  {nomeDoMes(x.mes).slice(0, 3)}
                </span>
              </button>
            );
          })}
        </div>
        {meses.some((x) => x.situacao === "atual") && (
          <p className="mt-2 flex items-center gap-1.5 px-2 text-[11px] text-muted-foreground">
            <span className="size-2 rounded-sm bg-emerald-500 opacity-45" />
            em andamento: nas variáveis, só o já gasto
          </p>
        )}

        <div className="mt-3 border-t border-border px-2 pt-3">
          <div className="flex items-center justify-between">
            <Seta rotulo="Mês anterior" desligada={sel === 0} ao={() => setSel(sel - 1)}>
              <ChevronLeftIcon className="size-4" />
            </Seta>
            <p aria-live="polite" className="text-sm font-semibold first-letter:uppercase">
              {nomeDoMes(m.mes).split(" ")[0]}
              <span className="font-normal text-muted-foreground"> · {SITUACAO[m.situacao]}</span>
            </p>
            <Seta rotulo="Próximo mês" desligada={sel === meses.length - 1} ao={() => setSel(sel + 1)}>
              <ChevronRightIcon className="size-4" />
            </Seta>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2 text-sm tabular-nums">
            <Valor rotulo="Receitas">{reais(m.receitas)}</Valor>
            <Valor rotulo="Despesas">{reais(m.despesas)}</Valor>
            <Valor rotulo="Saldo" cor={corDoSaldo(m.saldo)}>{reais(m.saldo, true)}</Valor>
            <Valor rotulo="Acumulado" cor={corDoSaldo(m.acumulado)}>{reais(m.acumulado, true)}</Valor>
          </dl>
        </div>
      </div>

      {children}
    </div>
  );
}

function Seta({ rotulo, desligada, ao, children }: { rotulo: string; desligada: boolean; ao: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      disabled={desligada}
      onClick={ao}
      className="grid size-9 place-items-center rounded-md border border-border hover:bg-muted disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function Valor({ rotulo, cor, children }: { rotulo: string; cor?: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className={cn("font-bold", cor)}>{children}</dd>
    </div>
  );
}
