// Leitor de código de barras (câmera, leitor USB ou digitado) na venda, na comanda e no cadastro.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  acharPorCodigo,
  digitoVerificadorOk,
  erroDoCodigo,
  leituraRepetida,
  mudarQuantidadeNoCarrinho,
  nomeDaSugestao,
  normalizarCodigo,
  somarNoCarrinho,
  urlDaSugestao,
} from "../src/lib/codigoBarras.ts";

test("limpa espaço e Enter do leitor USB e mantém zero à esquerda", () => {
  assert.equal(normalizarCodigo(" 0789 4900011517\r\n"), "07894900011517");
  assert.equal(normalizarCodigo("ab-12"), "AB-12");
  assert.equal(normalizarCodigo(undefined), "");
});

test("aceita EAN e código interno, recusa texto estranho e código gigante", () => {
  assert.equal(erroDoCodigo("7894900011517"), null);
  assert.equal(erroDoCodigo("LOJA-001"), null);
  assert.ok(erroDoCodigo(""));
  assert.ok(erroDoCodigo("789 49"));
  assert.ok(erroDoCodigo("X".repeat(33)));
});

test("dígito verificador pega leitura torta da câmera", () => {
  assert.equal(digitoVerificadorOk("7894900011517"), true); // EAN-13 certo
  assert.equal(digitoVerificadorOk("7894900011518"), false); // último dígito trocado
  assert.equal(digitoVerificadorOk("96385074"), true); // EAN-8
  assert.equal(digitoVerificadorOk("036000291452"), true); // UPC-A
  assert.equal(digitoVerificadorOk("LOJA-001"), true); // código da loja não tem essa conta
  assert.equal(digitoVerificadorOk("12345"), true);
});

test("acha o produto pelo código, sem confundir com produto sem código", () => {
  const produtos = [
    { id: 1, nome: "Sem código", preco: 2 },
    { id: 2, nome: "Coca 2L", preco: 12, codigoBarras: "7894900011517" },
  ];
  assert.equal(acharPorCodigo(produtos, " 7894900011517 ")?.id, 2);
  assert.equal(acharPorCodigo(produtos, "000"), undefined);
  assert.equal(acharPorCodigo(produtos, ""), undefined);
});

test("ler de novo soma na mesma linha e o último lido sobe para o topo", () => {
  const coca = { id: 2, nome: "Coca 2L", preco: 12 };
  const agua = { id: 3, nome: "Água", preco: 3 };
  let c = somarNoCarrinho([], coca);
  c = somarNoCarrinho(c, agua);
  c = somarNoCarrinho(c, coca);
  assert.deepEqual(c.map((i) => [i.produtoId, i.quantidade]), [[2, 2], [3, 1]]);
  assert.equal(c[0].precoUnitario, 12);
});

test("botões + e −; zero tira a linha", () => {
  let c = somarNoCarrinho([], { id: 2, nome: "Coca", preco: 12 });
  c = mudarQuantidadeNoCarrinho(c, 2, 1);
  assert.equal(c[0].quantidade, 2);
  c = mudarQuantidadeNoCarrinho(c, 2, -2);
  assert.deepEqual(c, []);
});

test("câmera parada no mesmo código não conta várias vezes", () => {
  const ultima = { codigo: "7894900011517", quando: 1000 };
  assert.equal(leituraRepetida(ultima, "7894900011517", 1500), true);
  assert.equal(leituraRepetida(ultima, "7894900011517", 3000), false);
  assert.equal(leituraRepetida(ultima, "96385074", 1100), false);
  assert.equal(leituraRepetida(null, "96385074", 1100), false);
});

test("sugestão de nome só para código de mercado, e só o código vai na consulta", () => {
  assert.equal(urlDaSugestao("LOJA-001"), null);
  assert.equal(urlDaSugestao("123"), null);
  const url = urlDaSugestao("7894900011517");
  assert.ok(url.startsWith("https://world.openfoodfacts.org/api/v2/product/7894900011517.json"));
});

test("monta o nome da sugestão sem repetir marca e tamanho", () => {
  assert.equal(
    nomeDaSugestao({ status: 1, product: { product_name_pt: "Refrigerante", brands: "Coca-Cola,The Coca-Cola Company", quantity: "2 L" } }),
    "Refrigerante Coca-Cola 2 L",
  );
  assert.equal(nomeDaSugestao({ status: 1, product: { product_name: "Coca-Cola 2 L", brands: "Coca-Cola", quantity: "2 L" } }), "Coca-Cola 2 L");
  assert.equal(nomeDaSugestao({ status: 0 }), null);
  assert.equal(nomeDaSugestao({ status: 1, product: {} }), null);
  assert.equal(nomeDaSugestao(null), null);
});

test("nome digitado no campo do código acha o produto pelo nome, e não vira código novo", async () => {
  const { buscarPorCodigoOuNome, pareceCodigo } = await import("../src/lib/codigoBarras.ts");
  const produtos = [
    { id: 1, nome: "Jesus", preco: 15 },
    { id: 2, nome: "Coca-Cola 2 L", preco: 12, codigoBarras: "7894900011517" },
    { id: 3, nome: "Coca-Cola Lata", preco: 6 },
    { id: 4, nome: "Pão de Queijo", preco: 4 },
  ];
  const r = buscarPorCodigoOuNome(produtos, "Jesus");
  assert.equal(r.tipo, "produto");
  assert.equal(r.produto.id, 1);
  assert.equal(buscarPorCodigoOuNome(produtos, "jesus ").produto.id, 1);
  assert.equal(buscarPorCodigoOuNome(produtos, "pao de qu").produto.id, 4); // sem acento e pelo começo
  assert.equal(buscarPorCodigoOuNome(produtos, " 7894900011517 ").produto.id, 2);
  const varios = buscarPorCodigoOuNome(produtos, "coca");
  assert.equal(varios.tipo, "varios");
  assert.deepEqual(varios.produtos.map((p) => p.id), [2, 3]);
  // Só código desconhecido oferece cadastro; nome desconhecido não.
  assert.deepEqual(buscarPorCodigoOuNome(produtos, "7891000100103"), { tipo: "codigoNovo", codigo: "7891000100103" });
  assert.deepEqual(buscarPorCodigoOuNome(produtos, "Maria"), { tipo: "nada" });
  assert.deepEqual(buscarPorCodigoOuNome(produtos, "Bolo de Fubá"), { tipo: "nada" });
  assert.deepEqual(buscarPorCodigoOuNome(produtos, ""), { tipo: "nada" });
  assert.equal(pareceCodigo("LOJA-01"), true);
  assert.equal(pareceCodigo("JESUS"), false);
  assert.equal(pareceCodigo("12"), false);
});

test("código que já é de outro produto é apontado; o próprio produto em edição não conta", async () => {
  const { produtoComMesmoCodigo } = await import("../src/lib/codigoBarras.ts");
  const produtos = [
    { id: 1, nome: "Jesus", preco: 15, codigoBarras: "7894900011517" },
    { id: 2, nome: "Folha", preco: 2 },
  ];
  assert.equal(produtoComMesmoCodigo(produtos, " 7894900011517 ", null)?.nome, "Jesus"); // digitado com espaço
  assert.equal(produtoComMesmoCodigo(produtos, "7894900011517", 1), undefined); // editando o próprio Jesus
  assert.equal(produtoComMesmoCodigo(produtos, "7894900011517", 2)?.nome, "Jesus"); // Folha tentando pegar o código
  assert.equal(produtoComMesmoCodigo(produtos, "", null), undefined);
  assert.equal(produtoComMesmoCodigo(produtos, undefined, null), undefined);
});
