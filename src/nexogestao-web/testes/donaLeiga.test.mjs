// Melhorias para a dona leiga: busca de loja, aviso do código no login e Configurações.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { combinaComBusca } from "../src/lib/buscaDeLoja.ts";

const ler = (arquivo) => fs.readFileSync(new URL(arquivo, import.meta.url), "utf8");

test("busca de loja ignora acento e maiúscula", () => {
  assert.equal(combinaComBusca("salao", ["Salão da Ju"]), true);
  assert.equal(combinaComBusca("JU", ["Salão da Ju"]), true);
  assert.equal(combinaComBusca("padaria", ["Salão da Ju"]), false);
  assert.equal(combinaComBusca("", ["qualquer"]), true);
});

test("busca de loja acha pelo telefone, com ou sem máscara", () => {
  assert.equal(combinaComBusca("(16) 99123", ["5516991234567"]), true);
  assert.equal(combinaComBusca("x", [null, undefined]), false);
});

test("login avisa do código por e-mail no aparelho novo e pede para não passar para ninguém", () => {
  const codigo = ler("../src/app/login/page.tsx");
  assert.match(codigo, /código de 6 números para o seu e-mail/);
  assert.match(codigo, /Não passe esse código para ninguém/);
});

test("configurações têm o botão fixo Salvar alterações e explicam o app autenticador", () => {
  const barra = ler("../src/app/_suave/SalvarAlteracoes.tsx");
  assert.match(barra, /Salvar alterações/);
  assert.match(barra, /Você mudou algo e ainda não salvou/);
  const cfg = ler("../src/app/(suave)/configuracoes/page.tsx");
  assert.match(cfg, /O que é o app autenticador/);
  for (const id of ["nome", "whatsapp"]) assert.match(cfg, new RegExp(`usePendente\\("${id}"`));
  assert.match(ler("../src/app/_suave/HorarioDeTrabalho.tsx"), /usePendente\("horario"/);
  assert.match(ler("../src/app/_suave/pix/PixDaLojaForm.tsx"), /usePendente\("pix"/);
});

test("pausar a loja explica o que acontece antes de confirmar", () => {
  const codigo = ler("../src/app/(suave)/admin/novos-clientes/page.tsx");
  assert.doesNotMatch(codigo, /window\.confirm/);
  assert.match(codigo, /Nada é apagado/);
  assert.match(codigo, /Sim, pausar a loja/);
});

test("rodada 2: nomes simples no menu, sem perder a trava por ramo", async () => {
  const { GRUPOS_DO_MENU, gruposVisiveis } = await import("../src/lib/menuDoSistema.ts");
  const rotulo = (href) => GRUPOS_DO_MENU.flatMap((g) => g.itens).find((i) => i.href === href).rotulo;
  assert.equal(rotulo("/cobrancas"), "Quem me deve");
  assert.equal(rotulo("/interesses"), "Quem quer comprar");
  assert.equal(rotulo("/servicos"), "Meus serviços e preços");
  assert.equal(rotulo("/tabela-de-servicos"), "Mandar preços no WhatsApp");
  assert.equal(rotulo("/cardapio"), "Comidas e bebidas");
  const loja = { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio" };
  const nomes = gruposVisiveis(loja).flatMap((g) => g.itens.map((i) => i.rotulo));
  assert.ok(!nomes.includes("Comidas e bebidas") && !nomes.includes("Meus serviços e preços"));
});

test("rodada 2: botão apagado diz o que falta", async () => {
  const { motivoDeFechar, motivoDoNome } = await import("../src/lib/motivoDesligado.ts");
  const base = { semItens: false, precisaDeCliente: false, temCliente: false, fiado: false, temVencimento: false, erroNoValor: null };
  assert.equal(motivoDeFechar(base), null);
  assert.match(motivoDeFechar({ ...base, semItens: true }), /pelo menos um produto/);
  assert.match(motivoDeFechar({ ...base, semItens: true, oQue: "comanda" }), /comanda/);
  assert.match(motivoDeFechar({ ...base, precisaDeCliente: true }), /cliente/);
  assert.match(motivoDeFechar({ ...base, fiado: true }), /dia/);
  assert.equal(motivoDoNome("  "), "Falta o nome.");
  assert.equal(motivoDoNome("Ana"), null);
});

test("rodada 2: dinheiro sempre R$ 10,00 e nenhum toFixed com R$ nas telas", async () => {
  const { reais } = await import("../src/lib/dinheiro.ts");
  assert.match(reais(10), /^R\$\s10,00$/);
  assert.match(reais(1234.5), /^R\$\s1\.234,50$/);
  const telas = ["vendas", "comandas", "cobrancas", "agenda", "interesses", "produtos", "relatorios"];
  for (const t of telas) assert.doesNotMatch(ler(`../src/app/(suave)/${t}/page.tsx`), /R\$ (\{|\$\{)[^}]*toFixed\(2\)\}/, t);
});

test("rodada 2: caixa sem e-mail de quem abriu e com dinheiro e Pix separados", async () => {
  const { quemAbriu, entrouPorForma } = await import("../src/lib/caixa.ts");
  assert.equal(quemAbriu("josiana@exemplo.com"), null);
  assert.equal(quemAbriu("Josiana"), "Josiana");
  const formas = [{ forma: "Dinheiro", valor: 30 }, { forma: "Pix", valor: 20 }, { forma: "Crédito", valor: 5 }];
  assert.equal(entrouPorForma(formas, "Dinheiro"), 30);
  assert.equal(entrouPorForma(formas, "pix"), 20);
});

test("rodada 2: agenda sugere o próximo horário livre", async () => {
  const { proximoHorarioLivre } = await import("../src/lib/horarioTrabalho.ts");
  const j = { inicio: "08:00", fim: "12:00" };
  assert.equal(proximoHorarioLivre(j, 60, []), "08:00");
  assert.equal(proximoHorarioLivre(j, 60, [[480, 540]]), "09:00");
  assert.equal(proximoHorarioLivre(j, 60, [[480, 510]]), "08:30");
  assert.equal(proximoHorarioLivre(j, 60, [], 600), "10:30");
  assert.equal(proximoHorarioLivre(j, 60, [[480, 720]]), null);
});

test("rodada 2: categorias prontas do ramo no cadastro de produto", async () => {
  const { categoriasProntas } = await import("../src/lib/textosDoRamo.ts");
  assert.deepEqual(categoriasProntas("Alimentacao").slice(0, 3), ["Bebidas", "Lanches", "Porções"]);
  assert.ok(categoriasProntas("Loja", "Moda").includes("Roupas"));
});
