import { test } from "node:test";
import assert from "node:assert/strict";
import { mostraSetaVoltar, telaDeCima } from "../src/lib/voltar.ts";
import {
  DADOS_VAZIOS,
  VALIDADE_DO_RASCUNHO_MS,
  VALIDADE_PARA_MUDAR_MS,
  corpoDoPedido,
  fraseDoPagamento,
  guardarRascunho,
  lerRascunho,
  oQueFalta,
  opcoesDePagamento,
  temAlgoParaGuardar,
} from "../src/lib/pedidoOnline.ts";

const agora = Date.UTC(2026, 11, 24, 10, 0, 0);
const dados = { ...DADOS_VAZIOS, nome: "João", celular: "16993898151", modo: "NoLocal", mesa: "4", pagarPorPix: false };

// ---------- setinha de voltar do painel ----------

test("seta de voltar aparece em todas as telas menos Início e Administração", () => {
  assert.equal(mostraSetaVoltar("/inicio"), false);
  assert.equal(mostraSetaVoltar("/admin"), false);
  assert.equal(mostraSetaVoltar("/admin/"), false);
  for (const c of ["/vendas", "/comandas", "/caixa/historico", "/admin/monitor", "/configuracoes?aba=pix", "/marketing/promocao"])
    assert.equal(mostraSetaVoltar(c), true, c);
});

test("sem tela anterior, a seta vai para a tela de cima", () => {
  assert.equal(telaDeCima("/caixa/historico"), "/caixa");
  assert.equal(telaDeCima("/marketing/promocao/"), "/marketing");
  assert.equal(telaDeCima("/admin/monitor"), "/admin");
  assert.equal(telaDeCima("/vendas"), "/inicio");
  assert.equal(telaDeCima("/comandas?id=3"), "/inicio");
});

// ---------- forma de pagar ----------

test("nada vem marcado: comer aqui não é o mesmo que Pix agora", () => {
  assert.equal(DADOS_VAZIOS.pagarPorPix, null);
  const semEscolha = { ...dados, pagarPorPix: null };
  assert.match(oQueFalta(semEscolha, 1, true), /como vai pagar/);
  assert.equal(oQueFalta(semEscolha, 1, false), null); // loja sem Pix: paga direto com a loja
  assert.equal(corpoDoPedido({ 1: 1 }, [{ id: 1 }], semEscolha).pagarPorPix, false);
});

test("as 6 combinações: receber e pagar são escolhas separadas", () => {
  for (const modo of ["NoLocal", "Retirar", "Entrega"])
    for (const pix of [true, false]) {
      const d = { ...dados, modo, pagarPorPix: pix, endereco: "Rua A", numero: "10", bairro: "Centro" };
      assert.equal(oQueFalta(d, 1, true), null, `${modo} ${pix}`);
      const c = corpoDoPedido({ 1: 1 }, [{ id: 1 }], d);
      assert.equal(c.pagarPorPix, pix, `${modo} ${pix}`);
      assert.equal(c.modo, modo);
    }
});

test("o nome do pagar na hora combina com o jeito de receber", () => {
  assert.equal(opcoesDePagamento("NoLocal").naHora.rotulo, "Pagar na mesa");
  assert.equal(opcoesDePagamento("Retirar").naHora.rotulo, "Pagar no balcão");
  assert.equal(opcoesDePagamento("Entrega").naHora.rotulo, "Pagar na entrega");
  assert.equal(opcoesDePagamento(null).naHora.rotulo, "Pagar na hora");
  assert.match(opcoesDePagamento("Retirar").naHora.explicacao, /Não abre QR Code/);
  assert.equal(fraseDoPagamento(true, "Retirar"), "Pagamento: Pix agora");
  assert.match(fraseDoPagamento(false, "Retirar"), /pagar no balcão/);
});

test("mudar o pedido manda o código do pedido que está mudando", () => {
  assert.equal(corpoDoPedido({ 1: 1 }, [{ id: 1 }], dados).trocarCodigo, null);
  assert.equal(corpoDoPedido({ 1: 1 }, [{ id: 1 }], dados, "abcdefghijklmnopqrstuv").trocarCodigo, "abcdefghijklmnopqrstuv");
});

// ---------- rascunho no aparelho ----------

test("o pedido guardado volta igual", () => {
  const salvo = guardarRascunho({ qtd: { 7: 2, 9: 1 }, dados, enviado: null }, agora);
  const r = lerRascunho(salvo, agora + 60_000);
  assert.deepEqual(r.qtd, { 7: 2, 9: 1 });
  assert.deepEqual(r.dados, dados);
  assert.equal(r.enviado, null);
});

test("rascunho vencido, estragado ou com lixo não quebra a tela", () => {
  assert.equal(lerRascunho(null, agora), null);
  assert.equal(lerRascunho("{", agora), null);
  assert.equal(lerRascunho("123", agora), null);
  assert.equal(lerRascunho(guardarRascunho({ qtd: { 1: 1 }, dados, enviado: null }, agora), agora + VALIDADE_DO_RASCUNHO_MS + 1), null);
  const lixo = JSON.stringify({ salvoEm: agora, qtd: { 1: -3, x: 2, 2: 99, 3: "2" }, dados: { nome: 5, modo: "Voar", pagarPorPix: "sim", mesa: "1234567890123" } });
  const r = lerRascunho(lixo, agora);
  assert.deepEqual(r.qtd, { 2: 20 });
  assert.equal(r.dados.nome, "");
  assert.equal(r.dados.modo, null);
  assert.equal(r.dados.pagarPorPix, null);
  assert.equal(r.dados.mesa, "1234567890");
});

test("depois de mandar, o rascunho fica ligado ao pedido só enquanto ele pode mudar", () => {
  const enviado = { codigo: "abcdefghijklmnopqrstuv", numero: 12, em: agora };
  const salvo = guardarRascunho({ qtd: { 1: 1 }, dados, enviado }, agora);
  assert.deepEqual(lerRascunho(salvo, agora + 5 * 60_000).enviado, enviado);
  assert.equal(lerRascunho(salvo, agora + VALIDADE_PARA_MUDAR_MS + 1), null); // começa um pedido novo, limpo
  const codigoRuim = guardarRascunho({ qtd: { 1: 1 }, dados, enviado: { ...enviado, codigo: "../x" } }, agora);
  assert.equal(lerRascunho(codigoRuim, agora).enviado, null);
});

test("não guarda nada quando não há nada escolhido", () => {
  assert.equal(temAlgoParaGuardar({}, DADOS_VAZIOS), false);
  assert.equal(temAlgoParaGuardar({ 1: 1 }, DADOS_VAZIOS), true);
});
