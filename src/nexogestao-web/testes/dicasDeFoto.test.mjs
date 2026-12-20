// A tela de envio orienta a cliente a tirar fotos que dão para avaliar o cabelo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DICAS_DE_FOTO, FOTOS_PEDIDAS } from "../src/lib/dicasDeFoto.ts";

test("pede uma foto para cada espaço (frente, costas, pontas) e explica cada uma", () => {
  assert.equal(FOTOS_PEDIDAS.length, 3); // o servidor aceita no máximo 3 fotos
  const texto = DICAS_DE_FOTO.join(" ").toLowerCase();
  for (const parte of ["frente", "costas", "pontas", "luz", "filtro"]) assert.ok(texto.includes(parte), `falta dica sobre ${parte}`);
});

test("dicas curtas, para ler no celular", () => {
  for (const d of DICAS_DE_FOTO) assert.ok(d.length <= 90, `dica longa demais: ${d}`);
});
