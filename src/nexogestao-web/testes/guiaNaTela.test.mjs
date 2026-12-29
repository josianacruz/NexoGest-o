// "Me mostra na tela": cada resposta traz o passo a passo, os botões e campos citados existem nas telas,
// o botão certo é achado pelo texto que aparece nele, e "como faço aqui?" responde sobre a tela aberta.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buscarDuvida, PERGUNTAS, perguntaSobreEstaTela, ramoDaLoja, respostasDaLoja, respostasDaTela } from "../src/lib/buscaDeDuvidas.ts";
import { melhorCandidato, nomesDoPasso, normalizarRotulo, notaDoTexto } from "../src/lib/guiaNaTela.ts";
import { AJUDA_DAS_TELAS } from "../src/lib/ajuda.ts";
import { passosDoTour } from "../src/lib/tour.ts";
import { podeAbrirRota } from "../src/lib/modulos.ts";
import { gruposVisiveis } from "../src/lib/menuDoSistema.ts";

const EMPRESAS = {
  salao: { modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Beleza", nicho: "BelezaServicos", papel: "Dono" },
  loja: { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros", papel: "Dono" },
};
const menuDe = (e) => gruposVisiveis(e).flatMap((g) => g.itens.map((i) => ({ href: i.href, rotulo: i.rotulo })));
const respostasDe = (nome) => {
  const e = EMPRESAS[nome];
  return respostasDaLoja(menuDe(e), passosDoTour(e, (h) => podeAbrirRota(h, e)), ramoDaLoja(e.tipoNegocio, e.modulos), AJUDA_DAS_TELAS);
};

test("acha o botão pelo texto, sem ligar para acento, emoji e sinais", () => {
  assert.equal(normalizarRotulo("+ Novo  Produto"), "novo produto");
  assert.equal(normalizarRotulo("📸 Criar Story"), "criar story");
  assert.equal(notaDoTexto("+ Novo produto", "Novo produto"), 3);
  assert.ok(notaDoTexto("Salvar produto", "Salvar produto") > notaDoTexto("Salvar produto e continuar", "Salvar produto"));
  assert.equal(notaDoTexto("Cancelar", "Salvar"), 0);
  assert.ok(notaDoTexto("Um cartão enorme com muito texto que fala de novo produto no meio de tudo", "Novo produto") < 1, "texto grande quase não conta");
  assert.deepEqual(nomesDoPasso("Preço de venda (R$)|Preço"), ["preco de venda r", "preco"]);
  assert.equal(melhorCandidato(["Preço de custo (R$)", "Markup (%)", "Preço de venda (R$)"], "Preço de venda (R$)|Preço"), 2, "prefere o primeiro nome");
  assert.equal(melhorCandidato(["Nome", "Preço"], "Preço de venda (R$)|Preço"), 1, "usa o reserva quando o preferido não está");
  assert.equal(melhorCandidato(["Fechar", "Voltar"], "Salvar"), -1);
});

test("toda resposta com botões vira passo a passo, e os cadastros mais pedidos ensinam os campos", () => {
  const loja = respostasDe("loja");
  const produto = loja.find((r) => r.id === "cadastrar-produto");
  assert.deepEqual(produto.passos.map((p) => p.rotulo.split("|")[0]), ["Novo produto", "Nome", "Preço de venda (R$)", "Salvar produto"]);
  assert.ok(produto.passos.some((p) => p.campo));
  const venda = loja.find((r) => r.id === "nova-venda");
  assert.deepEqual(venda.passos.map((p) => p.rotulo), ["Nova venda", "Finalizar venda"]);
  assert.match(venda.passos[1].texto, /Agora toque em Finalizar venda/);
  const dica = loja.find((r) => r.id.startsWith("dica-"));
  assert.ok(dica.passos[0].alvo, "dica do ? aponta o elemento marcado na tela");
  assert.ok(loja.filter((r) => r.id.startsWith("tela-")).every((r) => !r.passos), "resumo da tela não tem passo a passo");
});

test("os nomes dos passos escritos à mão existem no código das telas", () => {
  const arquivos = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(`${dir}/${e.name}`) : /\.tsx$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const codigo = arquivos(new URL("../src/app", import.meta.url).pathname).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  for (const f of PERGUNTAS)
    for (const p of f.guia ?? []) assert.ok(p.rotulo.split("|").some((nome) => codigo.includes(nome)), `${f.id}: "${p.rotulo}" não está em nenhuma tela`);
});

test("'como faço aqui?' é sobre a tela aberta", () => {
  assert.ok(perguntaSobreEstaTela("como faço aqui?"));
  assert.ok(perguntaSobreEstaTela("o que dá pra fazer nessa tela"));
  assert.ok(!perguntaSobreEstaTela("como cadastro produto"));
  const loja = respostasDe("loja");
  const daTela = respostasDaTela("/produtos", loja);
  assert.ok(daTela.length > 0 && daTela.length <= 4);
  assert.ok(daTela.every((r) => r.href === "/produtos"));
  assert.ok(!daTela[0].id.startsWith("tela-"), "perguntas frequentes primeiro");
  assert.deepEqual(respostasDaTela("/agenda", loja), [], "a loja não tem Agenda");
});

test("a tela aberta desempata a busca, sem mudar o que não tem nada a ver", () => {
  const loja = respostasDe("loja");
  assert.equal(buscarDuvida("como cadastro", loja, 3, "/clientes")[0]?.id, "cadastrar-cliente-geral");
  assert.equal(buscarDuvida("como cadastro", loja, 3, "/produtos")[0]?.id, "cadastrar-produto");
  assert.deepEqual(buscarDuvida("receita de bolo", loja, 3, "/produtos"), []);
});

test("o guia na tela não chama servidor e não guarda nada no aparelho", () => {
  for (const f of ["../src/app/_suave/GuiaNaTela.tsx", "../src/lib/guiaNaTela.ts"]) {
    const codigo = fs.readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(codigo, /fetch\(|api\(|localStorage|sessionStorage|XMLHttpRequest|https?:\/\//);
  }
});
