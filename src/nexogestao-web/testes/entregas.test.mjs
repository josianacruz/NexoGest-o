import { test } from "node:test";
import assert from "node:assert/strict";
import { entregaAtrasada, etapaJaPassou, etapasDoModo, fraseParaOCliente, haQuantoTempo, horaCurta, linkDoMotoboy, mensagemParaOMotoboy, nomeDaEtapa, pagamentoParaOMotoboy, proximaEtapa, quantoLevou, seloDePagamento } from "../src/lib/entregas.ts";

test("nome da etapa muda com o jeito de receber", () => {
  assert.equal(nomeDaEtapa("Pronto", "Entrega"), "Saiu para entrega");
  assert.equal(nomeDaEtapa("Pronto", "Retirar"), "Pronto para retirar");
  assert.equal(nomeDaEtapa("Pronto", "NoLocal"), "Pronto");
  assert.equal(nomeDaEtapa("Entregue", "Retirar"), "Retirado");
  assert.equal(nomeDaEtapa("Entregue", "Entrega"), "Entregue");
});

test("frase do cliente fala do motoboy só na entrega", () => {
  assert.equal(fraseParaOCliente("Pronto", "Entrega", "João"), "João saiu com o seu pedido e está a caminho.");
  assert.equal(fraseParaOCliente("Pronto", "Entrega", null), "Seu pedido saiu e está a caminho.");
  assert.match(fraseParaOCliente("Pronto", "Retirar", "João"), /Pode vir buscar/);
});

test("próxima etapa segue a ordem e para no entregue", () => {
  assert.equal(proximaEtapa(undefined), "Preparando");
  assert.equal(proximaEtapa("Recebido"), "Preparando");
  assert.equal(proximaEtapa("Preparando"), "Pronto");
  assert.equal(proximaEtapa("Pronto"), "Entregue");
  assert.equal(proximaEtapa("Entregue"), null);
  assert.ok(etapaJaPassou("Recebido", "Pronto"));
  assert.ok(!etapaJaPassou("Entregue", "Pronto"));
});

test("link e mensagem do motoboy", () => {
  const link = linkDoMotoboy("https://nexo.app", "abcDEF123456789012");
  assert.equal(link, "https://nexo.app/entrega/abcDEF123456789012");
  const msg = mensagemParaOMotoboy("  João da Silva ", 12, link);
  assert.ok(msg.startsWith("Oi, João! Entrega do pedido nº 12."));
  assert.ok(msg.endsWith(link));
});

test("há quanto tempo e quanto levou", () => {
  const agora = new Date("2026-12-22T15:00:00Z");
  assert.equal(haQuantoTempo("2026-12-22T14:59:40Z", agora), "agora");
  assert.equal(haQuantoTempo("2026-12-22T14:45:00Z", agora), "há 15 min");
  assert.equal(haQuantoTempo("2026-12-22T13:50:00Z", agora), "há 1 h 10 min");
  assert.equal(haQuantoTempo("2026-12-22T13:00:00Z", agora), "há 2 h");
  assert.equal(haQuantoTempo(null, agora), "");
  assert.equal(quantoLevou("2026-12-22T14:00:00Z", "2026-12-22T14:25:00Z"), "levou 25 min");
  assert.equal(quantoLevou(null, "2026-12-22T14:25:00Z"), "");
});

test("pagamento para o motoboy diz se cobra ou não", () => {
  assert.equal(pagamentoParaOMotoboy({ pagarPorPix: false, clienteAvisouPix: false, jaPago: false, total: 43.8 }), "Cobrar R$ 43,80 na entrega.");
  assert.match(pagamentoParaOMotoboy({ pagarPorPix: true, clienteAvisouPix: true, jaPago: false, total: 10 }), /Não precisa cobrar/);
  assert.match(pagamentoParaOMotoboy({ pagarPorPix: true, clienteAvisouPix: false, jaPago: false, total: 10 }), /ainda não avisou/);
  assert.match(pagamentoParaOMotoboy({ pagarPorPix: false, clienteAvisouPix: false, jaPago: true, total: 10 }), /Já pago/);
});

test("telefone do entregador aparece formatado para a loja", async () => {
  const { mostrarTelefone } = await import("../src/lib/entregas.ts");
  assert.equal(mostrarTelefone("5516993090151"), "(16) 99309-0151");
  assert.equal(mostrarTelefone("551633334444"), "(16) 3333-4444");
  assert.equal(mostrarTelefone(null), "");
});

test("pronto esperando motoboy só na entrega", () => {
  assert.equal(nomeDaEtapa("AguardandoMotoboy", "Entrega"), "Pronto, esperando motoboy");
  assert.match(fraseParaOCliente("AguardandoMotoboy", "Entrega"), /esperando o motoboy/);
  assert.equal(proximaEtapa("Preparando", "Entrega"), "AguardandoMotoboy");
  assert.equal(proximaEtapa("AguardandoMotoboy", "Entrega"), "Pronto");
  assert.equal(proximaEtapa("Preparando", "Retirar"), "Pronto");
  assert.ok(!etapasDoModo("Retirar").includes("AguardandoMotoboy"));
});

test("atraso a caminho passa de 35 min", () => {
  const agora = new Date("2026-12-24T15:00:00Z");
  assert.equal(entregaAtrasada("2026-12-24T14:30:00Z", agora), false);
  assert.equal(entregaAtrasada("2026-12-24T14:20:00Z", agora), true);
  assert.equal(entregaAtrasada(null, agora), false);
  assert.match(horaCurta("2026-12-24T14:32:00"), /14:32/);
});

test("selo de pagamento diz pago ou cobrar quanto", () => {
  assert.deepEqual(seloDePagamento({ fechada: true, total: 35 }), { texto: "PAGO", tipo: "pago" });
  assert.equal(seloDePagamento({ total: 35 }).texto, "COBRAR R$ 35,00");
  assert.equal(seloDePagamento({ total: 35, trocoPara: 50 }).texto, "COBRAR R$ 35,00 (troco p/ R$ 50,00)");
  assert.match(seloDePagamento({ pagarPorPix: true, total: 35 }).texto, /COBRAR R\$ 35,00 no Pix/);
  assert.match(seloDePagamento({ pagarPorPix: true, clienteAvisouPix: true, total: 35 }).texto, /confira/);
});
