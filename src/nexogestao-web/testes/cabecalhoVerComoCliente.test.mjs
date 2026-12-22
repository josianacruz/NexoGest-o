import { test } from "node:test";
import assert from "node:assert/strict";
import { verComoClienteGuardado, vaiParaApi } from "../src/lib/verComoCliente.ts";

test("ver como a cliente é o padrão: só desliga se a administradora desmarcou", () => {
  assert.equal(verComoClienteGuardado(null), true);
  assert.equal(verComoClienteGuardado("1"), true);
  assert.equal(verComoClienteGuardado("0"), false);
});

test("o cabeçalho da trava só vai para a nossa API, nunca para outro site", () => {
  const api = "https://nexogestao.onrender.com";
  assert.equal(vaiParaApi(`${api}/api/empresas/12/clientes`, api), true);
  assert.equal(vaiParaApi("https://nexogestao.onrender.com.golpe.com/api", api), false);
  assert.equal(vaiParaApi("https://viacep.com.br/ws/01001000/json", api), false);
});
