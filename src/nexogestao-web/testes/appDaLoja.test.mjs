import { test } from "node:test";
import assert from "node:assert/strict";
import { LINK_VALIDO, corDoApp, inicialDoApp, manifestoDaLoja, nomePeloLink } from "../src/lib/appDaLoja.ts";

test("o app da loja abre direto no cardápio dela, com nome e cor", () => {
  const m = manifestoDaLoja("deposito-mg", "Depósito MG", "#FF0000");
  assert.equal(m.start_url, "/deposito-mg");
  assert.equal(m.scope, "/deposito-mg");
  assert.equal(m.display, "standalone");
  assert.equal(m.theme_color, "#ff0000");
  assert.equal(m.name, "Depósito MG");
  assert.match(m.icons[0].src, /^\/loja\/deposito-mg\/icone\?t=192&l=D&c=ff0000$/);
});

test("cor inválida vira a cor padrão e o nome sai do link", () => {
  assert.equal(corDoApp("vermelho"), "#111827");
  assert.equal(nomePeloLink("deposito-mg"), "Deposito Mg");
  assert.equal(inicialDoApp("Ádega 24h"), "A");
  assert.equal(inicialDoApp("🍺"), "🛍");
});

test("só link com letras, números e hífen", () => {
  assert.ok(LINK_VALIDO.test("deposito-mg"));
  assert.ok(!LINK_VALIDO.test("../admin"));
  assert.ok(!LINK_VALIDO.test("Deposito"));
});
