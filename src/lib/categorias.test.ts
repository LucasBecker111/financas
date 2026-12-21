import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { arvore, corDoGrupo, CORES_GRUPO, folhas, lerLote, moverPara, nomeCompleto, reordenar, type Categoria } from "./categorias.ts";

describe("categorias", () => {
  it("lê o lote: uma linha por grupo, subcategorias separadas por vírgula", () => {
    const lote = lerLote(`
      Moradia: Aluguel, IPTU,  Condomínio ,Internet + TV
      Projetos
      saúde: Terapia; Farmácia
      Moradia: aluguel, Luz
    `);
    assert.deepEqual(lote, [
      { grupo: "Moradia", subcategorias: ["Aluguel", "IPTU", "Condomínio", "Internet + TV", "Luz"] },
      { grupo: "Projetos", subcategorias: [] },
      { grupo: "saúde", subcategorias: ["Terapia", "Farmácia"] },
    ]);
  });

  it("lote vazio ou só com ':' não cria nada", () => {
    assert.deepEqual(lerLote("\n  \n: Aluguel\n"), []);
  });

  it("monta a árvore por ordem e nome", () => {
    const c = (id: string, nome: string, grupo_id: string | null = null, ordem = 0): Categoria => ({
      id, nome, grupo_id, ordem, tipo: "despesa", cor: null, ativa: true,
    });
    const grupos = arvore([c("s2", "IPTU", "g1"), c("g2", "Saúde", null, 2), c("g1", "Moradia", null, 1), c("s1", "Aluguel", "g1")]);
    assert.deepEqual(grupos.map((g) => g.nome), ["Moradia", "Saúde"]);
    assert.deepEqual(grupos[0].subcategorias.map((s) => s.nome), ["Aluguel", "IPTU"]);
    const porId = new Map([["g1", { nome: "Moradia" }]]);
    assert.equal(nomeCompleto({ nome: "IPTU", grupo_id: "g1" }, porId), "Moradia › IPTU");
    assert.equal(nomeCompleto({ nome: "Moradia", grupo_id: null }, porId), "Moradia");
    // Folhas: subcategorias e grupo sem subcategoria (Saúde), nunca grupo com filhos.
    const f = folhas([c("s2", "IPTU", "g1"), c("g2", "Saúde", null, 2), c("g1", "Moradia", null, 1), c("s1", "Aluguel", "g1")]);
    assert.deepEqual(f.map((x) => x.id).sort(), ["g2", "s1", "s2"]);
  });

  it("cores dos grupos repetem depois da última", () => {
    assert.equal(corDoGrupo(0), CORES_GRUPO[0]);
    assert.equal(corDoGrupo(CORES_GRUPO.length + 1), CORES_GRUPO[1]);
  });

  describe("ordem e mover", () => {
    const c = (id: string, ordem: number, grupo_id: string | null = null, tipo: "despesa" | "receita" = "despesa"): Categoria => ({
      id, nome: id, tipo, grupo_id, cor: null, ordem, ativa: true,
    });
    const cats = [
      c("moradia", 0), c("transporte", 1), c("comodidades", 2), c("credito", 0, null, "receita"),
      c("uber", 0, "transporte"), c("lavanderia", 0, "comodidades"), c("deborah", 1, "comodidades"),
    ];

    it("sobe e desce só entre as irmãs (mesmo grupo e tipo), renumerando", () => {
      assert.deepEqual(reordenar(cats, "comodidades", -1), [
        { id: "comodidades", ordem: 1 },
        { id: "transporte", ordem: 2 },
      ]);
      assert.deepEqual(reordenar(cats, "deborah", -1), [
        { id: "deborah", ordem: 0 },
        { id: "lavanderia", ordem: 1 },
      ]);
      assert.deepEqual(reordenar(cats, "moradia", -1), []); // já é a primeira
      assert.deepEqual(reordenar(cats, "credito", 1), []); // receita não troca com despesa
      // Ordens empatadas viram 0, 1, 2… na ordem por nome.
      const empatadas = [c("b", 0), c("a", 0), c("c", 0)];
      assert.deepEqual(reordenar(empatadas, "c", -1), [
        { id: "c", ordem: 1 },
        { id: "b", ordem: 2 },
      ]);
    });

    it("subcategoria vira grupo no fim da lista, com cor própria", () => {
      // Grupos sem cor: a primeira da lista está livre.
      assert.deepEqual(moverPara(cats, "deborah", null), { grupo_id: null, ordem: 3, cor: CORES_GRUPO[0] });
      // Pula as cores já usadas por outros grupos.
      const coloridas = cats.map((x) => (x.id === "moradia" ? { ...x, cor: CORES_GRUPO[0] } : x.id === "transporte" ? { ...x, cor: CORES_GRUPO[1] } : x));
      assert.equal((moverPara(coloridas, "deborah", null) as { cor: string }).cor, CORES_GRUPO[2]);
    });

    it("vai para outro grupo do mesmo tipo, no fim; barra terceiro nível e tipo diferente", () => {
      assert.deepEqual(moverPara(cats, "deborah", "transporte"), { grupo_id: "transporte", ordem: 1 });
      assert.deepEqual(moverPara(cats, "moradia", "comodidades"), { grupo_id: "comodidades", ordem: 2 }); // grupo sem subs
      assert.ok("erro" in moverPara(cats, "comodidades", "transporte")); // tem subcategorias
      assert.ok("erro" in moverPara(cats, "deborah", "credito")); // receita
      assert.ok("erro" in moverPara(cats, "deborah", "uber")); // destino não é grupo
      assert.ok("erro" in moverPara(cats, "deborah", "comodidades")); // já está aí
    });
  });
});
