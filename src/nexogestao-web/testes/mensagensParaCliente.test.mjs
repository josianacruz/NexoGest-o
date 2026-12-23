// Bloco "Mandar para a cliente" no Início: textos prontos para copiar ou mandar pelo WhatsApp.
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkDoWhatsApp, textoDaTabela, textoDoLinkDeAgendamento } from "../src/lib/mensagensParaCliente.ts";

const link = "https://exemplo.app/agendar/15";

test("link de agendamento leva o nome da loja sem a frase e o link", () => {
  const t = textoDoLinkDeAgendamento("Studio Demonstração | Cabelo e cor", link);
  assert.ok(t.includes("Studio Demonstração"));
  assert.ok(!t.includes("Cabelo e cor"));
  assert.ok(t.endsWith(link));
});

test("tabela lista cada serviço com o preço, em ordem, e termina no link", () => {
  const t = textoDaTabela("Studio", [
    { nome: "Escova", preco: 50 },
    { nome: "Corte feminino", preco: 80 },
  ], link);
  assert.ok(t.includes("• Corte feminino: R$"));
  assert.ok(t.indexOf("Corte feminino") < t.indexOf("Escova"));
  assert.ok(t.endsWith(`Para agendar: ${link}`));
  assert.ok(!t.includes("a partir de"));
});

test("serviço com avaliação por foto sai como 'a partir de' e explica", () => {
  const t = textoDaTabela("Studio", [{ nome: "Progressiva", preco: 250, exigeAvaliacao: true }], link);
  assert.ok(t.includes("• Progressiva: a partir de R$"));
  assert.ok(t.includes("foto do cabelo"));
});

test("sem link, a tabela não fica com linha de agendar vazia", () => {
  assert.ok(!textoDaTabela("Studio", [{ nome: "Corte", preco: 80 }], "").includes("Para agendar"));
});

test("WhatsApp abre com o texto, sem número (a dona escolhe a conversa)", () => {
  const l = linkDoWhatsApp("Oi! & tal\nlinha 2");
  assert.ok(l.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(l.split("text=")[1]), "Oi! & tal\nlinha 2");
});
