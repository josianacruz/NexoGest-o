import { test } from "node:test";
import assert from "node:assert/strict";
import { linkDaPaginaDePagar, mensagemDoPixPeloWhatsApp, primeiroNome, reais } from "../src/lib/linkDePagamento.ts";

test("endereço da página de pagar", () => {
  assert.equal(linkDaPaginaDePagar("https://nexo.vercel.app", "abc.DEF_-1"), "https://nexo.vercel.app/pagar/abc.DEF_-1");
  assert.equal(linkDaPaginaDePagar("https://nexo.vercel.app/", "x"), "https://nexo.vercel.app/pagar/x");
});

test("valor em reais com vírgula e ponto de milhar", () => {
  assert.equal(reais(15), "R$ 15,00");
  assert.equal(reais(12.5), "R$ 12,50");
  assert.equal(reais(1234.567), "R$ 1.234,57");
});

test("primeiro nome", () => {
  assert.equal(primeiroNome("  José da Silva "), "José");
  assert.equal(primeiroNome(""), null);
  assert.equal(primeiroNome(null), null);
});

test("mensagem com nome, loja, valor e link", () => {
  const m = mensagemDoPixPeloWhatsApp({ nome: "José Souza", loja: "Lojinha da Jô", valor: 15, link: "https://x/pagar/1" });
  assert.ok(m.startsWith("Oi, José! Lojinha da Jô aqui. Sua compra ficou em R$ 15,00."));
  assert.ok(m.endsWith("https://x/pagar/1"));
  const semNome = mensagemDoPixPeloWhatsApp({ loja: "Bar", valor: 8, link: "L", assunto: "pendente" });
  assert.ok(semNome.startsWith("Oi! Bar aqui. O valor em aberto é de R$ 8,00."));
  assert.ok(mensagemDoPixPeloWhatsApp({ loja: "Salão", valor: 80, link: "L", assunto: "atendimento" }).includes("Salão aqui. Seu atendimento ficou em R$ 80,00."));
});
