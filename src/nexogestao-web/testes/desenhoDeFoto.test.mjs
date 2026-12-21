// Foto pintada por cima da arte (para o iPhone não perder a foto): mesmo corte e mesmo lugar da tela.
import { test } from "node:test";
import assert from "node:assert/strict";
import { caixaNaImagem, recorteCover } from "../src/lib/desenhoDeFoto.ts";

test("foto em pé numa caixa quadrada: corta em cima e embaixo, igual", () => {
  assert.deepEqual(recorteCover(1000, 2000, 300, 300), { sx: 0, sy: 500, sw: 1000, sh: 1000 });
});

test("foto deitada numa caixa quadrada: corta dos lados, igual", () => {
  assert.deepEqual(recorteCover(1600, 900, 264, 264), { sx: 350, sy: 0, sw: 900, sh: 900 });
});

test("foto quebrada (sem tamanho) não dá erro", () => {
  assert.deepEqual(recorteCover(0, 0, 100, 100), { sx: 0, sy: 0, sw: 0, sh: 0 });
});

test("prévia encolhida na tela: a foto vai para o lugar certo na imagem final", () => {
  // arte de 360 px mostrada com 250 px na tela; imagem final com 1080 px (3x)
  const encolhe = 250 / 360;
  const arte = { left: 10, top: 20, width: 250 };
  const foto = { left: 10 + 48 * encolhe, top: 20 + 79 * encolhe, width: 264 * encolhe, height: 264 * encolhe };
  const c = caixaNaImagem(arte, foto, 360, 3);
  for (const [v, esperado] of [[c.x, 144], [c.y, 237], [c.w, 792], [c.h, 792]]) assert.ok(Math.abs(v - esperado) < 0.01, `${v} ≈ ${esperado}`);
});
