import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { haQuanto, precisaSincronizar, ultimaSincronizacao } from "./sincronizacao-auto.ts";

const agora = new Date("2026-12-21T15:00:00Z");

describe("sincronização automática", () => {
  it("vale a conexão sincronizada há mais tempo; nunca sincronizada = precisa", () => {
    assert.deepEqual(ultimaSincronizacao(["2026-12-21T10:00:00Z", "2026-12-21T08:00:00Z"]), new Date("2026-12-21T08:00:00Z"));
    assert.equal(ultimaSincronizacao(["2026-12-21T10:00:00Z", null]), null);
    assert.equal(precisaSincronizar(["2026-12-21T10:00:00Z", null], agora), true);
  });

  it("sincroniza depois de 6 h; sem conexão, nada a fazer", () => {
    assert.equal(precisaSincronizar(["2026-12-21T09:01:00Z"], agora), false); // 5h59
    assert.equal(precisaSincronizar(["2026-12-21T09:00:00Z"], agora), true); // 6h
    assert.equal(precisaSincronizar([], agora), false);
  });

  it("texto de quanto tempo faz", () => {
    assert.equal(haQuanto(new Date("2026-12-21T14:58:00Z"), agora), "agora há pouco");
    assert.equal(haQuanto(new Date("2026-12-21T14:20:00Z"), agora), "há 40 min");
    assert.equal(haQuanto(new Date("2026-12-21T12:00:00Z"), agora), "há 3 h");
    assert.equal(haQuanto(new Date("2026-12-20T12:00:00Z"), agora), "há 1 dia");
    assert.equal(haQuanto(new Date("2026-12-18T12:00:00Z"), agora), "há 3 dias");
  });
});
