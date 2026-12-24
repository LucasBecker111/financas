import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, comoVisitante, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;
const q = <T>(sql: string, params: unknown[] = [], usuario = USUARIO_A) =>
  comoUsuario(db, usuario, async () => (await db.query<T>(sql, params)).rows);

describe("faturas informadas pelo banco", () => {
  let cartao: string;
  const inserir = `insert into faturas_banco (cartao_id, mes, vencimento, total_centavos) values ($1, $2, '2027-01-05', 100)`;

  before(async () => {
    db = await criarBanco();
    [{ id: cartao }] = await q<{ id: string }>(
      `insert into cartoes (nome, dia_fechamento, dia_vencimento) values ('Caixa', 25, 5) returning id`,
    );
  });

  it("uma por cartão e mês (dia 1)", async () => {
    await q(inserir, [cartao, "2027-01-01"]);
    await assert.rejects(q(inserir, [cartao, "2027-01-01"]), /duplicate key/);
    await assert.rejects(q(inserir, [cartao, "2027-02-05"]), /check/);
  });

  it("segurança por linha: outro usuário não vê nem grava no cartão alheio; visitante não vê nada", async () => {
    assert.equal((await q(`select 1 from faturas_banco`, [], USUARIO_B)).length, 0);
    await assert.rejects(q(inserir, [cartao, "2027-03-01"], USUARIO_B), /foreign key/);
    await assert.rejects(comoVisitante(db, () => db.query(`select * from faturas_banco`)), /permission denied/);
  });

  it("a linha de diferença entra na fatura do vencimento informado", async () => {
    const [r] = await q<{ v: string; m: string }>(
      `insert into lancamentos (pluggy_transaction_id, descricao, valor_centavos, data, tipo, cartao_id, fatura_do_banco, vencimento_fatura)
       values ('diferenca:x', 'Diferença', -100, '2026-12-25', 'normal', $1, true, '2027-01-05')
       returning vencimento_fatura::text v, mes_caixa::text m`,
      [cartao],
    );
    assert.deepEqual([r.v, r.m], ["2027-01-05", "2027-01-01"]);
  });
});
