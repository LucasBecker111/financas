// Patrimônio líquido = o que tenho − o que devo.
//
//   tenho: contas (saldo positivo) + investimentos (Pluggy, ativos) + bens cadastrados à mão
//   devo:  faturas não pagas (aberta, fechadas e futuras já lançadas; titular + adicionais
//          contados uma vez) + parcelas futuras previstas + dívidas à mão + contas no negativo
//
// Valores em centavos; dívidas sempre positivas. Nada aqui grava no banco.

export type ContaSaldo = { id: string; nome: string; saldo: number };
export type Investimento = {
  id: string;
  nome: string;
  tipo: string;
  subtipo: string | null;
  instituicao: string | null;
  saldo_centavos: number;
  situacao: string | null;
};
export type Bem = { id: string; tipo: "bem" | "divida"; nome: string; valor_centavos: number; atualizado_em?: string };
/** O que falta pagar de cada fatura (já com o grupo titular + adicionais resolvido). */
export type FaturaDevida = { faltaCentavos: number };
/** Parcela futura prevista (valor negativo) e o vencimento dela. */
export type ParcelaFutura = { valor_centavos: number; vencimento: string };

export type ClasseInvestimento = { classe: string; valor: number; itens: Investimento[] };

export type Patrimonio = {
  contas: number;
  investimentos: number;
  bens: number;
  ativos: number;
  dividas: { cartoes: number; parcelasPrevistas: number; outras: number; contasNegativas: number; total: number };
  liquido: number;
  porClasse: ClasseInvestimento[];
  investimentosAtivos: Investimento[];
};

const CLASSES: Record<string, string> = {
  FIXED_INCOME: "Renda fixa",
  MUTUAL_FUND: "Fundos",
  ETF: "ETFs",
  EQUITY: "Ações",
  SECURITY: "Previdência",
  COE: "COE",
};

/** Nome da classe do investimento (tipo do Pluggy). */
export function classeDoInvestimento(tipo: string): string {
  return CLASSES[tipo] ?? "Outros";
}

/** Investimento que conta: com saldo e não resgatado por inteiro. */
export function investimentoAtivo(i: Investimento): boolean {
  return Number(i.saldo_centavos) > 0 && i.situacao !== "TOTAL_WITHDRAWAL";
}

const soma = <T>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);

export function calcularPatrimonio(p: {
  contas: ContaSaldo[];
  investimentos: Investimento[];
  bens: Bem[];
  faturas: FaturaDevida[];
  previstas: ParcelaFutura[];
  hoje: string;
}): Patrimonio {
  const contas = soma(p.contas, (c) => Math.max(0, c.saldo));
  const contasNegativas = soma(p.contas, (c) => Math.max(0, -c.saldo));
  const ativos = p.investimentos.filter(investimentoAtivo);
  const investimentos = soma(ativos, (i) => Number(i.saldo_centavos));
  const bens = soma(
    p.bens.filter((b) => b.tipo === "bem"),
    (b) => Number(b.valor_centavos),
  );
  const outras = soma(
    p.bens.filter((b) => b.tipo === "divida"),
    (b) => Number(b.valor_centavos),
  );
  const cartoes = soma(p.faturas, (f) => Math.max(0, f.faltaCentavos));
  const parcelasPrevistas = soma(
    p.previstas.filter((x) => x.vencimento > p.hoje),
    (x) => Math.max(0, -x.valor_centavos),
  );
  const totalDividas = cartoes + parcelasPrevistas + outras + contasNegativas;

  const porClasseMapa = new Map<string, ClasseInvestimento>();
  for (const i of ativos) {
    const classe = classeDoInvestimento(i.tipo);
    const c = porClasseMapa.get(classe) ?? { classe, valor: 0, itens: [] };
    c.valor += Number(i.saldo_centavos);
    c.itens.push(i);
    porClasseMapa.set(classe, c);
  }
  const porClasse = [...porClasseMapa.values()]
    .map((c) => ({ ...c, itens: [...c.itens].sort((a, b) => b.saldo_centavos - a.saldo_centavos) }))
    .sort((a, b) => b.valor - a.valor);

  return {
    contas,
    investimentos,
    bens,
    ativos: contas + investimentos + bens,
    dividas: { cartoes, parcelasPrevistas, outras, contasNegativas, total: totalDividas },
    liquido: contas + investimentos + bens - totalDividas,
    porClasse,
    investimentosAtivos: ativos,
  };
}
