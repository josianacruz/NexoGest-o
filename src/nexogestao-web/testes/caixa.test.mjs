// Controle de caixa: campo de dinheiro, diferença ao fechar e quando a venda fica liberada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { digitarDinheiro, textoDaDiferenca, diferencaAoFechar, vendaLiberada, ehCaixaFechado, tempoAberto } from "../src/lib/caixa.ts";
import { temCaixa, podeAbrirRota } from "../src/lib/modulos.ts";

test("campo de dinheiro enche da direita para a esquerda", () => {
  assert.deepEqual(digitarDinheiro(""), { texto: "0,00", valor: 0 });
  assert.deepEqual(digitarDinheiro("1"), { texto: "0,01", valor: 0.01 });
  assert.deepEqual(digitarDinheiro("100000"), { texto: "1.000,00", valor: 1000 });
  assert.deepEqual(digitarDinheiro("R$ 1.234,5"), { texto: "123,45", valor: 123.45 });
  assert.deepEqual(digitarDinheiro("00050"), { texto: "0,50", valor: 0.5 });
});

test("diferença ao fechar em palavras", () => {
  assert.equal(diferencaAoFechar(95, 100), -5);
  assert.equal(diferencaAoFechar(100.1, 100), 0.1);
  assert.deepEqual(textoDaDiferenca(0), { texto: "Bateu certinho", tom: "ok" });
  assert.deepEqual(textoDaDiferenca(null), { texto: "Bateu certinho", tom: "ok" });
  assert.deepEqual(textoDaDiferenca(-5), { texto: "Faltou R$ 5,00", tom: "falta" });
  assert.deepEqual(textoDaDiferenca(12.5), { texto: "Sobrou R$ 12,50", tom: "sobra" });
});

test("venda liberada só com caixa aberto, a não ser que a regra esteja desligada", () => {
  const aberto = { id: 1 };
  assert.equal(vendaLiberada(null), true); // sem informação: a API decide
  assert.equal(vendaLiberada({ exigirCaixaAberto: true, podeConfigurar: true, aberto: null }), false);
  assert.equal(vendaLiberada({ exigirCaixaAberto: true, podeConfigurar: true, aberto }), true);
  assert.equal(vendaLiberada({ exigirCaixaAberto: false, podeConfigurar: true, aberto: null }), true);
});

test("reconhece a resposta de caixa fechado", () => {
  assert.equal(ehCaixaFechado({ codigo: "caixa_fechado", mensagem: "x" }), true);
  assert.equal(ehCaixaFechado({ mensagem: "outro erro" }), false);
  assert.equal(ehCaixaFechado(null), false);
});

test("caixa aparece para quem recebe no balcão", () => {
  assert.equal(temCaixa(["Clientes", "Vendas"]), true);
  assert.equal(temCaixa(["Comandas"]), true);
  assert.equal(temCaixa(["Agenda", "Servicos"]), true); // salão: Fechar conta
  assert.equal(temCaixa(["Clientes", "Marketing"]), false);
  const emp = (modulos) => ({ modulos, comandasHabilitadas: true, nicho: "Outros" });
  assert.equal(podeAbrirRota("/caixa", emp(["Vendas"])), true);
  assert.equal(podeAbrirRota("/caixa/historico", emp(["Agenda"])), true);
  assert.equal(podeAbrirRota("/caixa", emp(["Marketing"])), false);
});

test("tempo aberto em palavras", () => {
  const agora = new Date("2026-12-21T18:00:00Z");
  assert.equal(tempoAberto("2026-12-21T17:59:40Z", agora), "agora há pouco");
  assert.equal(tempoAberto("2026-12-21T17:15:00Z", agora), "há 45 min");
  assert.equal(tempoAberto("2026-12-21T14:40:00Z", agora), "há 3 h 20 min");
  assert.equal(tempoAberto("2026-12-21T16:00:00Z", agora), "há 2 h");
  assert.equal(tempoAberto("2026-12-19T16:00:00Z", agora), "há 2 dias");
});

test("caixa esquecido aberto: avisa quando é de outro dia (horário de Brasília)", async () => {
  const { abertoDeOutroDia, quandoAbriu } = await import("../src/lib/caixa.ts");
  const agora = new Date("2026-12-24T13:00:00Z"); // 10h em Brasília
  assert.equal(abertoDeOutroDia("2026-12-24T11:00:00Z", agora), false, "abriu hoje às 8h");
  assert.equal(abertoDeOutroDia("2026-12-24T02:30:00Z", agora), true, "23h30 de ontem em Brasília, mesmo sendo dia 24 em UTC");
  assert.equal(abertoDeOutroDia("2026-12-22T12:00:00Z", agora), true);
  assert.equal(abertoDeOutroDia("lixo", agora), false);
  assert.equal(quandoAbriu("2026-12-23T12:00:00Z", agora), "ontem");
  assert.equal(quandoAbriu("2026-12-21T12:00:00Z", agora), "no dia 21/12");
});

test("caixa com palavras do dia a dia: sem Entrada, Retirada nem sangria na tela", async () => {
  const fs = await import("node:fs");
  for (const arquivo of ["../src/app/(suave)/caixa/page.tsx", "../src/app/_suave/caixa/ResumoDoCaixa.tsx"]) {
    const codigo = fs.readFileSync(new URL(arquivo, import.meta.url), "utf8");
    const textos = [...codigo.matchAll(/>\s*([^<>{}]+?)\s*</g)].map((m) => m[1]).join(" ") + [...codigo.matchAll(/rotulo="([^"]+)"/g)].map((m) => m[1]).join(" ");
    assert.doesNotMatch(textos, /\bEntrada\b|\bRetirada\b|sangria/i, arquivo);
  }
});
