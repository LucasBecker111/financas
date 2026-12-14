// Menu lateral: logo, navegação, contas com saldo e cartões com a fatura aberta.
// Formato adaptado do Securo (AGPL-3.0), frontend/src/components/app-layout.tsx — ver THIRD_PARTY_NOTICES.md.
import { Suspense, cache } from "react";
import Link from "next/link";
import { AlertCircleIcon, ChevronDownIcon, WalletIcon } from "lucide-react";
import { exigirUsuario } from "@/lib/supabase/acesso";
import { supabaseEnv } from "@/lib/supabase/env";
import { carregarContas } from "@/lib/contas";
import { COLUNAS_FATURA, comSituacao, type FaturaLinha } from "@/lib/faturas";
import { hoje } from "@/lib/datas";
import { formatarReais } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";
import { Navegacao } from "./navegacao";

const TIPO_DA_CONTA: Record<string, string> = {
  corrente: "Conta corrente",
  poupanca: "Poupança",
  investimento: "Investimento",
  dinheiro: "Dinheiro",
};

// Uma leitura por requisição, mesmo com o menu aparecendo no computador e no celular.
export const carregarResumo = cache(async () => {
  const { supabase } = await exigirUsuario();
  const dataHoje = hoje();
  const [{ contas }, faturasR] = await Promise.all([
    carregarContas(supabase, dataHoje),
    supabase.from("faturas").select(COLUNAS_FATURA).order("vencimento"),
  ]);
  const faturas = ((faturasR.data ?? []) as FaturaLinha[]).map((f) => comSituacao(f, dataHoje));
  const cartoes = new Map<string, { id: string; nome: string; aberta: number; pendente: boolean }>();
  for (const f of faturas) {
    const c = cartoes.get(f.cartao_id) ?? { id: f.cartao_id, nome: f.cartao_nome, aberta: 0, pendente: false };
    if (f.situacao === "aberta" && c.aberta === 0) c.aberta = f.total_centavos;
    if (f.situacao === "fechada" || f.situacao === "atrasada" || f.situacao === "parcial") c.pendente = true;
    cartoes.set(f.cartao_id, c);
  }
  return { contas, cartoes: [...cartoes.values()].sort((a, b) => a.nome.localeCompare(b.nome)) };
});

export function Logo({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn("-mx-1 flex items-center gap-2.5 rounded-md px-1 py-1 transition-colors hover:bg-sidebar-accent", className)}
    >
      <span className="grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <WalletIcon className="size-4" />
      </span>
      <span className="text-lg font-bold tracking-tight text-sidebar-foreground">Finanças</span>
    </Link>
  );
}

export function MenuLateral() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 min-h-16 shrink-0 items-center border-b border-sidebar-border px-5">
        <Logo />
      </div>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <Navegacao />
        {supabaseEnv() && (
          <Suspense fallback={<p className="px-6 py-2 text-[11px] text-sidebar-muted">Carregando saldos…</p>}>
            <Saldos />
          </Suspense>
        )}
      </div>
    </div>
  );
}

/** Bloco recolhível como o "Contas" do Securo: título em caixa alta e total à direita. */
function Bloco({ titulo, total, alerta, children }: {
  titulo: string;
  total: number;
  alerta?: string;
  children: React.ReactNode;
}) {
  return (
    <details open className="group/bloco mt-2 px-3 pb-2">
      <summary className="flex w-full cursor-pointer list-none items-center justify-between px-3 py-2 transition-colors hover:text-sidebar-foreground [&::-webkit-details-marker]:hidden">
        <span className="text-[11px] font-semibold tracking-[0.12em] text-sidebar-muted uppercase">{titulo}</span>
        <span className="flex items-center gap-2">
          {alerta && <AlertCircleIcon size={12} aria-label={alerta} className="shrink-0 text-amber-500" />}
          <span className={cn("text-xs font-medium tabular-nums", total < 0 ? "text-rose-400" : "text-sidebar-muted")}>
            {formatarReais(total)}
          </span>
          <ChevronDownIcon size={12} className="text-sidebar-muted transition-transform group-open/bloco:rotate-180" />
        </span>
      </summary>
      <ul className="mt-1 space-y-0.5">{children}</ul>
    </details>
  );
}

function Linha({ href, nome, detalhe, centavos }: { href: string; nome: string; detalhe: React.ReactNode; centavos: number }) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center justify-between rounded-lg px-3 py-1.5 text-xs text-sidebar-muted transition-all hover:bg-sidebar-accent hover:text-sidebar-foreground"
      >
        <span className="min-w-0 truncate">
          <span className="block truncate font-medium" title={nome}>{nome}</span>
          <span className="block text-[10px] text-sidebar-muted/70">{detalhe}</span>
        </span>
        <span
          className={cn("ms-2 shrink-0 text-end font-medium tabular-nums", centavos < 0 ? "text-rose-400" : "text-sidebar-foreground")}
        >
          {formatarReais(centavos)}
        </span>
      </Link>
    </li>
  );
}

async function Saldos() {
  const { contas, cartoes } = await carregarResumo();
  const total = contas.reduce((s, c) => s + c.saldo, 0);
  const totalCartoes = cartoes.reduce((s, c) => s + c.aberta, 0);
  const pendentes = cartoes.filter((c) => c.pendente).length;
  return (
    <>
      <Bloco titulo="Contas" total={total}>
        {contas.length ? (
          contas.map((c) => (
            <Linha
              key={c.id}
              href="/contas-e-cartoes"
              nome={c.nome}
              detalhe={TIPO_DA_CONTA[c.tipo] ?? c.tipo}
              centavos={c.saldo}
            />
          ))
        ) : (
          <li className="px-3 text-[11px] text-sidebar-muted">Nenhuma conta ainda.</li>
        )}
      </Bloco>

      {cartoes.length > 0 && (
        <Bloco
          titulo="Cartões"
          total={totalCartoes}
          alerta={pendentes ? `${pendentes} cartão(ões) com fatura a pagar` : undefined}
        >
          {cartoes.map((c) => (
            <Linha
              key={c.id}
              href="/faturas"
              nome={c.nome}
              detalhe={c.pendente ? <span className="text-amber-600 dark:text-amber-400">há fatura a pagar</span> : "fatura aberta"}
              centavos={c.aberta}
            />
          ))}
        </Bloco>
      )}
    </>
  );
}
