import { test } from "node:test";
import assert from "node:assert/strict";
import { crc16, gerarPix, limparTexto, mensagemComPix } from "../src/lib/pix.ts";

// Mesmo exemplo do PixDaLojaTests.cs (servidor): se um dos dois mudar, o outro avisa.
const PIX_DE_REFERENCIA =
  "00020126360014br.gov.bcb.pix0114+5516991234567520400005303986540585.505802BR5909BIA SOUZA6014RIBEIRAO PRETO62110507VENDA42630417E5";
const loja = { temPix: true, tipoChavePix: "Celular", chavePix: "+5516991234567", nomeRecebedor: "BIA SOUZA", cidadeRecebedor: "RIBEIRAO PRETO" };

test("o Pix montado na tela é igual ao do servidor", () => {
  assert.equal(gerarPix(loja, 85.5, "VENDA-42"), PIX_DE_REFERENCIA);
});

test("CRC confere com o valor de referência do padrão", () => {
  assert.equal(crc16("123456789"), "29B1");
});

test("centavos saem certos mesmo com conta quebrada do JavaScript", () => {
  const pix = gerarPix(loja, 0.1 + 0.2, "X");
  assert.match(pix, /54040\.30/);
});

test("sem chave, sem valor ou valor zerado não gera Pix", () => {
  assert.equal(gerarPix(null, 10, "X"), null);
  assert.equal(gerarPix({ ...loja, temPix: false }, 10, "X"), null);
  assert.equal(gerarPix(loja, 0, "X"), null);
  assert.equal(gerarPix(loja, -5, "X"), null);
  assert.equal(gerarPix(loja, Number.NaN, "X"), null);
});

test("identificador vazio vira *** e o longo é cortado", () => {
  assert.match(gerarPix(loja, 1, "---"), /0503\*\*\*/);
  assert.match(gerarPix(loja, 1, "A".repeat(40)), new RegExp(`0525${"A".repeat(25)}6304`));
});

test("nome e cidade sem acento e no tamanho do padrão", () => {
  assert.equal(limparTexto("São José dos Campos", 15), "SAO JOSE DOS CA");
  assert.equal(limparTexto("  Ana   Lanches & Cia ", 25), "ANA LANCHES CIA");
});

test("mensagem do WhatsApp leva o copia e cola no fim", () => {
  assert.equal(mensagemComPix("Oi", null, "BIA"), "Oi");
  const m = mensagemComPix("Oi Maria", "000201abc", "BIA SOUZA");
  assert.ok(m.startsWith("Oi Maria\n\n"));
  assert.ok(m.includes("em nome de BIA SOUZA"));
  assert.ok(m.endsWith("000201abc"));
});
