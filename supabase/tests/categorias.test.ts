import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, comoVisitante, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;

async function idDe(sql: string, params: unknown[] = []): Promise<string> {
  const r = await db.query<{ id: string }>(sql, params);
  return r.rows[0].id;
}

describe("categorias e orçamentos", () => {
  let moradia: string;
  let aluguel: string;
  let contaA: string;
  let categoriaB: string;

  before(async () => {
    db = await criarBanco();
    await comoUsuario(db, USUARIO_A, async () => {
      contaA = await idDe(`insert into contas (nome) values ('Itaú') returning id`);
      moradia = await idDe(`insert into categorias (nome, tipo) values ('Moradia', 'despesa') returning id`);
      aluguel = await idDe(
        `insert into categorias (nome, tipo, grupo_id) values ('Aluguel', 'despesa', $1) returning id`,
        [moradia],
      );
    });
    await comoUsuario(db, USUARIO_B, async () => {
      categoriaB = await idDe(`insert into categorias (nome, tipo) values ('Do B', 'despesa') returning id`);
    });
  });

  it("só dois níveis: subcategoria não tem subcategoria", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await assert.rejects(
        db.query(`insert into categorias (nome, tipo, grupo_id) values ('X', 'despesa', $1)`, [aluguel]),
        /dois níveis/,
      );
    });
  });

  it("subcategoria tem o mesmo tipo do grupo", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await assert.rejects(
        db.query(`insert into categorias (nome, tipo, grupo_id) values ('Bônus', 'receita', $1)`, [moradia]),
        /mesmo tipo/,
      );
      await assert.rejects(db.query(`update categorias set tipo = 'receita' where id = $1`, [moradia]), /subcategorias/);
    });
  });

  it("grupo com subcategorias não vira subcategoria", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      const saude = await idDe(`insert into categorias (nome, tipo) values ('Saúde', 'despesa') returning id`);
      await assert.rejects(db.query(`update categorias set grupo_id = $1 where id = $2`, [saude, moradia]), /não pode virar/);
    });
  });

  it("o nome se repete só em grupos diferentes", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      const saude = await idDe(`select id from categorias where nome = 'Saúde'`);
      await db.query(`insert into categorias (nome, tipo, grupo_id) values ('Outros', 'despesa', $1)`, [moradia]);
      await db.query(`insert into categorias (nome, tipo, grupo_id) values ('Outros', 'despesa', $1)`, [saude]);
      await assert.rejects(
        db.query(`insert into categorias (nome, tipo, grupo_id) values (' outros ', 'despesa', $1)`, [moradia]),
        /categorias_nome_unico/,
      );
    });
  });

  it("não dá para usar como grupo a categoria de outro usuário", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await assert.rejects(
        db.query(`insert into categorias (nome, tipo, grupo_id) values ('Y', 'despesa', $1)`, [categoriaB]),
      );
    });
  });

  it("apagar a categoria mantém o lançamento, sem categoria", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      const luz = await idDe(
        `insert into categorias (nome, tipo, grupo_id) values ('Luz', 'despesa', $1) returning id`,
        [moradia],
      );
      const lanc = await idDe(
        `insert into lancamentos (descricao, valor_centavos, data, mes_caixa, conta_id, categoria_id)
         values ('Enel', -15000, '2026-12-10', '2026-12-01', $1, $2) returning id`,
        [contaA, luz],
      );
      await db.query(`delete from categorias where id = $1`, [luz]);
      const r = await db.query<{ categoria_id: string | null }>(`select categoria_id from lancamentos where id = $1`, [lanc]);
      assert.equal(r.rows[0].categoria_id, null);
    });
  });

  it("orçamento: um valor por categoria e mês, no dia 1, nunca negativo", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await db.query(`insert into orcamentos (categoria_id, mes, valor_centavos) values ($1, '2027-01-01', 300000)`, [aluguel]);
      await assert.rejects(
        db.query(`insert into orcamentos (categoria_id, mes, valor_centavos) values ($1, '2027-01-01', 1)`, [aluguel]),
        /duplicate key/,
      );
      await assert.rejects(
        db.query(`insert into orcamentos (categoria_id, mes, valor_centavos) values ($1, '2027-02-15', 1)`, [aluguel]),
      );
      await assert.rejects(
        db.query(`insert into orcamentos (categoria_id, mes, valor_centavos) values ($1, '2027-02-01', -1)`, [aluguel]),
      );
    });
  });

  it("orçamento: cada usuário só vê e usa o que é seu", async () => {
    const doB = await comoUsuario(db, USUARIO_B, () => db.query(`select * from orcamentos`));
    assert.equal(doB.rows.length, 0);
    await comoUsuario(db, USUARIO_B, async () => {
      await assert.rejects(
        db.query(`insert into orcamentos (categoria_id, mes, valor_centavos) values ($1, '2027-01-01', 1)`, [aluguel]),
      );
    });
    await comoVisitante(db, async () => {
      await assert.rejects(db.query(`select * from orcamentos`), /permission denied/);
    });
  });

  it("forma de pagamento: cartão, conta ou vazio (automático)", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await db.query(`update categorias set pagamento = 'conta' where id = $1`, [aluguel]);
      await db.query(`update categorias set pagamento = null where id = $1`, [aluguel]);
      await assert.rejects(db.query(`update categorias set pagamento = 'pix' where id = $1`, [aluguel]));
    });
  });

  it("categoria nasce variável e pode virar fixa", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      const r = await db.query<{ fixa: boolean }>(`select fixa from categorias where id = $1`, [aluguel]);
      assert.equal(r.rows[0].fixa, false);
      await db.query(`update categorias set fixa = true where id = $1`, [aluguel]);
      await assert.rejects(db.query(`update categorias set fixa = null where id = $1`, [aluguel]));
    });
  });

  it("meta: uma por mês, no dia 1, nunca negativa, só do dono", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await db.query(`insert into metas (mes, economia_centavos) values ('2027-01-01', 500000)`);
      await assert.rejects(db.query(`insert into metas (mes, economia_centavos) values ('2027-01-01', 1)`), /duplicate key/);
      await assert.rejects(db.query(`insert into metas (mes, economia_centavos) values ('2027-02-10', 1)`));
      await assert.rejects(db.query(`insert into metas (mes, economia_centavos) values ('2027-02-01', -1)`));
    });
    const doB = await comoUsuario(db, USUARIO_B, () => db.query(`select * from metas`));
    assert.equal(doB.rows.length, 0);
    await comoVisitante(db, async () => {
      await assert.rejects(db.query(`select * from metas`), /permission denied/);
    });
  });

  it("conta única: começa desmarcada e só o dono muda", async () => {
    const ler = () =>
      comoUsuario(db, USUARIO_A, () => db.query<{ conta_unica: boolean }>(`select conta_unica from categorias where id = $1`, [aluguel]));
    assert.equal((await ler()).rows[0].conta_unica, false);
    await comoUsuario(db, USUARIO_B, () => db.query(`update categorias set conta_unica = true where id = $1`, [aluguel]));
    assert.equal((await ler()).rows[0].conta_unica, false);
    await comoUsuario(db, USUARIO_A, () => db.query(`update categorias set conta_unica = true where id = $1`, [aluguel]));
    assert.equal((await ler()).rows[0].conta_unica, true);
  });

  it("apagar o grupo apaga subcategorias e orçamentos delas", async () => {
    await comoUsuario(db, USUARIO_A, async () => {
      await db.query(`delete from categorias where id = $1`, [moradia]);
      const r = await db.query(`select 1 from orcamentos where categoria_id = $1`, [aluguel]);
      assert.equal(r.rows.length, 0);
    });
  });
});
