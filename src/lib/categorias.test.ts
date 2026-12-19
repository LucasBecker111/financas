import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { arvore, corDoGrupo, CORES_GRUPO, folhas, lerLote, nomeCompleto, type Categoria } from "./categorias.ts";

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
});
