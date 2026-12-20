import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, comoVisitante, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;
const q = <T>(sql: string, params: unknown[] = [], usuario = USUARIO_A) =>
  comoUsuario(db, usuario, async () => (await db.query<T>(sql, params)).rows);

describe("patrimônio: investimentos, bens e histórico", () => {
  let conexao: string;

  before(async () => {
    db = await criarBanco();
    [{ id: conexao }] = await q<{ id: string }>(`insert into conexoes (pluggy_item_id, nome) values ('item-1', 'XP') returning id`);
  });

  it("investimento do Pluggy é único por usuário e id do Pluggy", async () => {
    await q(
      `insert into investimentos (conexao_id, pluggy_investment_id, nome, tipo, saldo_centavos)
       values ($1, 'inv-1', 'CDB', 'FIXED_INCOME', 100000)`,
      [conexao],
    );
    await assert.rejects(
      q(`insert into investimentos (pluggy_investment_id, nome, tipo, saldo_centavos) values ('inv-1', 'X', 'ETF', 1)`),
      /duplicate key/,
    );
    // Outro usuário pode ter o mesmo id do Pluggy (são contas diferentes).
    await q(`insert into investimentos (pluggy_investment_id, nome, tipo, saldo_centavos) values ('inv-1', 'X', 'ETF', 1)`, [], USUARIO_B);
  });

  it("remover a conexão mantém o investimento (sem conexão)", async () => {
    await q(`delete from conexoes where id = $1`, [conexao]);
    const [inv] = await q<{ conexao_id: string | null }>(`select conexao_id from investimentos where pluggy_investment_id = 'inv-1'`);
    assert.equal(inv.conexao_id, null);
  });

  it("bem e dívida: valor positivo e tipo válido", async () => {
    await q(`insert into bens (tipo, nome, valor_centavos) values ('bem', 'Apartamento', 50000000)`);
    await q(`insert into bens (tipo, nome, valor_centavos) values ('divida', 'Financiamento', 20000000)`);
    await assert.rejects(q(`insert into bens (tipo, nome, valor_centavos) values ('bem', 'Carro', -1)`), /check/);
    await assert.rejects(q(`insert into bens (tipo, nome, valor_centavos) values ('outro', 'X', 1)`), /check/);
    await assert.rejects(q(`insert into bens (tipo, nome, valor_centavos) values ('bem', '  ', 1)`), /check/);
  });

  it("histórico: uma foto por mês (dia 1)", async () => {
    const foto = `insert into patrimonio_historico
      (mes, contas_centavos, investimentos_centavos, bens_centavos, dividas_centavos, liquido_centavos)
      values ($1, 1, 2, 3, 4, 2)`;
    await q(foto, ["2026-12-01"]);
    await assert.rejects(q(foto, ["2026-12-01"]), /duplicate key/);
    await assert.rejects(q(foto, ["2026-12-15"]), /check/);
  });

  it("segurança por linha: cada um só vê o seu; visitante não vê nada", async () => {
    for (const tabela of ["investimentos", "bens", "patrimonio_historico"]) {
      const doB = await q<{ user_id: string }>(`select user_id from ${tabela}`, [], USUARIO_B);
      assert.ok(doB.every((l) => l.user_id === USUARIO_B), tabela);
      await assert.rejects(
        comoVisitante(db, () => db.query(`select * from ${tabela}`)),
        /permission denied/,
        tabela,
      );
    }
    // B não altera nem apaga o que é de A.
    await q(`update bens set valor_centavos = 0`, [], USUARIO_B);
    await q(`delete from investimentos`, [], USUARIO_B);
    const bensA = await q<{ valor_centavos: number }>(`select valor_centavos from bens order by nome`);
    assert.deepEqual(bensA.map((b) => Number(b.valor_centavos)), [50000000, 20000000]);
    assert.equal((await q(`select 1 from investimentos`)).length, 1);
  });
});
