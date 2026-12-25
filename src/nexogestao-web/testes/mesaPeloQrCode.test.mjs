import { test } from "node:test";
import assert from "node:assert/strict";
import { corpoDoPedido, fraseDoPagamento, linkDoCardapioDaMesa, novaChave, oQueFalta, pagaNoFimDaMesa } from "../src/lib/pedidoOnline.ts";

// Mesa pelo QR Code: o pedido entra na conta da mesa e é pago no fim, em "Pedir a conta".
const naMesa = { nome: "Ana", celular: "", modo: "NoLocal", mesa: "", cep: "", endereco: "", numero: "", bairro: "", cidadeUf: "", observacao: "", pagarPorPix: null };

test("na mesa do QR Code não pergunta como vai pagar: paga no fim", () => {
  assert.equal(pagaNoFimDaMesa(naMesa, "3"), true);
  assert.equal(pagaNoFimDaMesa({ ...naMesa, modo: "Retirar" }, "3"), false);
  assert.equal(pagaNoFimDaMesa(naMesa, ""), false);
  assert.equal(oQueFalta(naMesa, 1, true, "3"), null);
  assert.match(oQueFalta(naMesa, 1, true, ""), /como vai pagar/); // mesa digitada à mão: continua como antes
});

test("corpo do pedido da mesa leva a mesa do QR, a chave e nunca Pix agora", () => {
  const c = corpoDoPedido({ 1: 2 }, [{ id: 1 }], { ...naMesa, mesa: "9", pagarPorPix: true }, null, { mesaDoQr: " 3 ", chave: "chave-123456" });
  assert.equal(c.mesa, "3");
  assert.equal(c.mesaDoQrCode, true);
  assert.equal(c.pagarPorPix, false);
  assert.equal(c.chave, "chave-123456");

  const semQr = corpoDoPedido({ 1: 1 }, [{ id: 1 }], { ...naMesa, mesa: "9", pagarPorPix: true });
  assert.equal(semQr.mesa, "9");
  assert.equal(semQr.mesaDoQrCode, false);
  assert.equal(semQr.pagarPorPix, true);
  assert.equal(semQr.chave, null);
});

test("chave de cada envio é aceita pelo servidor e muda a cada vez", () => {
  const a = novaChave();
  const b = novaChave();
  assert.notEqual(a, b);
  for (const k of [a, b]) assert.match(k, /^[A-Za-z0-9_-]{8,40}$/);
});

test("pedir mais volta ao cardápio da mesma mesa", () => {
  assert.equal(linkDoCardapioDaMesa(7, "3"), "/pedir/7?mesa=3");
  assert.equal(linkDoCardapioDaMesa(7, "3", true), "/pedir/7?mesa=3&etapa=dados");
  assert.equal(linkDoCardapioDaMesa(7, null), "/pedir/7");
  assert.equal(linkDoCardapioDaMesa(7, null, true), "/pedir/7?etapa=dados");
});

test("frase do pagamento da mesa fala da conta da mesa", () => {
  assert.match(fraseDoPagamento(false, "NoLocal", true), /conta da mesa/);
  assert.equal(fraseDoPagamento(true, "Retirar"), "Pagamento: Pix agora");
});
