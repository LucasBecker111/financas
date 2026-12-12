import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import type { PGlite } from "@electric-sql/pglite";
import { criarBanco, comoUsuario, USUARIO_A, USUARIO_B } from "./banco.ts";
import { parcelar } from "../../src/lib/fatura.ts";

let db: PGlite;

before(async () => {
  db = await criarBanco();
});

function diasEntre(inicio: string, fim: string): string[] {
  const dias: string[] = [];
  for (let d = new Date(`${inicio}T00:00:00Z`); d <= new Date(`${fim}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    dias.push(d.toISOString().slice(0, 10));
  }
  return dias;
}

describe("função SQL vencimento_fatura = src/lib/fatura.ts", () => {
  const cartoes = [
    [25, 5], [5, 15], [1, 10], [10, 1], [28, 28], [30, 31], [31, 10], [15, 15], [31, 31],
  ] as const;

  for (const [fech, venc] of cartoes) {
    it(`fechamento ${fech}, vencimento ${venc}: todos os dias de 2026-2027, parcelas 1 a 3`, async () => {
      const dias = diasEntre("2026-01-01", "2027-12-31");
      const r = await db.query<{ data: string; p: number; v: string }>(
        `select to_char(d, 'YYYY-MM-DD') as data, p,
                to_char(public.vencimento_fatura(d, $1, $2, p), 'YYYY-MM-DD') as v
           from unnest($3::date[]) d cross join generate_series(1, 3) p`,
        [fech, venc, dias],
      );
      const cartao = { diaFechamento: fech, diaVencimento: venc };
      for (const linha of r.rows) {
        const esperado = parcelar(-300, 3, linha.data, cartao)[linha.p - 1].vencimento;
        assert.equal(linha.v, esperado, `compra ${linha.data}, parcela ${linha.p}`);
      }
    });
  }
});

describe("fatura e pagamento no banco", () => {
  let conta: string;
  let cartao: string;

  const q = <T>(sql: string, params: unknown[] = []) =>
    comoUsuario(db, USUARIO_A, async () => (await db.query<T>(sql, params)).rows);

  before(async () => {
    [{ id: conta }] = await q<{ id: string }>(`insert into contas (nome) values ('Itaú') returning id`);
    [{ id: cartao }] = await q<{ id: string }>(
      `insert into cartoes (nome, dia_fechamento, dia_vencimento) values ('Nubank', 25, 5) returning id`,
    );
  });

  const faturaDe = async (descricao: string) =>
    (
      await q<{ v: string; m: string }>(
        `select to_char(vencimento_fatura, 'YYYY-MM-DD') as v, to_char(mes_caixa, 'YYYY-MM-DD') as m
           from lancamentos where descricao = $1 order by parcela_numero nulls first`,
        [descricao],
      )
    ).map((r) => `${r.v}|${r.m}`);

  it("compra parcelada: uma parcela por fatura, calculada pelo banco", async () => {
    await q(
      `insert into lancamentos (descricao, valor_centavos, data, cartao_id, compra_id, parcela_numero, parcela_total)
       select 'TV', -10000, '2026-12-26', $1, '11111111-1111-1111-1111-111111111111', n, 3
         from generate_series(1, 3) n`,
      [cartao],
    );
    assert.deepEqual(await faturaDe("TV"), [
      "2027-02-05|2027-02-01",
      "2027-03-05|2027-03-01",
      "2027-04-05|2027-04-01",
    ]);
  });

  it("compra movida à mão fica na fatura escolhida", async () => {
    await q(
      `insert into lancamentos (descricao, valor_centavos, data, cartao_id, fatura_manual, vencimento_fatura)
       values ('Movida', -500, '2026-12-10', $1, true, '2027-03-01')`,
      [cartao],
    );
    assert.deepEqual(await faturaDe("Movida"), ["2027-03-05|2027-03-01"]);
  });

  it("mudar o fechamento do cartão recalcula as faturas, menos as movidas à mão", async () => {
    await q(
      `insert into lancamentos (descricao, valor_centavos, data, cartao_id) values ('Café', -1000, '2026-12-20', $1)`,
      [cartao],
    );
    assert.deepEqual(await faturaDe("Café"), ["2027-01-05|2027-01-01"]);

    // Fechamento passa do dia 25 para o dia 15, vencimento do dia 5 para o 10.
    await q(`update cartoes set dia_fechamento = 15, dia_vencimento = 10 where id = $1`, [cartao]);

    assert.deepEqual(await faturaDe("Café"), ["2027-02-10|2027-02-01"]);
    assert.deepEqual(await faturaDe("Movida"), ["2027-03-10|2027-03-01"]);
    assert.deepEqual(await faturaDe("TV"), [
      "2027-02-10|2027-02-01",
      "2027-03-10|2027-03-01",
      "2027-04-10|2027-04-01",
    ]);

    await q(`update cartoes set dia_fechamento = 25, dia_vencimento = 5 where id = $1`, [cartao]);
    assert.deepEqual(await faturaDe("Café"), ["2027-01-05|2027-01-01"]);
  });

  it("pagamento de fatura: sai da conta no mês do pagamento e é somado na fatura", async () => {
    await q(
      `insert into lancamentos (descricao, valor_centavos, data, cartao_id, tipo)
       values ('Estorno café', 400, '2026-12-22', $1, 'estorno')`,
      [cartao],
    );
    await q(
      `insert into lancamentos (descricao, valor_centavos, data, conta_id, tipo, fatura_cartao_id, vencimento_fatura)
       values ('Pagamento Nubank', -600, '2027-01-04', $1, 'pagamento_fatura', $2, '2027-01-05')`,
      [conta, cartao],
    );
    const [pg] = await q<{ m: string }>(
      `select to_char(mes_caixa, 'YYYY-MM-DD') as m from lancamentos where descricao = 'Pagamento Nubank'`,
    );
    assert.equal(pg.m, "2027-01-01");

    const [f] = await q<{ fechamento: string; total: number; pago: number; n: number }>(
      `select to_char(fechamento, 'YYYY-MM-DD') as fechamento, total_centavos as total,
              pago_centavos as pago, lancamentos as n
         from faturas where cartao_id = $1 and vencimento = '2027-01-05'`,
      [cartao],
    );
    // Café -1000 + estorno 400 = -600 a pagar; pago 600.
    assert.deepEqual(f, { fechamento: "2026-12-25", total: -600, pago: 600, n: 2 });
  });

  it("pagamento de fatura precisa de conta, fatura e valor negativo", async () => {
    await assert.rejects(
      q(
        `insert into lancamentos (descricao, valor_centavos, data, conta_id, tipo, fatura_cartao_id, vencimento_fatura)
         values ('x', 600, '2027-01-04', $1, 'pagamento_fatura', $2, '2027-01-05')`,
        [conta, cartao],
      ),
      /pagamento_fatura_consistente/,
    );
    await assert.rejects(
      q(
        `insert into lancamentos (descricao, valor_centavos, data, conta_id, tipo)
         values ('x', -600, '2027-01-04', $1, 'pagamento_fatura')`,
        [conta],
      ),
      /pagamento_fatura_consistente/,
    );
  });

  it("outro usuário não vê as faturas", async () => {
    const r = await comoUsuario(db, USUARIO_B, () => db.query(`select * from faturas`));
    assert.equal(r.rows.length, 0);
  });

  describe("editar e excluir parcelas", () => {
    const compra = "22222222-2222-2222-2222-222222222222";
    const valores = async () =>
      (
        await q<{ n: number; v: number }>(
          `select parcela_numero as n, valor_centavos::int as v from lancamentos
            where compra_id = $1 order by parcela_numero`,
          [compra],
        )
      ).map((r) => `${r.n}:${r.v}`);

    before(async () => {
      await q(
        `insert into lancamentos (descricao, valor_centavos, data, cartao_id, compra_id, parcela_numero, parcela_total)
         select 'Sofá', -1000, '2026-12-01', $1, $2, n, 4 from generate_series(1, 4) n`,
        [cartao, compra],
      );
    });

    it("só esta / esta e as próximas / todas", async () => {
      await q(`update lancamentos set valor_centavos = -900 where compra_id = $1 and parcela_numero = 2`, [compra]);
      assert.deepEqual(await valores(), ["1:-1000", "2:-900", "3:-1000", "4:-1000"]);
      await q(`update lancamentos set valor_centavos = -800 where compra_id = $1 and parcela_numero >= 3`, [compra]);
      assert.deepEqual(await valores(), ["1:-1000", "2:-900", "3:-800", "4:-800"]);
      await q(`delete from lancamentos where compra_id = $1 and parcela_numero >= 4`, [compra]);
      assert.deepEqual(await valores(), ["1:-1000", "2:-900", "3:-800"]);
      await q(`delete from lancamentos where compra_id = $1`, [compra]);
      assert.deepEqual(await valores(), []);
    });
  });
});
