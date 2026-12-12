import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, comoVisitante, USUARIO_A, USUARIO_B } from "./banco.ts";

let db: PGlite;

async function idDe(sql: string, params: unknown[] = []): Promise<string> {
  const r = await db.query<{ id: string }>(sql, params);
  return r.rows[0].id;
}

describe("esquema do banco", () => {
  let contaA: string;
  let cartaoA: string;
  let contaB: string;

  before(async () => {
    db = await criarBanco();
    await comoUsuario(db, USUARIO_A, async () => {
      contaA = await idDe(`insert into contas (nome) values ('Itaú') returning id`);
      cartaoA = await idDe(
        `insert into cartoes (nome, dia_fechamento, dia_vencimento) values ('Nubank', 25, 5) returning id`,
      );
    });
    await comoUsuario(db, USUARIO_B, async () => {
      contaB = await idDe(`insert into contas (nome) values ('Conta do B') returning id`);
    });
  });

  describe("segurança por linha", () => {
    it("cada usuário só vê as próprias contas", async () => {
      const nomes = await comoUsuario(db, USUARIO_A, () =>
        db.query<{ nome: string }>(`select nome from contas`),
      );
      assert.deepEqual(nomes.rows.map((r) => r.nome), ["Itaú"]);
    });

    it("não dá para alterar nem apagar linha de outro usuário", async () => {
      await comoUsuario(db, USUARIO_A, async () => {
        const up = await db.query(`update contas set nome = 'hack' where id = $1`, [contaB]);
        const del = await db.query(`delete from contas where id = $1`, [contaB]);
        assert.equal(up.affectedRows, 0);
        assert.equal(del.affectedRows, 0);
      });
    });

    it("não dá para gravar linha em nome de outro usuário", async () => {
      await comoUsuario(db, USUARIO_A, async () => {
        await assert.rejects(
          db.query(`insert into contas (user_id, nome) values ($1, 'x')`, [USUARIO_B]),
          /row-level security/,
        );
      });
    });

    it("não dá para lançar numa conta de outro usuário", async () => {
      await comoUsuario(db, USUARIO_A, async () => {
        await assert.rejects(
          db.query(
            `insert into lancamentos (descricao, valor_centavos, data, mes_caixa, conta_id)
             values ('x', -100, '2026-12-01', '2026-12-01', $1)`,
            [contaB],
          ),
          /foreign key/,
        );
      });
    });

    it("visitante não logado não acessa nada", async () => {
      await comoVisitante(db, async () => {
        await assert.rejects(db.query(`select * from contas`), /permission denied/);
      });
    });

    it("toda tabela do schema public tem user_id e RLS ligada", async () => {
      const r = await db.query<{ tabela: string; rls: boolean; tem_user_id: boolean }>(`
        select c.relname as tabela, c.relrowsecurity as rls,
               exists (select 1 from information_schema.columns col
                       where col.table_schema = 'public' and col.table_name = c.relname
                         and col.column_name = 'user_id') as tem_user_id
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'`);
      assert.ok(r.rows.length > 0);
      for (const t of r.rows) {
        assert.ok(t.rls, `${t.tabela} sem RLS`);
        assert.ok(t.tem_user_id, `${t.tabela} sem user_id`);
      }
    });
  });

  describe("regras dos lançamentos", () => {
    const inserir = (valores: string, params: unknown[]) =>
      comoUsuario(db, USUARIO_A, () =>
        db.query(
          `insert into lancamentos (descricao, valor_centavos, data, mes_caixa, conta_id, cartao_id,
                                    vencimento_fatura, tipo)
           values ${valores}`,
          params,
        ),
      );

    const ultimo = () =>
      comoUsuario(db, USUARIO_A, async () => {
        const r = await db.query<{ mes_caixa: string; vencimento_fatura: string | null }>(
          `select to_char(mes_caixa, 'YYYY-MM-DD') as mes_caixa,
                  to_char(vencimento_fatura, 'YYYY-MM-DD') as vencimento_fatura
             from lancamentos order by created_at desc, id desc limit 1`,
        );
        return r.rows[0];
      });

    it("lançamento em conta conta no mês da própria data (o banco corrige)", async () => {
      await inserir(`('Mercado', -5000, '2026-12-10', '2027-01-01', $1, null, null, 'normal')`, [contaA]);
      assert.deepEqual(await ultimo(), { mes_caixa: "2026-12-01", vencimento_fatura: null });
    });

    it("compra no cartão fica no mês do vencimento da fatura (o banco calcula)", async () => {
      await inserir(`('Livro', -3000, '2026-12-20', '2026-12-01', null, $1, null, 'normal')`, [cartaoA]);
      assert.deepEqual(await ultimo(), { mes_caixa: "2027-01-01", vencimento_fatura: "2027-01-05" });
    });

    it("lançamento não pode estar em conta e cartão ao mesmo tempo", async () => {
      await assert.rejects(
        inserir(`('x', -100, '2026-12-01', '2026-12-01', $1, $2, '2026-12-05', 'normal')`, [contaA, cartaoA]),
        /lancamento_conta_ou_cartao/,
      );
    });

    it("estorno é positivo e no cartão", async () => {
      await inserir(`('Estorno', 3000, '2026-12-21', '2027-01-01', null, $1, '2027-01-05', 'estorno')`, [cartaoA]);
      await assert.rejects(
        inserir(`('Estorno', -3000, '2026-12-21', '2027-01-01', null, $1, '2027-01-05', 'estorno')`, [cartaoA]),
        /estorno_positivo_no_cartao/,
      );
      await assert.rejects(
        inserir(`('Estorno', 3000, '2026-12-21', '2026-12-01', $1, null, null, 'estorno')`, [contaA]),
        /estorno_positivo_no_cartao/,
      );
    });
  });
});
