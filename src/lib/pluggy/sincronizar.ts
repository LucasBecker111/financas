// Sincronização com o Pluggy (Meu Pluggy). Roda no servidor com a sessão do usuário,
// então a segurança por linha vale para tudo que é gravado. Regras no CLAUDE.md.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AJUSTE_DESDE, diferencas, ehDiferenca, idDaDiferenca, type LancDaFatura } from "../conferencia";
import { buscarTudo } from "../contas";
import { hoje } from "../datas";
import { faturaComVencimentoEm } from "../fatura";
import { categoriasDasSubstituidas, categoriasHerdadas } from "../lancamentos";
import { categoriasDaSerie, type ParcelaConhecida } from "../parcelas-previstas";
import { categoriasRecorrentes } from "../previstos-orcamento";
import {
  buscarContas,
  buscarFaturas,
  buscarInvestimentos,
  buscarItem,
  buscarTransacoes,
  ErroPluggy,
  type PluggyConta,
  type PluggyFatura,
} from "./api";
import {
  agruparParcelas,
  cartaoDaTransacao,
  ajusteDaPrevisao,
  creditosRepetidos,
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
      const { data: existente, error: eExistente } = await supabase
        .from("cartoes")
        .select("dia_fechamento, dia_vencimento")
        .eq("pluggy_account_id", acc.id)
        .maybeSingle();
      if (eExistente) throw new Error(`Cartão ${acc.name}: ${eExistente.message}`);

      const dados = {
        user_id: userId,
        pluggy_account_id: acc.id,
        conexao_id: conexao.id,
        nome: nomeDoCartao(acc),
        limite_centavos: acc.creditData?.creditLimit != null ? centavos(acc.creditData.creditLimit) : null,
        // Cartão já cadastrado mantém os dias escolhidos pelo dono (o banco fecha cada mês num dia).
        ...(existente ?? diasDoCartao(faturas, acc) ?? { dia_fechamento: 1, dia_vencimento: 10 }),
      };
      const { data: cartao, error } = await supabase
        .from("cartoes")
        .upsert(dados, { onConflict: "user_id,pluggy_account_id" })
        .select("id, dia_fechamento, dia_vencimento")
        .single();
      if (error || !cartao) throw new Error(`Cartão ${dados.nome}: ${error?.message}`);
      resumo.cartoes++;

      const vencimentoPorFatura = new Map(faturas.map((f) => [f.id, f.dueDate]));
      faturasDoBanco.set(
        cartao.id,
        faturas.map((f) => ({ vencimento: dataLocal(f.dueDate), centavos: centavos(f.totalAmount ?? 0) })),
      );
      // Cartões adicionais deste titular: compras com o final deles vão para eles.
      const { data: adicionais, error: eAd } = await supabase
        .from("cartoes")
        .select("id, final")
        .eq("titular_id", cartao.id);
      if (eAd) throw new Error(`Cartões adicionais: ${eAd.message}`);
      const porFinal = new Map((adicionais ?? []).map((a) => [a.final as string, a.id as string]));
      const transacoes = await buscarTransacoes(acc.id);
      const ajustePrevisao = ajusteDaPrevisao(transacoes, faturas);
      const repetidos = creditosRepetidos(transacoes, faturas, ajustePrevisao);
      const linhas = agruparParcelas(
        transacoes
          .filter((t) => !repetidos.has(t.id))
          .map((t) =>
            mapearTransacaoCartao(t, {
              cartaoId: cartaoDaTransacao(t, cartao.id, porFinal),
              vencimentoPorFatura,
              ajustePrevisao,
            }),
          )
          .filter((l): l is LinhaImportada => l !== null),
      );
      const r = await salvar(supabase, userId, { cartao_id: [cartao.id, ...porFinal.values()] }, linhas);
      resumo.importados += r.gravados;
      resumo.removidos += r.removidos;
      await conferirComBanco(supabase, userId, cartao, [cartao.id, ...porFinal.values()], faturas, linhas);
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
      const movs = await buscarTudo<{ valor_centavos: number }>((de, ate) =>
        supabase.from("lancamentos").select("valor_centavos").eq("conta_id", conta.id).order("id").range(de, ate),
      );
      const soma = movs.reduce((s, m) => s + Number(m.valor_centavos), 0);
      const saldoBanco = Math.round(acc.balance * 100);
      await supabase.from("contas").update({ saldo_inicial_centavos: saldoBanco - soma }).eq("id", conta.id);
    }

    // 3) Investimentos (patrimônio). Falha aqui não derruba a importação dos lançamentos.
    // O conector é "MeuPluggy"; o banco vem do nome das contas ("Banco Santander…" → "Santander").
    const instituicao =
      contasPluggy
        .map((a) => (a.name ?? "").replace(/^banco\s+/i, "").trim().split(/\s+/)[0])
        .find(Boolean) ?? resumo.banco;
    await sincronizarInvestimentos(supabase, userId, conexao, instituicao).catch((e) =>
      console.error(`Investimentos (${resumo.banco ?? conexao.id}):`, e instanceof Error ? e.message : e),
    );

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

/**
 * Guarda o total das faturas fechadas informado pelo banco e, se a soma dos lançamentos não bate,
 * lança a diferença ("Diferença a conferir"), para a fatura fechar no valor do banco. A linha é
 * recalculada a cada sincronização e some quando a conta fecha.
 */
async function conferirComBanco(
  supabase: SupabaseClient,
  userId: string,
  cartao: { id: string; dia_fechamento: number; dia_vencimento: number },
  grupo: string[],
  doBanco: PluggyFatura[],
  linhas: LinhaImportada[],
) {
  const regra = { diaFechamento: cartao.dia_fechamento, diaVencimento: cartao.dia_vencimento };
  const porMes = new Map(
    doBanco
      .filter((f) => f.totalAmount != null)
      .map((f) => {
        const vencimento = dataLocal(f.dueDate);
        const mes = vencimento.slice(0, 7);
        // Com sinal: fatura com mais créditos que compras é negativa.
        return [mes, { mes, vencimento, total_centavos: Math.round(f.totalAmount! * 100) }] as const;
      })
      // A fatura aberta ainda muda: só vale depois do fechamento.
      .filter(([mes]) => faturaComVencimentoEm(mes, regra).fechamento < hoje()),
  );
  const fechadas = [...porMes.values()];
  if (!fechadas.length) return;
  const agora = new Date().toISOString();
  const { error } = await supabase.from("faturas_banco").upsert(
    fechadas.map((f) => ({ ...f, mes: `${f.mes}-01`, user_id: userId, cartao_id: cartao.id, atualizado_em: agora })),
    { onConflict: "cartao_id,mes" },
  );
  // Tabela ainda não criada (migração pendente): a importação segue sem a conferência.
  if (error && (error.code === "PGRST205" || error.code === "42P01")) return;
  if (error) throw new Error(`Faturas do banco: ${error.message}`);

  const conferir = fechadas.filter((f) => f.mes >= AJUSTE_DESDE);
  if (!conferir.length) return;
  const lancados = await buscarTudo<LancDaFatura>((de, ate) =>
    supabase
      .from("lancamentos")
      .select("pluggy_transaction_id, valor_centavos, vencimento_fatura, fatura_manual")
      .in("cartao_id", grupo)
      .gte("vencimento_fatura", `${AJUSTE_DESDE}-01`)
      .order("id")
      .range(de, ate),
  );
  const mesNoBanco = new Map(linhas.map((l) => [l.pluggy_transaction_id, l.vencimento_fatura?.slice(0, 7) ?? null]));
  const dif = diferencas(conferir, lancados, mesNoBanco);
  const zeradas = conferir.filter((f) => !dif.get(f.mes)).map((f) => idDaDiferenca(cartao.id, f.mes));
  const ajustes = conferir
    .filter((f) => dif.get(f.mes))
    .map((f) => ({
      user_id: userId,
      pluggy_transaction_id: idDaDiferenca(cartao.id, f.mes),
      descricao: "Diferença a conferir com o banco",
      valor_centavos: dif.get(f.mes)!,
      data: faturaComVencimentoEm(f.mes, regra).fechamento,
      tipo: dif.get(f.mes)! > 0 ? "estorno" : "normal",
      cartao_id: cartao.id,
      fatura_do_banco: true,
      vencimento_fatura: f.vencimento,
    }));
  if (zeradas.length) {
    const { error: e } = await supabase.from("lancamentos").delete().in("pluggy_transaction_id", zeradas);
    if (e) throw new Error(`Diferença da fatura: ${e.message}`);
  }
  if (ajustes.length) {
    const { error: e } = await supabase.from("lancamentos").upsert(ajustes, { onConflict: "user_id,pluggy_transaction_id" });
    if (e) throw new Error(`Diferença da fatura: ${e.message}`);
  }
}

/** Grava os investimentos da conexão e apaga os que o banco não lista mais. */
async function sincronizarInvestimentos(supabase: SupabaseClient, userId: string, conexao: Conexao, banco: string | null) {
  const lista = await buscarInvestimentos(conexao.pluggy_item_id);
  const agora = new Date().toISOString();
  const linhas = lista.map((i) => ({
    user_id: userId,
    conexao_id: conexao.id,
    pluggy_investment_id: i.id,
    nome: i.name?.trim() || i.subtype || i.type,
    tipo: i.type,
    subtipo: i.subtype ?? null,
    instituicao: banco,
    saldo_centavos: centavos(i.balance ?? 0),
    vencimento: i.dueDate ? dataLocal(i.dueDate) : null,
    situacao: i.status ?? null,
    atualizado_em: agora,
  }));
  if (linhas.length) {
    const { error } = await supabase.from("investimentos").upsert(linhas, { onConflict: "user_id,pluggy_investment_id" });
    if (error) throw new Error(error.message);
  }
  const ids = new Set(lista.map((i) => i.id));
  const { data: atuais, error } = await supabase
    .from("investimentos")
    .select("id, pluggy_investment_id")
    .eq("conexao_id", conexao.id);
  if (error) throw new Error(error.message);
  const sumiram = (atuais ?? []).filter((a) => !ids.has(a.pluggy_investment_id)).map((a) => a.id);
  if (sumiram.length) await supabase.from("investimentos").delete().in("id", sumiram);
}

async function cartoesParaPagamento(
  supabase: SupabaseClient,
  faturasDoBanco: Map<string, { vencimento: string; centavos: number }[]>,
): Promise<CartaoParaPagamento[]> {
  const [{ data: cartoes }, { data: faturas }] = await Promise.all([
    supabase.from("cartoes").select("id, nome, conexao_id, titular_id, pluggy_account_id"),
    supabase.from("faturas").select("cartao_id, titular_id, vencimento, total_centavos"),
  ]);
  // Cartões de outras conexões: valores das faturas informados pelo banco (o total no app pode
  // diferir em centavos/ajustes, e o pagamento bate com o do banco).
  for (const c of cartoes ?? []) {
    if (c.titular_id || !c.pluggy_account_id || faturasDoBanco.has(c.id)) continue;
    const doBanco = await buscarFaturas(c.pluggy_account_id).catch(() => []);
    faturasDoBanco.set(
      c.id,
      doBanco.map((f) => ({ vencimento: dataLocal(f.dueDate), centavos: centavos(f.totalAmount ?? 0) })),
    );
  }
  // Adicional não recebe pagamento: a fatura do banco é a do titular (com os adicionais).
  return (cartoes ?? []).filter((c) => !c.titular_id).map((c) => {
    // Valor de cada fatura: o informado pelo banco; senão o total das compras no app (negativo -> a pagar).
    const valores = new Map<string, number>();
    for (const f of (faturas ?? []).filter((f) => f.cartao_id === c.id || f.titular_id === c.id)) {
      const v = f.vencimento as string;
      valores.set(v, (valores.get(v) ?? 0) - Number(f.total_centavos));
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

/** Preenche a categoria (categoria -> ids) só onde ainda não há uma: a escolha do dono não muda. */
async function preencherCategorias(supabase: SupabaseClient, porCategoria: Map<string, string[]>) {
  for (const [categoria, ids] of porCategoria) {
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await supabase
        .from("lancamentos")
        .update({ categoria_id: categoria })
        .in("id", ids.slice(i, i + 100))
        .is("categoria_id", null);
      if (error) throw new Error(`Herdando categorias: ${error.message}`);
    }
  }
}

/**
 * Parcela nova sem categoria herda a categoria das outras parcelas da mesma compra; se o
 * `compra_id` não as liga, a da mesma série no cartão.
 */
async function herdarCategorias(supabase: SupabaseClient, compras: string[], cartoes: string[]) {
  for (let i = 0; i < compras.length; i += 200) {
    const { data, error } = await supabase
      .from("lancamentos")
      .select("id, compra_id, categoria_id, parcela_numero")
      .in("compra_id", compras.slice(i, i + 200));
    if (error) throw new Error(`Herdando categorias: ${error.message}`);
    await preencherCategorias(supabase, categoriasHerdadas(data ?? []));
  }
  if (!compras.length || !cartoes.length) return;
  const parcelas = await buscarTudo<ParcelaConhecida>((de, ate) =>
    supabase
      .from("lancamentos")
      .select("id, compra_id, cartao_id, descricao, data, parcela_numero, parcela_total, valor_centavos, vencimento_fatura, categoria_id")
      .in("cartao_id", cartoes)
      .not("compra_id", "is", null)
      .order("id")
      .range(de, ate),
  );
  await preencherCategorias(supabase, categoriasDaSerie(parcelas));
}

/**
 * Lançamento novo que repete um já classificado (salário, aluguel, condomínio…) recebe a mesma
 * categoria. Só receitas e despesas fixas; os que já estavam no app não mudam.
 */
async function reconhecerRecorrentes(supabase: SupabaseClient, novos: string[]) {
  if (!novos.length) return;
  const { data: cats, error } = await supabase.from("categorias").select("id, tipo, fixa");
  if (error) throw new Error(`Reconhecendo categorias: ${error.message}`);
  const alvo = (cats ?? []).filter((c) => c.tipo === "receita" || c.fixa).map((c) => c.id as string);
  if (!alvo.length) return;
  type Linha = { id: string; descricao: string; valor_centavos: number; data: string };
  const colunas = "id, descricao, valor_centavos, data, categoria_id";
  const historico = await buscarTudo<Linha & { categoria_id: string }>((de, ate) =>
    supabase.from("lancamentos").select(colunas).in("categoria_id", alvo).is("compra_id", null).order("id").range(de, ate),
  );
  if (!historico.length) return;
  for (let i = 0; i < novos.length; i += 100) {
    const { data, error: e } = await supabase
      .from("lancamentos")
      .select(colunas)
      .in("pluggy_transaction_id", novos.slice(i, i + 100))
      .is("categoria_id", null)
      .is("compra_id", null)
      .eq("tipo", "normal");
    if (e) throw new Error(`Reconhecendo categorias: ${e.message}`);
    for (const [categoria, ids] of categoriasRecorrentes((data ?? []) as Linha[], historico)) {
      const { error: eu } = await supabase.from("lancamentos").update({ categoria_id: categoria }).in("id", ids).is("categoria_id", null);
      if (eu) throw new Error(`Reconhecendo categorias: ${eu.message}`);
    }
  }
}

/**
 * Grava as linhas importadas de uma conta/cartão: insere ou atualiza pelo ID do Pluggy e
 * apaga as importadas que o banco não lista mais. Compra movida à mão mantém a fatura escolhida.
 */
async function salvar(
  supabase: SupabaseClient,
  userId: string,
  onde: { conta_id: string } | { cartao_id: string[] },
  linhas: LinhaImportada[],
): Promise<{ gravados: number; removidos: number }> {
  const [coluna, valor] = Object.entries(onde)[0];
  // Em páginas: o Supabase devolve no máximo 1000 linhas por consulta.
  const existentes = await buscarTudo<{
    id: string;
    pluggy_transaction_id: string;
    fatura_manual: boolean;
    compra_id: string | null;
    descricao: string;
    valor_centavos: number;
    data: string;
    parcela_numero: number | null;
    categoria_id: string | null;
  }>((de, ate) =>
    supabase
      .from("lancamentos")
      .select("id, pluggy_transaction_id, fatura_manual, compra_id, descricao, valor_centavos, data, parcela_numero, categoria_id")
      .in(coluna, Array.isArray(valor) ? valor : [valor])
      .not("pluggy_transaction_id", "is", null)
      .order("id")
      .range(de, ate),
  );

  // Parcelas que mudam de compra_id (ex.: série que passou para um cartão adicional): antes,
  // um id provisório único, para a gravação em lotes não esbarrar em (compra_id, parcela_numero)
  // de linhas que ainda não foram atualizadas. Vale também para a parcela que o banco não lista
  // mais: se ele só trocou o id dela, a nova chega com a mesma compra e o mesmo número.
  const novaCompra = new Map(linhas.map((l) => [l.pluggy_transaction_id, l.compra_id ?? null]));
  const trocam = existentes.filter(
    (e) => e.compra_id && novaCompra.get(e.pluggy_transaction_id) !== e.compra_id,
  );
  for (let i = 0; i < trocam.length; i += 20) {
    const res = await Promise.all(
      trocam
        .slice(i, i + 20)
        .map((e) => supabase.from("lancamentos").update({ compra_id: crypto.randomUUID() }).eq("id", e.id)),
    );
    const falha = res.find((r) => r.error)?.error;
    if (falha) throw new Error(`Preparando parcelas: ${falha.message}`);
  }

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

  const jaEstavam = new Set(existentes.map((e) => e.pluggy_transaction_id));
  const atuais = new Set(linhas.map((l) => l.pluggy_transaction_id));
  const sumiram = existentes.filter((e) => !atuais.has(e.pluggy_transaction_id) && !ehDiferenca(e.pluggy_transaction_id));

  // Antes de apagar o que sumiu: se o banco só trocou o id, a categoria passa para o novo.
  const classificados = sumiram.filter((e) => e.categoria_id);
  const chegaram = classificados.length ? linhas.filter((l) => !jaEstavam.has(l.pluggy_transaction_id)) : [];
  const novos: typeof classificados = [];
  for (let i = 0; i < chegaram.length; i += 100) {
    const { data, error: e } = await supabase
      .from("lancamentos")
      .select("id, pluggy_transaction_id, fatura_manual, compra_id, descricao, valor_centavos, data, parcela_numero, categoria_id")
      .in("pluggy_transaction_id", chegaram.slice(i, i + 100).map((l) => l.pluggy_transaction_id));
    if (e) throw new Error(`Lançamentos com id novo: ${e.message}`);
    novos.push(...(data ?? []));
  }
  await preencherCategorias(supabase, categoriasDasSubstituidas(classificados, novos));

  await herdarCategorias(
    supabase,
    [...new Set(linhas.map((l) => l.compra_id).filter((c): c is string => !!c))],
    "cartao_id" in onde ? onde.cartao_id : [],
  );

  await reconhecerRecorrentes(
    supabase,
    linhas.filter((l) => !l.compra_id && !jaEstavam.has(l.pluggy_transaction_id)).map((l) => l.pluggy_transaction_id),
  );

  for (let i = 0; i < sumiram.length; i += LOTE) {
    const { error: e } = await supabase.from("lancamentos").delete().in("id", sumiram.slice(i, i + LOTE).map((s) => s.id));
    if (e) throw new Error(`Removendo lançamentos: ${e.message}`);
  }
  return { gravados: linhas.length, removidos: sumiram.length };
}
