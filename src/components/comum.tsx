import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarIcon } from "lucide-react";
import { formatarReais } from "@/lib/dinheiro";
import { mesDe, hoje, nomeDoMes, somarMeses } from "@/lib/datas";

// Estilos compartilhados, nas cores do tema (shadcn/ui: bg-primary, border, muted…).
export const campo =
  "mt-1 h-9 w-full rounded-md border border-input bg-transparent px-2.5 py-1.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";
export const botao =
  "inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs hover:bg-primary/90 disabled:pointer-events-none disabled:opacity-50";
export const botaoSecundario =
  "inline-flex h-9 items-center justify-center gap-2 rounded-md border bg-background px-4 text-sm font-medium shadow-xs hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 dark:border-input dark:bg-input/30";
export const botaoPerigo =
  "inline-flex h-8 items-center justify-center rounded-md border border-destructive/40 px-3 text-sm text-destructive hover:bg-destructive/10";
export const cartaoUi = "rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm";

export function Campo({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="text-muted-foreground">{rotulo}</span>
      {children}
    </label>
  );
}

export function Valor({ centavos, className = "" }: { centavos: number; className?: string }) {
  const cor = centavos < 0 ? "text-rose-500" : centavos > 0 ? "text-emerald-600 dark:text-emerald-400" : "";
  return <span className={`tabular-nums ${cor} ${className}`}>{formatarReais(centavos)}</span>;
}

// Os dois componentes abaixo são adaptados do Securo (AGPL-3.0): page-header.tsx e o WidgetCard
// de dashboard-widgets.tsx — ver THIRD_PARTY_NOTICES.md.

/** Cabeçalho de tela: uma linha pequena de contexto, o título e ações à direita. */
export function Cabecalho({ secao, titulo, acao }: { secao?: string; titulo: string; acao?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {secao && <p className="mb-0.5 text-xs font-medium text-muted-foreground">{secao}</p>}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{titulo}</h1>
      </div>
      {acao}
    </div>
  );
}

/** Cartão de painel: título numa faixa com linha embaixo, ação à direita e conteúdo. */
export function CartaoPainel({ titulo, acao, children, className = "" }: {
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col rounded-xl border border-border bg-card shadow-sm ${className}`}>
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <p className="truncate text-sm font-semibold text-foreground">{titulo}</p>
        {acao}
      </div>
      <div className="flex flex-1 flex-col p-5">{children}</div>
    </div>
  );
}

/** Link "Ver tudo →" no canto de um cartão. */
export function LinkCartao({ href, texto }: { href: string; texto: string }) {
  return (
    <Link href={href} className="shrink-0 text-xs font-medium text-primary hover:underline">
      {texto} <span aria-hidden="true">&rarr;</span>
    </Link>
  );
}

const botaoQuadrado =
  "flex size-8 items-center justify-center rounded-lg border border-border bg-card text-base text-muted-foreground transition-all hover:text-foreground";

export const tituloDoMes = (mes: string) => nomeDoMes(mes).replace(/^./, (c) => c.toUpperCase());

/** ‹ Mês › como no painel do Securo. `href(mes)` monta o link de cada mês; o do meio volta ao mês atual. */
export function SeletorDeMes({ mes, href }: { mes: string; href: (mes: string) => string }) {
  return (
    <div className="flex items-center gap-1">
      <Link href={href(somarMeses(mes, -1))} aria-label="Mês anterior" className={botaoQuadrado}>
        &#8249;
      </Link>
      <Link
        href={href(mesDe(hoje()))}
        title="Voltar para o mês atual"
        className="inline-flex min-w-[180px] items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-all hover:bg-muted/50"
      >
        <CalendarIcon className="size-3.5 text-muted-foreground" />
        {tituloDoMes(mes)}
      </Link>
      <Link href={href(somarMeses(mes, 1))} aria-label="Próximo mês" className={botaoQuadrado}>
        &#8250;
      </Link>
    </div>
  );
}

const CORES_ETIQUETA = {
  neutra: "border-border bg-muted text-muted-foreground",
  primaria: "border-primary/10 bg-primary/5 text-primary",
  ambar: "border-amber-200 bg-amber-100 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-400",
  verde: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400",
  violeta: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300",
};

/** Etiqueta pequena em caixa alta, como as do Securo na lista de transações. */
export function Etiqueta({ cor = "neutra", children }: { cor?: keyof typeof CORES_ETIQUETA; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 text-[9px] font-semibold tracking-wide uppercase ${CORES_ETIQUETA[cor]}`}
    >
      {children}
    </span>
  );
}

/** Mostra ?erro= e ?ok= vindos de uma Server Action. */
export function Mensagens({ erro, ok }: { erro?: string | string[]; ok?: string | string[] }) {
  return (
    <>
      {typeof erro === "string" && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">{erro}</p>
      )}
      {typeof ok === "string" && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          {ok}
        </p>
      )}
    </>
  );
}

const rotulos: Record<string, { texto: string; cor: string }> = {
  aberta: { texto: "Aberta", cor: "bg-primary/10 text-primary" },
  fechada: { texto: "Fechada", cor: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400" },
  parcial: { texto: "Paga em parte", cor: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-400" },
  paga: { texto: "Paga", cor: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400" },
  atrasada: { texto: "Atrasada", cor: "bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400" },
};

export function Selo({ situacao }: { situacao: string }) {
  const r = rotulos[situacao] ?? { texto: situacao, cor: "" };
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.cor}`}>{r.texto}</span>;
}
