// Aba de afiliada do TikTok Shop: números digitados do jeito que o app mostra e o link colado com texto.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ganhoPorVenda, numeroDigitado, temLinkDoTikTok, vendasDigitadas } from "../src/lib/afiliadosTikTok.ts";

test("preço e comissão do jeito que a pessoa digita", () => {
  assert.equal(numeroDigitado("39,90"), 39.9);
  assert.equal(numeroDigitado("R$ 1.234,56"), 1234.56);
  assert.equal(numeroDigitado("12%"), 12);
  assert.equal(numeroDigitado("  "), null);
  assert.ok(Number.isNaN(numeroDigitado("abc")));
});

test("vendas como o TikTok mostra", () => {
  assert.equal(vendasDigitadas("1,2 mil vendidos"), 1200);
  assert.equal(vendasDigitadas("15 mil+"), 15000);
  assert.equal(vendasDigitadas("850"), 850);
  assert.equal(vendasDigitadas("2k"), 2000);
  assert.equal(vendasDigitadas("1,5 mi"), 1500000);
  assert.equal(vendasDigitadas(""), null);
  assert.ok(Number.isNaN(vendasDigitadas("muitas")));
});

test("acha o link do TikTok no texto que o app copia", () => {
  assert.ok(temLinkDoTikTok("Olha isso! https://vt.tiktok.com/ZS9apUtjau3hq-w8sHQ/"));
  assert.ok(temLinkDoTikTok("https://www.tiktok.com/view/product/1738784683500930539"));
  assert.ok(!temLinkDoTikTok("https://shopee.com.br/x"));
  assert.ok(!temLinkDoTikTok("https://tiktok.com.golpe.net/x"));
});

test("ganho por venda", () => {
  assert.equal(ganhoPorVenda(39.9, 12), 4.79);
  assert.equal(ganhoPorVenda(null, 12), null);
});
