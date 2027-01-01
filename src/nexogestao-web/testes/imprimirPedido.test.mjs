import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlDoPedido, escaparHtml } from "../src/lib/imprimirPedido.ts";

const pedido = {
  loja: "Depósito MG",
  numero: 42,
  quando: "2027-01-01T20:00:00Z",
  nomeCliente: "Ana <b>",
  celular: "(16) 99123-4567",
  comoRecebe: "Entrega",
  endereco: "Rua A, 10 - Centro",
  itens: [{ nome: "Heineken 600ml (gelada)", quantidade: 6, subtotal: 72 }],
  taxaEntrega: 5,
  total: 77,
  pagamento: "COBRAR R$ 77,00",
  observacao: "Troco para R$ 100",
};

test("a folha do pedido tem número, itens com gelada, taxa, total e observação", () => {
  const h = htmlDoPedido(pedido);
  assert.match(h, /Pedido nº 42/);
  assert.match(h, /6x<\/td><td>Heineken 600ml \(gelada\)/);
  assert.match(h, /Taxa de entrega/);
  assert.match(h, /TOTAL/);
  assert.match(h, /Troco para R\$ 100/);
  assert.match(h, /size: 80mm/);
});

test("o que o cliente escreveu nunca vira HTML", () => {
  const h = htmlDoPedido({ ...pedido, observacao: "<script>alert(1)</script>" });
  assert.doesNotMatch(h, /<script>/);
  assert.match(h, /&lt;script&gt;/);
  assert.match(h, /Ana &lt;b&gt;/);
  assert.equal(escaparHtml(`"'&`), "&quot;&#39;&amp;");
});

test("sem taxa e sem observação, não imprime linhas vazias", () => {
  const h = htmlDoPedido({ ...pedido, taxaEntrega: 0, observacao: "", endereco: null });
  assert.doesNotMatch(h, /Taxa de entrega/);
  assert.doesNotMatch(h, /Obs\./);
  assert.doesNotMatch(h, /Endereço/);
});

test("desconto da comanda sai na folha", () => {
  assert.match(htmlDoPedido({ ...pedido, desconto: 10, total: 67 }), /Desconto<\/td><td class="v">-R\$\s?10,00/);
});
