// Regras de fatura de cartão de crédito (ver CLAUDE.md).
// Datas são strings "YYYY-MM-DD" para não depender de fuso horário.
// Valores são em centavos (inteiros).

export type Cartao = {
  diaFechamento: number; // 1..31
  diaVencimento: number; // 1..31
};

export type Fatura = {
  fechamento: string; // YYYY-MM-DD
  vencimento: string; // YYYY-MM-DD
  mesCaixa: string; // YYYY-MM (mês do vencimento = mês em que o dinheiro sai)
};

export type Parcela = Fatura & {
  numero: number; // 1..total
  total: number;
  valorCentavos: number;
};

type AnoMes = { ano: number; mes: number }; // mes 1..12

function diasNoMes({ ano, mes }: AnoMes): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

function somarMeses({ ano, mes }: AnoMes, n: number): AnoMes {
  const indice = ano * 12 + (mes - 1) + n;
  return { ano: Math.floor(indice / 12), mes: (indice % 12) + 1 };
}

// Dia que não existe no mês (ex.: 31 em abril) vira o último dia do mês.
function diaNoMes(am: AnoMes, dia: number): number {
  return Math.min(dia, diasNoMes(am));
}

function formatarData(am: AnoMes, dia: number): string {
  return `${am.ano}-${String(am.mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function formatarMes(am: AnoMes): string {
  return `${am.ano}-${String(am.mes).padStart(2, "0")}`;
}

function lerData(data: string): AnoMes & { dia: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!m) throw new Error(`Data inválida: ${data} (use YYYY-MM-DD)`);
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasNoMes({ ano, mes })) {
    throw new Error(`Data inválida: ${data}`);
  }
  return { ano, mes, dia };
}

function validarCartao({ diaFechamento, diaVencimento }: Cartao): void {
  for (const [nome, dia] of [
    ["diaFechamento", diaFechamento],
    ["diaVencimento", diaVencimento],
  ] as const) {
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
      throw new Error(`${nome} inválido: ${dia} (use 1 a 31)`);
    }
  }
}

// Mês em que a fatura que contém a compra fecha.
function mesDeFechamento(dataCompra: string, cartao: Cartao): AnoMes {
  const { ano, mes, dia } = lerData(dataCompra);
  const am = { ano, mes };
  // Compra até o dia de fechamento (inclusive) entra na fatura que fecha neste mês.
  return dia <= diaNoMes(am, cartao.diaFechamento) ? am : somarMeses(am, 1);
}

function faturaQueFechaEm(fechaEm: AnoMes, cartao: Cartao): Fatura {
  // Vencimento depois do fechamento no mesmo mês; senão, no mês seguinte.
  const venceEm =
    cartao.diaVencimento > cartao.diaFechamento ? fechaEm : somarMeses(fechaEm, 1);
  return {
    fechamento: formatarData(fechaEm, diaNoMes(fechaEm, cartao.diaFechamento)),
    vencimento: formatarData(venceEm, diaNoMes(venceEm, cartao.diaVencimento)),
    mesCaixa: formatarMes(venceEm),
  };
}

/** Fatura do cartão que vence no mês `mes` ("YYYY-MM"). Usada para mover compra e pagar. */
export function faturaComVencimentoEm(mes: string, cartao: Cartao): Fatura {
  validarCartao(cartao);
  const { ano, mes: m } = lerData(`${mes}-01`);
  const venceEm = { ano, mes: m };
  const fechaEm =
    cartao.diaVencimento > cartao.diaFechamento ? venceEm : somarMeses(venceEm, -1);
  return faturaQueFechaEm(fechaEm, cartao);
}

export type Situacao = "aberta" | "fechada" | "parcial" | "paga" | "atrasada";

/**
 * Situação de uma fatura em `hoje` ("YYYY-MM-DD").
 * totalCentavos: soma das compras e estornos (negativo = a pagar).
 * pagoCentavos: soma dos pagamentos (positivo).
 */
export function situacaoFatura(
  f: { fechamento: string; vencimento: string; totalCentavos: number; pagoCentavos: number },
  hoje: string,
): { situacao: Situacao; faltaCentavos: number } {
  const devido = Math.max(0, -f.totalCentavos);
  const falta = Math.max(0, devido - f.pagoCentavos);
  if (hoje <= f.fechamento) return { situacao: "aberta", faltaCentavos: falta };
  if (falta === 0) return { situacao: "paga", faltaCentavos: 0 };
  if (hoje > f.vencimento) return { situacao: "atrasada", faltaCentavos: falta };
  if (f.pagoCentavos > 0) return { situacao: "parcial", faltaCentavos: falta };
  return { situacao: "fechada", faltaCentavos: falta };
}

/** Fatura em que uma compra (ou estorno) feita em `dataCompra` entra. */
export function faturaDaCompra(dataCompra: string, cartao: Cartao): Fatura {
  validarCartao(cartao);
  return faturaQueFechaEm(mesDeFechamento(dataCompra, cartao), cartao);
}

/**
 * Divide uma compra em parcelas, uma por fatura, a partir da fatura da data da compra.
 * Centavos que sobram da divisão ficam na primeira parcela.
 */
export function parcelar(
  valorCentavos: number,
  totalParcelas: number,
  dataCompra: string,
  cartao: Cartao,
): Parcela[] {
  validarCartao(cartao);
  if (!Number.isInteger(valorCentavos)) {
    throw new Error("valorCentavos deve ser inteiro (centavos)");
  }
  if (!Number.isInteger(totalParcelas) || totalParcelas < 1) {
    throw new Error("totalParcelas deve ser inteiro >= 1");
  }
  const primeira = mesDeFechamento(dataCompra, cartao);
  const base = Math.trunc(valorCentavos / totalParcelas);
  const resto = valorCentavos - base * totalParcelas;
  return Array.from({ length: totalParcelas }, (_, i) => ({
    numero: i + 1,
    total: totalParcelas,
    valorCentavos: i === 0 ? base + resto : base,
    ...faturaQueFechaEm(somarMeses(primeira, i), cartao),
  }));
}
