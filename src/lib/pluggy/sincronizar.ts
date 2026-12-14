// Sincronização com o Pluggy (Meu Pluggy). Roda no servidor com a sessão do usuário,
// então a segurança por linha vale para tudo que é gravado. Regras no CLAUDE.md.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buscarContas,
  buscarFaturas,
  buscarItem,
  buscarTransacoes,
  ErroPluggy,
  type PluggyConta,
  type PluggyFatura,
} from "./api";
import {
  agruparParcelas,
  centavos,
  dataLocal,
  diasDoCartao,
  mapearTransacaoCartao,
  mapearTransacaoConta,
  nomeDaConta,
  type CartaoParaPagamento,
  type LinhaImportada,
} from "./mapear";

type Conexao = { id: string; pluggy_item_id: string };

export type Resumo = {
  conexao: string;
  banco: string | null;
  contas: number;
  cartoes: number;
  importados: number;
  removidos: number;
  erro?: string;
};

const LOTE = 500;

/**
 * Escolhe nomes sem repetir dentro de uma tabela (contas ou cartões): cada conta do Pluggy
 * mantém o próprio nome; as outras linhas (de outros bancos, manuais ou já nomeadas nesta
 * sincronização) contam como "em uso".
 */
async function nomeador(supabase: SupabaseClient, tabela: "contas" | "cartoes") {
  const { data, error } = await supabase.from(tabela).select("nome, pluggy_account_id");
  if (error) throw new Error(error.message);
  const donos = new Map<string, string | null>((data ?? []).map((r) => [r.nome, r.pluggy_account_id]));
  return (acc: PluggyConta): string => {
    const usados = new Set([...donos].filter(([, dono]) => dono !== acc.id).map(([nome]) => nome));
    const nome = nomeDaConta(acc, usados);
    for (const [n, dono] of donos) if (dono === acc.id) donos.delete(n);
    donos.set(nome, acc.id);
    return nome;
  };
}

export async function sincronizarConexao(
  supabase: SupabaseClient,
  userId: string,
  conexao: Conexao,
): Promise<Resumo> {
  const resumo: Resumo = { conexao: conexao.id, banco: null, contas: 0, cartoes: 0, importados: 0, removidos: 0 };
  try {
    const item = await buscarItem(conexao.pluggy_item_id);
    resumo.banco = item.connector?.name ?? null;
    const expirou = item.error?.code === "USER_AUTHORIZATION_EXPIRED" || item.executionStatus === "USER_AUTHORIZATION_EXPIRED";
    await supabase
      .from("conexoes")
      .update({
        nome: resumo.banco,
        status: item.status,
        consentimento_expira_em: item.consentExpiresAt ?? null,
        atualizado_no_banco_em: item.lastUpdatedAt ?? null,
        erro: expirou
          ? "A autorização do Meu Pluggy venceu (dura 1 ano). Refaça a conexão no painel do Pluggy e cole o novo itemId."
          : item.status === "LOGIN_ERROR"
            ? `O banco recusou o acesso: ${item.error?.message ?? item.executionStatus ?? "erro de login"}`
            : null,
      })
      .eq("id", conexao.id);
    if (expirou) throw new ErroPluggy("A autorização do Meu Pluggy venceu.", 0);

    const contasPluggy = await buscarContas(conexao.pluggy_item_id);
    const faturasDoBanco = new Map<string, { vencimento: string; centavos: number }[]>(); // por cartao_id

    // 1) Cartões primeiro: os pagamentos de fatura na conta precisam deles.
    const nomeDoCartao = await nomeador(supabase, "cartoes");
    for (const acc of contasPluggy.filter((a) => a.type === "CREDIT")) {
      const faturas: PluggyFatura[] = await buscarFaturas(acc.id).catch(() => []);
      const dias = diasDoCartao(faturas, acc);
      const { data: existente } = await supabase
        .from("cartoes")
        .select("id")
        .eq("pluggy_account_id", acc.id)
        .maybeSingle();

      const dados = {
        user_id: userId,
        pluggy_account_id: acc.id,
        conexao_id: conexao.id,
        nome: nomeDoCartao(acc),
        limite_centavos: acc.creditData?.creditLimit != null ? centavos(acc.creditData.creditLimit) : null,
        // Dias da última fatura do banco; sem informação, mantém os atuais (ou 1/10 num cartão novo).
        ...(dias ?? (existente ? {} : { dia_fechamento: 1, dia_vencimento: 10 })),
      };
      const { data: cartao, error } = await supabase
        .from("cartoes")
        .upsert(dados, { onConflict: "user_id,pluggy_account_id" })
        .select("id")
        .single();
      if (error || !cartao) throw new Error(`Cartão ${dados.nome}: ${error?.message}`);
      resumo.cartoes++;

      const vencimentoPorFatura = new Map(faturas.map((f) => [f.id, f.dueDate]));
      faturasDoBanco.set(
        cartao.id,
        faturas.map((f) => ({ vencimento: dataLocal(f.dueDate), centavos: centavos(f.totalAmount ?? 0) })),
      );
      const linhas = agruparParcelas(
        (await buscarTransacoes(acc.id))
          .map((t) => mapearTransacaoCartao(t, { cartaoId: cartao.id, vencimentoPorFatura }))
          .filter((l): l is LinhaImportada => l !== null),
      );
      const r = await salvar(supabase, userId, { cartao_id: cartao.id }, linhas);
      resumo.importados += r.gravados;
      resumo.removidos += r.removidos;
    }

    // 2) Contas: pagamentos de fatura ligados aos cartões (deste e de outros bancos).
    const cartoes = await cartoesParaPagamento(supabase, faturasDoBanco);
    const nomeDaContaNoApp = await nomeador(supabase, "contas");
    for (const acc of contasPluggy.filter((a) => a.type !== "CREDIT")) {
      const nome = nomeDaContaNoApp(acc);
      const { data: conta, error } = await supabase
        .from("contas")
        .upsert(
          {
            user_id: userId,
            pluggy_account_id: acc.id,
            conexao_id: conexao.id,
            nome,
            tipo: acc.subtype === "SAVINGS_ACCOUNT" ? "poupanca" : "corrente",
          },
          { onConflict: "user_id,pluggy_account_id" },
        )
        .select("id")
        .single();
      if (error || !conta) throw new Error(`Conta ${nome}: ${error?.message}`);
      resumo.contas++;

      const linhas = (await buscarTransacoes(acc.id))
        .map((t) => mapearTransacaoConta(t, { contaId: conta.id, conexaoId: conexao.id, cartoes }))
        .filter((l): l is LinhaImportada => l !== null);
      const r = await salvar(supabase, userId, { conta_id: conta.id }, linhas);
      resumo.importados += r.gravados;
      resumo.removidos += r.removidos;

      // Saldo do app = saldo do banco: saldo inicial = saldo do banco - soma dos lançamentos.
      const { data: movs } = await supabase.from("lancamentos").select("valor_centavos").eq("conta_id", conta.id);
      const soma = (movs ?? []).reduce((s, m) => s + Number(m.valor_centavos), 0);
      const saldoBanco = Math.round(acc.balance * 100);
      await supabase.from("contas").update({ saldo_inicial_centavos: saldoBanco - soma }).eq("id", conta.id);
    }

    await supabase
      .from("conexoes")
      .update({ sincronizado_em: new Date().toISOString(), erro: null })
      .eq("id", conexao.id);
  } catch (e) {
    resumo.erro = e instanceof Error ? e.message : String(e);
    await supabase.from("conexoes").update({ erro: resumo.erro }).eq("id", conexao.id);
  }
  return resumo;
}

async function cartoesParaPagamento(
  supabase: SupabaseClient,
  faturasDoBanco: Map<string, { vencimento: string; centavos: number }[]>,
): Promise<CartaoParaPagamento[]> {
  const [{ data: cartoes }, { data: faturas }] = await Promise.all([
    supabase.from("cartoes").select("id, nome, conexao_id"),
    supabase.from("faturas").select("cartao_id, vencimento, total_centavos"),
  ]);
  return (cartoes ?? []).map((c) => {
    // Valor de cada fatura: o informado pelo banco; senão o total das compras no app (negativo -> a pagar).
    const valores = new Map<string, number>();
    for (const f of (faturas ?? []).filter((f) => f.cartao_id === c.id)) {
      valores.set(f.vencimento as string, -Number(f.total_centavos));
    }
    for (const f of faturasDoBanco.get(c.id) ?? []) valores.set(f.vencimento, f.centavos);
    return {
      id: c.id,
      nome: c.nome,
      conexao_id: c.conexao_id,
      vencimentos: [...valores.keys()],
      valores: [...valores].map(([vencimento, centavos]) => ({ vencimento, centavos })),
    };
  });
}

/**
 * Grava as linhas importadas de uma conta/cartão: insere ou atualiza pelo ID do Pluggy e
 * apaga as importadas que o banco não lista mais. Compra movida à mão mantém a fatura escolhida.
 */
async function salvar(
  supabase: SupabaseClient,
  userId: string,
  onde: { conta_id: string } | { cartao_id: string },
  linhas: LinhaImportada[],
): Promise<{ gravados: number; removidos: number }> {
  const [coluna, valor] = Object.entries(onde)[0];
  const { data: existentes, error } = await supabase
    .from("lancamentos")
    .select("id, pluggy_transaction_id, fatura_manual")
    .eq(coluna, valor)
    .not("pluggy_transaction_id", "is", null);
  if (error) throw new Error(error.message);

  const movidas = new Set(existentes.filter((e) => e.fatura_manual).map((e) => e.pluggy_transaction_id));
  const comUsuario = linhas.map((l) => ({ ...l, user_id: userId }));
  const normais = comUsuario.filter((l) => !movidas.has(l.pluggy_transaction_id));
  // Compra movida à mão: não manda os campos de fatura, para manter a escolhida.
  const preservandoFatura = comUsuario
    .filter((l) => movidas.has(l.pluggy_transaction_id))
    .map((l) => {
      const copia: Partial<typeof l> = { ...l };
      delete copia.fatura_do_banco;
      delete copia.vencimento_fatura;
      return copia;
    });

  for (const grupo of [normais, preservandoFatura]) {
    for (let i = 0; i < grupo.length; i += LOTE) {
      const { error: e } = await supabase
        .from("lancamentos")
        .upsert(grupo.slice(i, i + LOTE), { onConflict: "user_id,pluggy_transaction_id" });
      if (e) throw new Error(`Gravando lançamentos: ${e.message}`);
    }
  }

  const atuais = new Set(linhas.map((l) => l.pluggy_transaction_id));
  const sumiram = existentes.filter((e) => !atuais.has(e.pluggy_transaction_id)).map((e) => e.id);
  for (let i = 0; i < sumiram.length; i += LOTE) {
    const { error: e } = await supabase.from("lancamentos").delete().in("id", sumiram.slice(i, i + LOTE));
    if (e) throw new Error(`Removendo lançamentos: ${e.message}`);
  }
  return { gravados: linhas.length, removidos: sumiram.length };
}
