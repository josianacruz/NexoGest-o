// Aviso de fiado no sininho: texto da cobrança para o WhatsApp da dona e a data para prorrogar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { amanhaNaLoja, conferirNovaData, diaDoVencimento, hojeNaLoja, mensagemDeCobranca } from "../src/lib/avisoDeFiado.ts";

// 30/12/2026 às 15h em Brasília.
const agora = new Date("2026-12-30T18:00:00Z");

test("hoje e amanhã seguem o horário de Brasília", () => {
  assert.equal(hojeNaLoja(agora), "2026-12-30");
  assert.equal(amanhaNaLoja(agora), "2026-12-31");
  // 23h do dia 30 em Brasília já é dia 31 em UTC, mas para a loja ainda é dia 30.
  assert.equal(hojeNaLoja(new Date("2026-12-31T02:00:00Z")), "2026-12-30");
  // Virada do ano.
  assert.equal(amanhaNaLoja(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
});

test("vencimento mostra o dia certo, sem pular pelo fuso", () => {
  assert.equal(diaDoVencimento("2026-12-30T00:00:00Z"), "30/12");
});

test("vence hoje: lembra com valor, dia e nome da loja, sem a frase da loja", () => {
  const t = mensagemDeCobranca("Dani Citel", 25, "2026-12-30T00:00:00Z", "Lojinha da Jô | Presentes", agora);
  assert.match(t, /^Oi, Dani!/);
  assert.match(t, /R\$ 25,00 aqui da Lojinha da Jô vence hoje \(30\/12\)/);
  assert.doesNotMatch(t, /Presentes/);
});

test("venceu: lembra e diz para desconsiderar se já pagou", () => {
  const t = mensagemDeCobranca("Mary", 52.5, "2026-12-25T00:00:00Z", "", agora);
  assert.match(t, /R\$ 52,50, que venceu em 25\/12/);
  assert.match(t, /pode desconsiderar/);
});

test("prorrogar: só depois de hoje e dentro de 1 ano", () => {
  assert.equal(conferirNovaData("2026-12-30", agora).ok, false);
  assert.equal(conferirNovaData("2026-12-29", agora).ok, false);
  assert.equal(conferirNovaData("", agora).ok, false);
  assert.equal(conferirNovaData("2027-12-31", agora).ok, false);
  assert.deepEqual(conferirNovaData("2026-12-31", agora), { ok: true });
  assert.deepEqual(conferirNovaData("2027-12-30", agora), { ok: true });
});
