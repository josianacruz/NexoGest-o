import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarItens, linkDoCardapio, mensagemDoPedidoParaALoja } from "../src/lib/pedidoOnline.ts";
import { mensagemDaEtapaParaOCliente } from "../src/lib/entregas.ts";

test("link do cardápio usa o nome da loja quando tem", () => {
  assert.equal(linkDoCardapio("https://site", 16, "deposito-mg"), "https://site/deposito-mg");
  assert.equal(linkDoCardapio("https://site", 16, null), "https://site/pedir/16");
});

test("busca acha sem acento, pela descrição e pela categoria", () => {
  const itens = [
    { id: 1, nome: "Cerveja Lata", categoria: "Cervejas", descricao: "350 ml" },
    { id: 2, nome: "Açaí 500", categoria: "Sobremesas", descricao: null },
    { id: 3, nome: "Porção", categoria: "Petiscos", descricao: "Calabresa acebolada" },
  ];
  assert.deepEqual(filtrarItens(itens, "acai").map((i) => i.id), [2]);
  assert.deepEqual(filtrarItens(itens, "calabresa").map((i) => i.id), [3]);
  assert.deepEqual(filtrarItens(itens, "cervejas").map((i) => i.id), [1]);
  assert.equal(filtrarItens(itens, "  ").length, 3);
});

test("mensagem para a loja leva itens, total, endereço, pagamento e link", () => {
  const m = mensagemDoPedidoParaALoja({
    numero: 12,
    nomeCliente: "Maria",
    modo: "Entrega",
    endereco: "Rua A, 10 - Centro",
    observacao: "bem gelada",
    itens: [{ nome: "Cerveja", quantidade: 2, subtotal: 10 }],
    total: 10,
    pagamento: "Pix agora",
    link: "https://site/pedido/abc",
  });
  assert.match(m, /Pedido nº 12/);
  assert.match(m, /2x Cerveja/);
  assert.match(m, /Total: R\$\s?10,00/);
  assert.match(m, /Endereço: Rua A, 10 - Centro/);
  assert.match(m, /Pagamento: Pix agora/);
  assert.match(m, /Obs\.: bem gelada/);
  assert.match(m, /https:\/\/site\/pedido\/abc/);
});

test("retirar não manda endereço", () => {
  const m = mensagemDoPedidoParaALoja({ numero: 3, nomeCliente: null, modo: "Retirar", endereco: "Rua B", itens: [], total: 0, pagamento: "pagar no balcão" });
  assert.doesNotMatch(m, /Endereço/);
});

test("aviso de cada etapa para o cliente", () => {
  const aceito = mensagemDaEtapaParaOCliente({ numero: 7, nomeCliente: "Josiana Cruz", loja: "Deposito MG", etapa: "Preparando", modo: "Entrega" });
  assert.match(aceito, /Pedido nº 7\* · Deposito MG/);
  assert.match(aceito, /Olá, Josiana!/);
  assert.match(aceito, /aceito/);
  assert.match(mensagemDaEtapaParaOCliente({ numero: 7, etapa: "Pronto", modo: "Entrega", motoboy: "Carlos Silva" }), /a caminho com Carlos/);
  assert.match(mensagemDaEtapaParaOCliente({ numero: 7, etapa: "Pronto", modo: "Retirar" }), /Pode vir buscar/);
});
