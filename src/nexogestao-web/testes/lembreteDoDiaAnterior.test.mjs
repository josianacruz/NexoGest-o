// Lembrete do dia anterior: a mensagem do WhatsApp leva o dia, a hora certa (sem andar 3 horas) e o link da cliente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { diaEHoraDoLembrete, mensagemDoLembrete, respostaDaCliente, respostaDaDuvida, mensagemParaConfirmar, linkDoLembrete, hojeNaLojaIso } from "../src/lib/lembreteDoDiaAnterior.ts";

test("dia e hora saem como a agenda guarda (hora de relógio)", () => {
  const r = diaEHoraDoLembrete("2026-12-26T09:00:00Z");
  assert.equal(r.hora, "09:00");
  assert.equal(r.data, "26/12");
  assert.equal(r.semana, "sábado");
});

test("mensagem usa o primeiro nome, o serviço, a loja e o link", () => {
  const link = "https://exemplo.app/lembrete/abc123";
  const m = mensagemDoLembrete({ clienteNome: "  Maria  Souza", servicoNome: "Escova", dataHora: "2026-12-26T14:30:00Z" }, "Studio Bela", link);
  assert.ok(m.startsWith("Mensagem automática do Studio Bela."));
  assert.ok(m.includes("Oi, Maria!"));
  assert.ok(m.includes("sábado (26/12), às 14:30: Escova no Studio Bela"));
  assert.ok(m.includes("confirma, remarca ou cancela"));
  assert.ok(m.endsWith(link));
  assert.ok(!m.includes("Souza"));
});

test("resposta da cliente vira texto curto para a dona", () => {
  assert.equal(respostaDaCliente("Confirmou"), "Confirmou pelo link ✓");
  assert.equal(respostaDaCliente("Cancelou"), "Cancelou pelo link");
  assert.equal(respostaDaCliente(null), null);
  assert.equal(respostaDaCliente("Outra"), null);
});

test("resposta da dúvida começa pronta: primeiro nome, loja, dia e hora do horário", () => {
  const r = respostaDaDuvida({ clienteNome: "Maria Souza", dataHoraAgendamento: "2026-12-31T14:00:00Z" }, "Studio Bela");
  assert.equal(r, "Oi, Maria! Aqui é do Studio Bela, sobre a sua dúvida do horário de 31/12 às 14:00: ");
});

test("Confirmar da agenda leva o link da cliente, com hoje/amanhã/dia certo", () => {
  const link = linkDoLembrete("https://x.app", "a".repeat(48));
  assert.equal(link, `https://x.app/lembrete/${"a".repeat(48)}`);
  const hoje = mensagemParaConfirmar({ clienteNome: "Ana Paula", servicoNome: "Escova", dataHora: "2026-12-31T15:00:00Z" }, "Studio Bela", link, "2026-12-31");
  assert.match(hoje, /^Mensagem automática do Studio Bela\./);
  assert.match(hoje, /Oi, Ana! Passando para confirmar o seu horário hoje, às 15:00: Escova no Studio Bela/);
  assert.ok(hoje.endsWith(link), "termina com o link");
  const amanha = mensagemParaConfirmar({ clienteNome: "Ana", servicoNome: "Escova", dataHora: "2027-01-01T09:30:00Z" }, "Studio Bela", link, "2026-12-31");
  assert.match(amanha, /amanhã, sexta-feira \(01\/01\), às 09:30/);
  const outro = mensagemParaConfirmar({ clienteNome: "Ana", servicoNome: "Escova", dataHora: "2027-01-05T09:30:00Z" }, "Studio Bela", link, "2026-12-31");
  assert.match(outro, /terça-feira \(05\/01\), às 09:30/);
  const marcado = mensagemParaConfirmar({ clienteNome: "Ana", servicoNome: "Escova", dataHora: "2027-01-05T09:30:00Z" }, "Studio Bela", link, "2026-12-31", true);
  assert.match(marcado, /Seu horário está marcado: Escova no Studio Bela, terça-feira \(05\/01\), às 09:30/);
  assert.ok(marcado.includes(link));
  assert.match(mensagemParaConfirmar({ clienteNome: "Ana", servicoNome: "Escova", dataHora: "2027-01-05T09:30:00Z" }, "Studio Bela", "", "2026-12-31"), /Pode me responder aqui confirmando\?$/);
  assert.equal(hojeNaLojaIso(Date.parse("2027-01-01T02:00:00Z")), "2026-12-31");
});
