import { test } from "node:test";
import assert from "node:assert/strict";
import { faltaParaOMinimo, lerReais, mensagemDoPedidoParaALoja, taxaDaEntrega } from "../src/lib/pedidoOnline.ts";
import { formDasRegras, regrasParaSalvar } from "../src/lib/regrasDaEntrega.ts";

const regras = { pedidoMinimo: 30, bairros: [{ bairro: "Centro", taxa: 5 }, { bairro: "Jardim Paulista", taxa: 8.5 }], taxaOutrosBairros: null };

test("taxa vem do bairro escolhido, sem ligar para acento e maiúscula", () => {
  assert.equal(taxaDaEntrega(regras, "centro"), 5);
  assert.equal(taxaDaEntrega(regras, "JARDIM PAULISTA"), 8.5);
  assert.equal(taxaDaEntrega(regras, ""), undefined); // ainda não escolheu
  assert.equal(taxaDaEntrega(regras, "Vila Nova"), null); // não entrega fora da lista
  assert.equal(taxaDaEntrega({ ...regras, taxaOutrosBairros: 12 }, "Vila Nova"), 12);
  assert.equal(taxaDaEntrega({ bairros: [], taxaOutrosBairros: 6 }, "Qualquer"), 6); // taxa única
  assert.equal(taxaDaEntrega(null, "Qualquer"), 0); // loja sem regra: como antes
});

test("pedido mínimo conta só os itens", () => {
  assert.equal(faltaParaOMinimo(regras, 20), 10);
  assert.equal(faltaParaOMinimo(regras, 30), 0);
  assert.equal(faltaParaOMinimo(null, 1), 0);
  assert.equal(lerReais("5,50"), 5.5);
  assert.equal(lerReais("1.250,00"), 1250);
  assert.equal(lerReais(""), null);
});

test("mensagem para a loja mostra a taxa de entrega", () => {
  const m = mensagemDoPedidoParaALoja({ numero: 7, nomeCliente: "Ana", modo: "Entrega", endereco: "Rua A, 1 - Centro", itens: [{ nome: "Skol", quantidade: 6, subtotal: 30 }], taxaEntrega: 5, total: 35, pagamento: "Pagar na entrega" });
  assert.match(m, /Taxa de entrega — R\$\s5,00/);
  assert.match(m, /\*Total: R\$\s35,00\*/);
});

test("tela da dona vira o que a API recebe", () => {
  const f = formDasRegras(null, true);
  f.pedidoMinimo = "30,00";
  f.bairros = [{ bairro: " Centro ", taxa: "5" }, { bairro: "", taxa: "" }];
  f.entregaOutros = false;
  f.usarHorario = true;
  f.dias = f.dias.map((d, i) => ({ ...d, aberto: i === 5, abre: "18:00", fecha: "02:00" }));
  f.confirmarIdade = true;
  const r = regrasParaSalvar(f);
  assert.deepEqual(r, { regras: { pedidoMinimo: 30, bairros: [{ bairro: "Centro", taxa: 5 }], taxaOutrosBairros: null, horarios: [{ dia: 5, abre: "18:00", fecha: "02:00" }], confirmarIdade: true, tempoEntregaMin: null, tempoEntregaMax: null } });
});
