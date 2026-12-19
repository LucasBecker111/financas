import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;

async function idDe(sql: string, params: unknown[] = []): Promise<string> {
  const r = await db.query<{ id: string }>(sql, params);
  return r.rows[0].id;
}

describe("cartão adicional", () => {
  let conta: string;
  let titular: string;
  let adicional: string;
  let cartaoB: string;

  before(async () => {
    db = await criarBanco();
    await comoUsuario(db, USUARIO_A, async () => {
      conta = await idDe(`insert into contas (nome) values ('Santander') returning id`);
      titular = await idDe(
        `insert into cartoes (nome, dia_fechamento, dia_vencimento, conta_pagamento_id) values ('Caixa', 25, 5, $1) returning id`,
        [conta],
      );
      adicional = await idDe(
        `insert into cartoes (nome, dia_fechamento, dia_vencimento, titular_id, final) values ('Deborah', 1, 10, $1, '9622') returning id`,
        [titular],
      );
    });
    await comoUsuario(db, USUARIO_B, async () => {
      cartaoB = await idDe(`insert into cartoes (nome, dia_fechamento, dia_vencimento) values ('Do B', 1, 10) returning id`);
    });
  });

  it("copia dias e conta de pagamento do titular", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      const r = await db.query<{ dia_fechamento: number; dia_vencimento: number; conta_pagamento_id: string }>(
        `select dia_fechamento, dia_vencimento, conta_pagamento_id from cartoes where id = $1`,
        [adicional],
      );
      assert.deepEqual(r.rows[0], { dia_fechamento: 25, dia_vencimento: 5, conta_pagamento_id: conta });
      // Mesmo tentando mudar direto, continua igual ao titular.
      await db.query(`update cartoes set dia_fechamento = 3 where id = $1`, [adicional]);
      const r2 = await db.query<{ dia_fechamento: number }>(`select dia_fechamento from cartoes where id = $1`, [adicional]);
      assert.equal(r2.rows[0].dia_fechamento, 25);
    });
  });

  it("mudou o titular: o adicional acompanha e as faturas dele são recalculadas", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await db.query(
        `insert into lancamentos (descricao, valor_centavos, data, cartao_id) values ('Farmácia', -5000, '2026-12-26', $1)`,
        [adicional],
      );
      let v = await db.query<{ vencimento_fatura: string }>(
        `select vencimento_fatura::text from lancamentos where cartao_id = $1`,
        [adicional],
      );
      assert.equal(v.rows[0].vencimento_fatura, "2027-02-05");
      await db.query(`update cartoes set dia_fechamento = 28 where id = $1`, [titular]);
      const r = await db.query<{ dia_fechamento: number }>(`select dia_fechamento from cartoes where id = $1`, [adicional]);
      assert.equal(r.rows[0].dia_fechamento, 28);
      v = await db.query(`select vencimento_fatura::text from lancamentos where cartao_id = $1`, [adicional]);
      assert.equal(v.rows[0].vencimento_fatura, "2027-01-05");
      await db.query(`update cartoes set dia_fechamento = 25 where id = $1`, [titular]);
    });
  });

  it("adicional precisa de final de 4 dígitos, único por titular, e só um nível", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await assert.rejects(
        db.query(`insert into cartoes (nome, dia_fechamento, dia_vencimento, titular_id) values ('X', 1, 10, $1)`, [titular]),
      );
      await assert.rejects(
        db.query(`insert into cartoes (nome, dia_fechamento, dia_vencimento, titular_id, final) values ('X', 1, 10, $1, '96')`, [titular]),
      );
      await assert.rejects(
        db.query(`insert into cartoes (nome, dia_fechamento, dia_vencimento, titular_id, final) values ('X', 1, 10, $1, '9622')`, [titular]),
      );
      await assert.rejects(
        db.query(`insert into cartoes (nome, dia_fechamento, dia_vencimento, titular_id, final) values ('X', 1, 10, $1, '1111')`, [adicional]),
        /já é um cartão adicional/,
      );
      await assert.rejects(db.query(`update cartoes set titular_id = $1, final = '2222' where id = $2`, [adicional, titular]));
    });
  });

  it("não dá para ligar ao cartão de outro usuário", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await assert.rejects(
        db.query(`insert into cartoes (nome, dia_fechamento, dia_vencimento, titular_id, final) values ('Y', 1, 10, $1, '3333')`, [cartaoB]),
      );
    });
  });

  it("a visão de faturas informa o titular", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      const r = await db.query<{ cartao_id: string; titular_id: string | null }>(
        `select cartao_id, titular_id from faturas where cartao_id = $1`,
        [adicional],
      );
      assert.equal(r.rows[0].titular_id, titular);
    });
  });
});
