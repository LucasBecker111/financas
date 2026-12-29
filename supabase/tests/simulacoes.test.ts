import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, comoVisitante, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;
const q = <T>(sql: string, params: unknown[] = [], usuario = USUARIO_A) =>
  comoUsuario(db, usuario, async () => (await db.query<T>(sql, params)).rows);

describe("simulações do planejamento", () => {
  let categoria: string;
  before(async () => {
    db = await criarBanco();
    [{ id: categoria }] = await q<{ id: string }>(`insert into categorias (nome, tipo) values ('Mercado', 'despesa') returning id`);
  });

  it("aceita cada tipo com os campos certos", async () => {
    await q(`insert into simulacoes (nome, tipo, forma, valor_centavos, mes_inicio) values ('Sofá', 'gasto', 'unica', 400000, '2027-05-01')`);
    await q(`insert into simulacoes (nome, tipo, forma, valor_centavos, parcelas, mes_inicio) values ('Viagem', 'gasto', 'parcelada', 1200000, 4, '2027-08-01')`);
    await q(`insert into simulacoes (nome, tipo, forma, valor_centavos, mes_inicio, mes_fim) values ('Aluguel', 'receita', 'mensal', 10000, '2027-02-01', '2027-12-01')`);
    await q(`insert into simulacoes (nome, tipo, categoria_id, valor_centavos, mes_inicio, mes_fim) values ('Mercado', 'ajuste', $1, -20000, '2027-03-01', '2027-12-01')`, [categoria]);
    await q(`insert into simulacoes (nome, tipo, categoria_id, percentual, mes_inicio, mes_fim) values ('Mercado', 'ajuste', $1, 10, '2027-03-01', '2027-12-01')`, [categoria]);
    await q(`insert into simulacoes (nome, tipo, categoria_id, mes_inicio, mes_fim) values ('Mercado', 'corte', $1, '2027-03-01', '2027-12-01')`, [categoria]);
  });

  it("novo valor por mês: positivo, com período e sem percentual", async () => {
    const novo = (valores: string) =>
      q(`insert into simulacoes (nome, tipo, valor_centavos, percentual, mes_inicio, mes_fim) values ${valores} returning id`);
    const [{ id }] = (await novo(`('Aluguel', 'valor', 450000, null, '2027-03-01', '2027-12-01')`)) as { id: string }[];
    await q(`delete from simulacoes where id = $1`, [id]);
    for (const v of [
      `('X', 'valor', 0, null, '2027-03-01', '2027-12-01')`,
      `('X', 'valor', -100, null, '2027-03-01', '2027-12-01')`,
      `('X', 'valor', null, 10, '2027-03-01', '2027-12-01')`,
      `('X', 'valor', 100, null, '2027-03-01', null)`,
    ]) await assert.rejects(novo(v), /check/, v);
  });

  it("barra combinações sem sentido", async () => {
    const ruins = [
      `('X', 'gasto', 'unica', 0, null, null, '2027-05-01', null)`,
      `('X', 'gasto', 'unica', null, null, null, '2027-05-01', null)`,
      `('X', 'gasto', 'parcelada', 100, null, null, '2027-05-01', null)`,
      `('X', 'gasto', 'mensal', 100, null, null, '2027-05-01', null)`,
      `('X', 'gasto', null, 100, null, null, '2027-05-01', null)`,
      `('X', 'ajuste', null, 100, 10, null, '2027-05-01', '2027-06-01')`,
      `('X', 'ajuste', null, null, null, null, '2027-05-01', '2027-06-01')`,
      `('X', 'corte', null, 100, null, null, '2027-05-01', '2027-06-01')`,
      `('X', 'corte', null, null, null, null, '2027-05-01', '2027-04-01')`,
      `('X', 'corte', null, null, null, null, '2027-05-10', '2027-06-01')`,
      `(' ', 'gasto', 'unica', 100, null, null, '2027-05-01', null)`,
    ];
    for (const v of ruins) {
      await assert.rejects(
        q(`insert into simulacoes (nome, tipo, forma, valor_centavos, percentual, parcelas, mes_inicio, mes_fim) values ${v}`),
        /check/,
        v,
      );
    }
  });

  it("segurança por linha: cada um só vê e altera as suas; visitante não vê nada", async () => {
    assert.equal((await q(`select 1 from simulacoes`, [], USUARIO_B)).length, 0);
    await q(`update simulacoes set ativa = false`, [], USUARIO_B);
    await q(`delete from simulacoes`, [], USUARIO_B);
    assert.equal((await q(`select 1 from simulacoes where ativa`)).length, 6);
    // Nem usa categoria de outro, nem grava em nome dele.
    await assert.rejects(
      q(`insert into simulacoes (nome, tipo, categoria_id, mes_inicio, mes_fim) values ('X', 'corte', $1, '2027-03-01', '2027-12-01')`, [categoria], USUARIO_B),
      /foreign key/,
    );
    await assert.rejects(
      q(`insert into simulacoes (user_id, nome, tipo, forma, valor_centavos, mes_inicio) values ($1, 'X', 'gasto', 'unica', 1, '2027-03-01')`, [USUARIO_A], USUARIO_B),
      /row-level security/,
    );
    await assert.rejects(comoVisitante(db, () => db.query(`select * from simulacoes`)), /permission denied/);
  });

  it("apagar a categoria mantém a simulação, sem categoria", async () => {
    await q(`delete from categorias where id = $1`, [categoria]);
    const linhas = await q<{ categoria_id: string | null }>(`select categoria_id from simulacoes`);
    assert.equal(linhas.length, 6);
    assert.ok(linhas.every((l) => l.categoria_id === null));
  });
});
