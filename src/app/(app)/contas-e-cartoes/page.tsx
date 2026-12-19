// Contas e cartões. Formato adaptado da tela de contas do Securo (AGPL-3.0),
// frontend/src/pages/accounts.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense } from "react";
import { BanknoteIcon, ChevronDownIcon, CreditCardIcon, LandmarkIcon, PiggyBankIcon, TrendingUpIcon, WalletIcon } from "lucide-react";
import { supabaseEnv } from "@/lib/supabase/env";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { carregarContas, type ContaComSaldo } from "@/lib/contas";
import { hoje } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { AvisoConfig } from "../../aviso-config";
import { Cabecalho, CartaoPainel, Campo, Mensagens, botao, botaoSecundario, campo } from "@/components/comum";
import { cn } from "@/lib/utils";
import { atualizarAdicional, atualizarCartao, criarAdicional, criarCartao, criarConta } from "./acoes";

const TIPOS = [
  ["corrente", "Conta corrente"],
  ["poupanca", "Poupança"],
  ["investimento", "Investimento"],
  ["dinheiro", "Dinheiro"],
  ["outro", "Outro"],
] as const;

const ICONE: Record<string, typeof WalletIcon> = {
  corrente: LandmarkIcon,
  poupanca: PiggyBankIcon,
  investimento: TrendingUpIcon,
  dinheiro: BanknoteIcon,
};

export default function Pagina(props: PageProps<"/contas-e-cartoes">) {
  return (
    <>
      <Cabecalho secao="Configurar" titulo="Contas e cartões" />
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <Conteudo searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

type Cartao = {
  id: string;
  nome: string;
  dia_fechamento: number;
  dia_vencimento: number;
  conta_pagamento_id: string | null;
  limite_centavos: number | null;
  titular_id: string | null;
  final: string | null;
};

async function Conteudo({ searchParams }: Pick<PageProps<"/contas-e-cartoes">, "searchParams">) {
  const { erro, ok } = await searchParams;
  if (!supabaseEnv()) return <AvisoConfig />;
  const { supabase } = await exigirUsuario();

  const [carregadas, cartoesR] = await Promise.all([
    carregarContas(supabase, hoje()).catch((e: Error) => e),
    supabase
      .from("cartoes")
      .select("id, nome, dia_fechamento, dia_vencimento, conta_pagamento_id, limite_centavos, titular_id, final")
      .order("nome"),
  ]);
  const contas = carregadas instanceof Error ? [] : carregadas.contas;
  // Titulares em ordem de nome, cada um seguido dos seus adicionais.
  const todos = (cartoesR.data ?? []) as Cartao[];
  const cartoes = todos
    .filter((c) => !c.titular_id)
    .flatMap((t) => [t, ...todos.filter((c) => c.titular_id === t.id)]);
  const nomeCartao = new Map(todos.map((c) => [c.id, c.nome]));
  const total = contas.reduce((s, c) => s + c.saldo, 0);
  const nomeConta = new Map(contas.map((c) => [c.id, c.nome]));
  const falha = carregadas instanceof Error ? carregadas.message : cartoesR.error?.message;

  return (
    <div className="space-y-5">
      <Mensagens erro={erro} ok={ok} />
      {falha && <Mensagens erro={`Não consegui ler o banco: ${falha}`} />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          {/* Contas */}
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Contas</p>
              <p className={cn("text-sm font-bold tabular-nums", total < 0 && "text-rose-500")}>{formatarReais(total)}</p>
            </div>
            {contas.length ? (
              <ul>
                {contas.map((c) => (
                  <LinhaConta key={c.id} conta={c} />
                ))}
              </ul>
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">Nenhuma conta cadastrada.</p>
            )}
          </section>

          {/* Cartões */}
          <section className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="border-b border-border px-5 py-4">
              <p className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">Cartões de crédito</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Compra até o dia do fechamento (inclusive) entra na fatura que fecha naquele mês. Ao mudar os dias, as
                faturas são recalculadas, menos as compras que você moveu à mão.
              </p>
            </div>
            {cartoes.length ? (
              <ul>
                {cartoes.map((c) => (
                  <li key={c.id} className="border-b border-border last:border-0">
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 transition-colors hover:bg-muted [&::-webkit-details-marker]:hidden">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                          <CreditCardIcon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold" title={c.nome}>
                            {c.nome}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {c.titular_id ? (
                              `Adicional ••${c.final} do ${nomeCartao.get(c.titular_id) ?? "—"} · mesma fatura no banco`
                            ) : (
                              <>
                                Fecha dia {c.dia_fechamento} · vence dia {c.dia_vencimento}
                                {c.conta_pagamento_id && ` · paga por ${nomeConta.get(c.conta_pagamento_id) ?? "—"}`}
                              </>
                            )}
                          </span>
                        </span>
                        <span className="text-end">
                          <span className="block text-[10px] text-muted-foreground uppercase">Limite</span>
                          <span className="block text-sm font-semibold tabular-nums">
                            {c.limite_centavos != null ? formatarReais(Number(c.limite_centavos)) : "—"}
                          </span>
                        </span>
                        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="space-y-4 border-t border-border bg-muted/30 px-5 py-4">
                        {c.titular_id ? (
                          <FormAdicional acao={atualizarAdicional.bind(null, c.id)} cartao={c} />
                        ) : (
                          <>
                            <FormCartao cartao={c} contas={contas} />
                            <div className="border-t border-border pt-4">
                              <p className="mb-1 text-sm font-semibold">Novo cartão adicional</p>
                              <p className="mb-3 text-xs text-muted-foreground">
                                Vira um cartão próprio, com faturas separadas. Usa os dias deste cartão; o pagamento
                                continua na fatura dele (o banco cobra uma só).
                              </p>
                              <FormAdicional acao={criarAdicional.bind(null, c.id)} />
                            </div>
                          </>
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-12 text-center text-sm text-muted-foreground">Nenhum cartão cadastrado.</p>
            )}
          </section>
        </div>

        <div className="space-y-5 lg:col-span-5">
          <CartaoPainel titulo="Nova conta">
            <form action={criarConta} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Campo rotulo="Nome">
                  <input name="nome" required className={campo} placeholder="Itaú" />
                </Campo>
              </div>
              <Campo rotulo="Tipo">
                <select name="tipo" className={campo} defaultValue="corrente">
                  {TIPOS.map(([v, t]) => (
                    <option key={v} value={v}>
                      {t}
                    </option>
                  ))}
                </select>
              </Campo>
              <Campo rotulo="Saldo inicial (R$)">
                <input name="saldo_inicial" className={campo} placeholder="0,00" inputMode="decimal" />
              </Campo>
              <div className="flex justify-end sm:col-span-2">
                <button className={botao}>Adicionar conta</button>
              </div>
            </form>
          </CartaoPainel>

          <CartaoPainel titulo="Novo cartão">
            <FormCartao contas={contas} />
          </CartaoPainel>
          <p className="px-1 text-xs text-muted-foreground">
            Contas e cartões de bancos conectados são criados sozinhos ao sincronizar, em Conexões.
          </p>
        </div>
      </div>
    </div>
  );
}

function LinhaConta({ conta }: { conta: ContaComSaldo }) {
  const Icone = ICONE[conta.tipo] ?? WalletIcon;
  return (
    <li className="flex items-center gap-3 border-b border-border px-5 py-3 last:border-0">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
        <Icone className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold" title={conta.nome}>
          {conta.nome}
        </span>
        <span className="block text-xs text-muted-foreground">{TIPOS.find((t) => t[0] === conta.tipo)?.[1] ?? conta.tipo}</span>
      </span>
      <span className={cn("text-sm font-bold tabular-nums", conta.saldo < 0 && "text-rose-500")}>{formatarReais(conta.saldo)}</span>
    </li>
  );
}

function FormAdicional({ acao, cartao }: { acao: (f: FormData) => Promise<void>; cartao?: Cartao }) {
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
      <Campo rotulo="Nome">
        <input name="nome" required defaultValue={cartao?.nome} className={campo} placeholder="Deborah" />
      </Campo>
      <Campo rotulo="Final">
        <input
          name="final"
          required
          defaultValue={cartao?.final ?? ""}
          className={campo}
          inputMode="numeric"
          maxLength={4}
          pattern="[0-9]{4}"
          placeholder="9622"
        />
      </Campo>
      <button className={cartao ? botaoSecundario : botao}>{cartao ? "Salvar" : "Adicionar"}</button>
    </form>
  );
}

function FormCartao({ cartao, contas }: { cartao?: Cartao; contas: ContaComSaldo[] }) {
  const acao = cartao ? atualizarCartao.bind(null, cartao.id) : criarCartao;
  const limite =
    cartao?.limite_centavos != null ? (Number(cartao.limite_centavos) / 100).toFixed(2).replace(".", ",") : "";
  return (
    <form action={acao} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Campo rotulo="Nome">
          <input name="nome" required defaultValue={cartao?.nome} className={campo} placeholder="Nubank" />
        </Campo>
      </div>
      <Campo rotulo="Fecha dia">
        <input name="dia_fechamento" type="number" min={1} max={31} required defaultValue={cartao?.dia_fechamento} className={campo} />
      </Campo>
      <Campo rotulo="Vence dia">
        <input name="dia_vencimento" type="number" min={1} max={31} required defaultValue={cartao?.dia_vencimento} className={campo} />
      </Campo>
      <Campo rotulo="Paga pela conta">
        <select name="conta_pagamento_id" defaultValue={cartao?.conta_pagamento_id ?? ""} className={campo}>
          <option value="">—</option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </Campo>
      <Campo rotulo="Limite (R$)">
        <input name="limite" defaultValue={limite} className={campo} inputMode="decimal" />
      </Campo>
      <div className="flex justify-end sm:col-span-2">
        <button className={cartao ? botaoSecundario : botao}>{cartao ? "Salvar" : "Adicionar cartão"}</button>
      </div>
    </form>
  );
}
