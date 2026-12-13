import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;
const q = <T>(sql: string, params: unknown[] = [], usuario = USUARIO_A) =>
  comoUsuario(db, usuario, async () => (await db.query<T>(sql, params)).rows);

describe("migração do Pluggy", () => {
  let cartao: string;

  before(async () => {
    db = await criarBanco();
    await q(`insert into conexoes (pluggy_item_id, nome) values ('item-1', 'Nubank')`);
    [{ id: cartao }] = await q<{ id: string }>(
      `insert into cartoes (nome, dia_fechamento, dia_vencimento, pluggy_account_id)
       values ('Nubank', 25, 5, 'acc-1') returning id`,
    );
  });

  const fatura = async (pid: string) =>
    (
      await q<{ v: string; m: string }>(
        `select to_char(vencimento_fatura, 'YYYY-MM-DD') as v, to_char(mes_caixa, 'YYYY-MM-DD') as m
           from lancamentos where pluggy_transaction_id = $1`,
        [pid],
      )
    )[0];

  it("fatura informada pelo banco vale sobre o cálculo e sobrevive à mudança de dias", async () => {
    // Pelo cálculo, compra em 10/12 cairia na fatura de 05/01; o banco diz fevereiro.
    await q(
      `insert into lancamentos (descricao, valor_centavos, data, cartao_id, pluggy_transaction_id,
                                fatura_do_banco, vencimento_fatura)
       values ('Loja', -1000, '2026-12-10', $1, 'tx-banco', true, '2027-02-01')`,
      [cartao],
    );
    assert.deepEqual(await fatura("tx-banco"), { v: "2027-02-05", m: "2027-02-01" });

    await q(`update cartoes set dia_fechamento = 20, dia_vencimento = 10 where id = $1`, [cartao]);
    assert.deepEqual(await fatura("tx-banco"), { v: "2027-02-10", m: "2027-02-01" });
    await q(`update cartoes set dia_fechamento = 25, dia_vencimento = 5 where id = $1`, [cartao]);
  });

  it("fatura do banco sem vencimento é recusada", async () => {
    await assert.rejects(
      q(
        `insert into lancamentos (descricao, valor_centavos, data, cartao_id, fatura_do_banco)
         values ('x', -100, '2026-12-10', $1, true)`,
        [cartao],
      ),
      /Informe a fatura/,
    );
  });

  it("o mesmo lançamento do Pluggy não entra duas vezes", async () => {
    await assert.rejects(
      q(
        `insert into lancamentos (descricao, valor_centavos, data, cartao_id, pluggy_transaction_id)
         values ('Loja', -1000, '2026-12-10', $1, 'tx-banco')`,
        [cartao],
      ),
      /lancamentos_pluggy_unico/,
    );
  });

  it("outro usuário pode ter o mesmo id do Pluggy e não vê a conexão do primeiro", async () => {
    const conexoesB = await q(`select * from conexoes`, [], USUARIO_B);
    assert.equal(conexoesB.length, 0);
    await q(`insert into conexoes (pluggy_item_id) values ('item-1')`, [], USUARIO_B);
  });

  it("em conta, fatura_do_banco é sempre falso", async () => {
    const [{ id: conta }] = await q<{ id: string }>(`insert into contas (nome) values ('Itaú') returning id`);
    const [l] = await q<{ fatura_do_banco: boolean }>(
      `insert into lancamentos (descricao, valor_centavos, data, conta_id, fatura_do_banco)
       values ('Padaria', -500, '2026-12-10', $1, true) returning fatura_do_banco`,
      [conta],
    );
    assert.equal(l.fatura_do_banco, false);
  });
});
