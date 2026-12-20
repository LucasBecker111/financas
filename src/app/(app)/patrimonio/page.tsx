// Patrimônio: o que tenho (contas, investimentos, bens) − o que devo (cartões, dívidas).
// Regras em src/lib/patrimonio.ts; a foto mensal é gravada a cada sincronização.
import { Suspense } from "react";
import Link from "next/link";
import { ChevronDownIcon, CreditCardIcon, HandCoinsIcon, HomeIcon, LineChartIcon, WalletIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { dataBr, hoje } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { carregarPatrimonio } from "@/lib/patrimonio-dados";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, CartaoPainel, Mensagens, botao, botaoPerigo, campo } from "@/components/comum";
import { cn } from "@/lib/utils";
import { atualizarBem, criarBem, excluirBem } from "./acoes";
import { GraficoPatrimonio } from "./grafico-patrimonio";

export default function Pagina(props: PageProps<"/patrimonio">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
      <Conteudo searchParams={props.searchParams} />
    </Suspense>
  );
}

const reaisSemCentavos = (c: number) => formatarReais(c).replace(/,\d{2}$/, "");
const real = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });

async function Conteudo({ searchParams }: Pick<PageProps<"/patrimonio">, "searchParams">) {
  const sp = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();

  const [{ patrimonio: p, contas, bens, falta }, histR] = await Promise.all([
    carregarPatrimonio(supabase, dataHoje),
    supabase.from("patrimonio_historico").select("mes, liquido_centavos").order("mes"),
  ]);
  const pontos = (histR.data ?? []).map((h) => ({ mes: String(h.mes).slice(0, 7), liquido: Number(h.liquido_centavos) }));
  const anterior = pontos.filter((x) => x.mes < dataHoje.slice(0, 7)).at(-1);
  const variacao = anterior ? p.liquido - anterior.liquido : null;
  const bensAtivos = bens.filter((b) => b.tipo === "bem");
  const dividas = bens.filter((b) => b.tipo === "divida");
  const contasPositivas = contas.filter((c) => c.saldo > 0).sort((a, b) => b.saldo - a.saldo);
  const negativo = p.liquido < 0;

  return (
    <>
      <Cabecalho secao="Visão geral" titulo="Patrimônio" />
      <div className="space-y-5">
        <Mensagens erro={sp.erro} ok={sp.ok} />
        {falta && (
          <Mensagens
            erro={`Falta atualizar o banco: rode a migração 20261220000000_patrimonio.sql no SQL Editor do Supabase (${falta}).`}
          />
        )}

        {/* Destaque */}
        <section
          className={cn(
            "relative overflow-hidden rounded-2xl p-6 text-white shadow-lg sm:p-8",
            negativo
              ? "bg-gradient-to-br from-rose-600 via-rose-500 to-orange-500 shadow-rose-500/20"
              : "bg-gradient-to-br from-indigo-600 via-indigo-500 to-violet-500 shadow-indigo-500/20",
          )}
        >
          <div className="pointer-events-none absolute -end-16 -top-16 size-56 rounded-full bg-white/10 blur-2xl" />
          <p className="text-sm font-medium text-white/80">Patrimônio líquido</p>
          <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">{formatarReais(p.liquido)}</p>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-white/85 tabular-nums">
            <span>Tenho {reaisSemCentavos(p.ativos)}</span>
            <span>Devo {reaisSemCentavos(p.dividas.total)}</span>
            {variacao != null && (
              <span>
                {variacao >= 0 ? "▲" : "▼"} {reaisSemCentavos(Math.abs(variacao))} desde {anterior!.mes.slice(5, 7)}/
                {anterior!.mes.slice(0, 4)}
              </span>
            )}
          </p>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* O que tenho */}
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <Cabeca titulo="O que tenho" valor={p.ativos} />
            <Grupo icone={<WalletIcon className="size-4" />} titulo="Contas" valor={p.contas} nota={`${contasPositivas.length} com saldo`}>
              {contasPositivas.map((c) => (
                <Item key={c.id} nome={c.nome} valor={c.saldo} />
              ))}
            </Grupo>
            {p.porClasse.map((c) => (
              <Grupo
                key={c.classe}
                icone={<LineChartIcon className="size-4" />}
                titulo={c.classe}
                valor={c.valor}
                nota={`${c.itens.length} ${c.itens.length === 1 ? "aplicação" : "aplicações"} · ${((c.valor / Math.max(1, p.investimentos)) * 100).toFixed(0)}% dos investimentos`}
              >
                {c.itens.map((i) => (
                  <Item key={i.id} nome={i.nome} detalhe={i.instituicao ?? undefined} valor={Number(i.saldo_centavos)} />
                ))}
              </Grupo>
            ))}
            {p.porClasse.length === 0 && !falta && (
              <p className="border-t border-border px-5 py-3.5 text-xs text-muted-foreground">
                Nenhum investimento ainda. Eles chegam do banco ao clicar em{" "}
                <Link href="/conexoes" className="text-primary hover:underline">
                  Sincronizar agora
                </Link>
                .
              </p>
            )}
            <Grupo
              icone={<HomeIcon className="size-4" />}
              titulo="Outros bens"
              valor={p.bens}
              nota={bensAtivos.length ? `${bensAtivos.length} cadastrados à mão` : "imóvel, carro, previdência…"}
              aberto={bensAtivos.length === 0}
            >
              {bensAtivos.map((b) => (
                <ItemEditavel key={b.id} bem={b} />
              ))}
            </Grupo>
          </section>

          {/* O que devo */}
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm self-start">
            <Cabeca titulo="O que devo" valor={p.dividas.total} />
            <Linha
              icone={<CreditCardIcon className="size-4" />}
              titulo="Faturas a pagar"
              nota="abertas, fechadas e futuras já lançadas"
              valor={p.dividas.cartoes}
              href="/faturas"
            />
            <Linha
              icone={<CreditCardIcon className="size-4" />}
              titulo="Parcelas futuras previstas"
              nota="que o banco ainda não lançou"
              valor={p.dividas.parcelasPrevistas}
              href="/faturas"
            />
            {p.dividas.contasNegativas > 0 && (
              <Linha icone={<WalletIcon className="size-4" />} titulo="Contas no negativo" valor={p.dividas.contasNegativas} />
            )}
            <Grupo
              icone={<HandCoinsIcon className="size-4" />}
              titulo="Outras dívidas"
              valor={p.dividas.outras}
              nota={dividas.length ? `${dividas.length} cadastradas à mão` : "financiamento, empréstimo…"}
            >
              {dividas.map((b) => (
                <ItemEditavel key={b.id} bem={b} />
              ))}
            </Grupo>
          </section>
        </div>

        <CartaoPainel titulo="Evolução do patrimônio líquido">
          <GraficoPatrimonio pontos={pontos} />
        </CartaoPainel>

        <CartaoPainel titulo="Adicionar bem ou dívida">
          <form action={criarBem} className="grid gap-3 sm:grid-cols-[9rem_1fr_10rem] lg:grid-cols-[9rem_1fr_10rem_1fr_auto]">
            <CamposBem />
            <button className={cn(botao, "self-end")}>Adicionar</button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Para o que o banco não informa: imóvel, carro, previdência, dinheiro guardado em outro lugar; ou um
            financiamento/empréstimo. Atualize o valor quando quiser.
          </p>
        </CartaoPainel>
      </div>
    </>
  );
}

function Cabeca({ titulo, valor }: { titulo: string; valor: number }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
      <p className="text-sm font-semibold">{titulo}</p>
      <p className="text-sm font-bold tabular-nums">{formatarReais(valor)}</p>
    </div>
  );
}

function Grupo({
  icone,
  titulo,
  valor,
  nota,
  aberto,
  children,
}: {
  icone: React.ReactNode;
  titulo: string;
  valor: number;
  nota?: string;
  aberto?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details className="group border-t border-border first-of-type:border-t-0" open={aberto}>
      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">{icone}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{titulo}</span>
          {nota && <span className="block truncate text-xs text-muted-foreground">{nota}</span>}
        </span>
        <span className="text-sm font-semibold tabular-nums">{formatarReais(valor)}</span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <ul className="border-t border-border/60 bg-muted/20 py-1">{children}</ul>
    </details>
  );
}

function Linha({
  icone,
  titulo,
  nota,
  valor,
  href,
}: {
  icone: React.ReactNode;
  titulo: string;
  nota?: string;
  valor: number;
  href?: string;
}) {
  const conteudo = (
    <>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-rose-500/10 text-rose-500">{icone}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{titulo}</span>
        {nota && <span className="block truncate text-xs text-muted-foreground">{nota}</span>}
      </span>
      <span className="text-sm font-semibold tabular-nums">{formatarReais(valor)}</span>
    </>
  );
  const classe = "flex items-center gap-3 border-t border-border px-5 py-3.5 first-of-type:border-t-0";
  return href ? (
    <Link href={href} className={cn(classe, "transition-colors hover:bg-muted/50")}>
      {conteudo}
    </Link>
  ) : (
    <div className={classe}>{conteudo}</div>
  );
}

function Item({ nome, detalhe, valor }: { nome: string; detalhe?: string; valor: number }) {
  return (
    <li className="flex items-center gap-3 py-2 ps-17 pe-5 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block truncate">{nome}</span>
        {detalhe && <span className="block truncate text-xs text-muted-foreground">{detalhe}</span>}
      </span>
      <span className="font-medium tabular-nums">{formatarReais(valor)}</span>
    </li>
  );
}

type BemLinha = { id: string; tipo: "bem" | "divida"; nome: string; valor_centavos: number; observacao: string | null; atualizado_em: string };

function ItemEditavel({ bem: b }: { bem: BemLinha }) {
  return (
    <li className="py-1 ps-17 pe-5 text-sm">
      <details className="group/item">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-md py-1 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block truncate">{b.nome}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {b.observacao ? `${b.observacao} · ` : ""}atualizado em {dataBr(b.atualizado_em)} ·{" "}
              <span className="text-primary group-open/item:hidden">editar</span>
            </span>
          </span>
          <span className="font-medium tabular-nums">{formatarReais(Number(b.valor_centavos))}</span>
        </summary>
        <form action={atualizarBem.bind(null, b.id)} className="mt-2 mb-2 grid gap-2 sm:grid-cols-2">
          <CamposBem bem={b} />
          <div className="flex gap-2 sm:col-span-2">
            <button className={botao}>Salvar</button>
            <button formAction={excluirBem.bind(null, b.id)} className={botaoPerigo}>
              Apagar
            </button>
          </div>
        </form>
      </details>
    </li>
  );
}

function CamposBem({ bem }: { bem?: BemLinha }) {
  return (
    <>
      <label className="block text-xs">
        <span className="text-muted-foreground">Tipo</span>
        <select name="tipo" defaultValue={bem?.tipo ?? "bem"} className={cn(campo, "mt-1")}>
          <option value="bem">Bem (tenho)</option>
          <option value="divida">Dívida (devo)</option>
        </select>
      </label>
      <label className="block text-xs">
        <span className="text-muted-foreground">Nome</span>
        <input name="nome" required defaultValue={bem?.nome} placeholder="Ex.: Apartamento" className={cn(campo, "mt-1")} />
      </label>
      <label className="block text-xs">
        <span className="text-muted-foreground">Valor (R$)</span>
        <input
          name="valor"
          required
          inputMode="decimal"
          defaultValue={bem ? real(Number(bem.valor_centavos)) : undefined}
          placeholder="0,00"
          className={cn(campo, "mt-1")}
        />
      </label>
      <label className="block text-xs">
        <span className="text-muted-foreground">Observação (opcional)</span>
        <input name="observacao" defaultValue={bem?.observacao ?? ""} placeholder="Ex.: valor de mercado" className={cn(campo, "mt-1")} />
      </label>
    </>
  );
}
