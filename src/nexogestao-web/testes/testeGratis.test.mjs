import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoDoTeste, linkParaContratar, situacaoParaAdmin, tituloDaTelaParada } from "../src/lib/testeGratis.ts";

const acesso = (extra) => ({ situacao: "EmTeste", testeAte: "2027-01-05T00:00:00Z", diasRestantes: 10, bloqueia: false, whatsAppSuporte: "5516993090151", ...extra });

test("aviso do teste no topo", () => {
  assert.deepEqual(avisoDoTeste(acesso()), { texto: "Faltam 10 dias do seu teste grátis.", urgente: false });
  assert.equal(avisoDoTeste(acesso({ diasRestantes: 2 })).urgente, true);
  assert.equal(avisoDoTeste(acesso({ diasRestantes: 1 })).texto, "Seu teste grátis acaba hoje.");
  assert.equal(avisoDoTeste(acesso({ situacao: "Liberada", diasRestantes: null })), null);
  assert.equal(avisoDoTeste(null), null);
});

test("link de contratar pelo WhatsApp com o nome da loja", () => {
  assert.equal(linkParaContratar("5516993090151", "Doces da Ana"), "https://wa.me/5516993090151?text=Oi!%20Quero%20contratar%20o%20NexoGest%C3%A3o%20para%20a%20Doces%20da%20Ana.");
});

test("textos da tela parada e da administradora", () => {
  assert.equal(tituloDaTelaParada(acesso({ situacao: "TesteAcabou" })), "Seu teste grátis terminou");
  assert.equal(tituloDaTelaParada(acesso({ situacao: "Bloqueada" })), "O acesso da sua loja está pausado");
  assert.equal(situacaoParaAdmin("EmTeste", 5).texto, "Teste: faltam 5 dias");
  assert.equal(situacaoParaAdmin("TesteAcabou", 0).tom, "aviso");
  assert.equal(situacaoParaAdmin("Liberada", null).texto, "Liberada");
});
