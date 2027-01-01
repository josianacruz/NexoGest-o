import { test } from "node:test";
import assert from "node:assert/strict";
import { corpoDoPedido, estaGelada, guardarUltimoPedido, lerUltimoPedido, lerRascunho, guardarRascunho, previsaoDeChegada, repetirPedido, textoDoTempo, DADOS_VAZIOS, VALIDADE_DO_ULTIMO_PEDIDO_MS } from "../src/lib/pedidoOnline.ts";
import { formDasRegras, regrasParaSalvar } from "../src/lib/regrasDaEntrega.ts";

const itens = [
  { id: 1, nome: "Heineken 600", preco: 12, categoria: "Cervejas", fotoUrl: null, escolheGelada: true },
  { id: 2, nome: "Gelo 5kg", preco: 10, categoria: "Gelo", fotoUrl: null },
];
const cliente = { ...DADOS_VAZIOS, nome: "Ana", modo: "Retirar", pagarPorPix: false };

test("bebida vai gelada sem escolha, natural quando o cliente escolhe, e o gelo não leva escolha", () => {
  assert.deepEqual(corpoDoPedido({ 1: 2, 2: 1 }, itens, cliente).itens, [
    { produtoId: 1, quantidade: 2, gelada: true },
    { produtoId: 2, quantidade: 1, gelada: null },
  ]);
  assert.deepEqual(corpoDoPedido({ 1: 2 }, itens, cliente, null, { geladas: { 1: false } }).itens, [{ produtoId: 1, quantidade: 2, gelada: false }]);
  assert.equal(estaGelada({}, 1), true);
  assert.equal(estaGelada({ 1: false }, 1), false);
});

test("o rascunho guarda a escolha natural", () => {
  const agora = Date.now();
  const r = lerRascunho(guardarRascunho({ qtd: { 1: 2 }, dados: cliente, enviado: null, geladas: { 1: false, x: true } }, agora), agora);
  assert.deepEqual(r.geladas, { 1: false });
});

test("pedir de novo volta só o que ainda está no cardápio", () => {
  const agora = Date.now();
  const u = lerUltimoPedido(guardarUltimoPedido({ qtd: { 1: 3, 9: 1 }, geladas: { 1: false }, modo: "Entrega" }, agora), agora);
  assert.deepEqual(u.qtd, { 1: 3, 9: 1 });
  assert.equal(u.modo, "Entrega");
  const r = repetirPedido(u, itens);
  assert.deepEqual(r.qtd, { 1: 3 });
  assert.equal(r.faltaram, 1);
  assert.deepEqual(r.resumo, ["3x Heineken 600"]);
});

test("pedido antigo demais ou estragado não aparece para repetir", () => {
  const agora = Date.now();
  assert.equal(lerUltimoPedido(guardarUltimoPedido({ qtd: { 1: 1 }, geladas: {}, modo: null }, agora - VALIDADE_DO_ULTIMO_PEDIDO_MS - 1000), agora), null);
  assert.equal(lerUltimoPedido("{oi", agora), null);
  assert.equal(lerUltimoPedido(JSON.stringify({ qtd: {}, em: agora }), agora), null);
});

test("previsão soma o tempo da loja à hora do pedido", () => {
  const p = previsaoDeChegada("2027-01-01T20:00:00Z", { min: 30, max: 45 });
  assert.equal(p.de.toISOString(), "2027-01-01T20:30:00.000Z");
  assert.equal(p.ate.toISOString(), "2027-01-01T20:45:00.000Z");
  assert.equal(textoDoTempo({ min: 30, max: 45 }), "30 a 45 min");
  assert.equal(textoDoTempo({ min: 40, max: 40 }), "40 min");
});

test("tempo da entrega vai e volta da tela", () => {
  const f = { ...formDasRegras({ tempoEntregaMin: 30, tempoEntregaMax: 45 }, true) };
  assert.equal(f.tempoMin, "30");
  assert.equal(f.tempoMax, "45");
  const r = regrasParaSalvar(f);
  assert.equal(r.regras.tempoEntregaMin, 30);
  assert.equal(r.regras.tempoEntregaMax, 45);
  assert.equal(regrasParaSalvar({ ...f, tempoMin: "", tempoMax: "" }).regras.tempoEntregaMin, null);
  assert.ok("erro" in regrasParaSalvar({ ...f, tempoMax: "900" }));
});
