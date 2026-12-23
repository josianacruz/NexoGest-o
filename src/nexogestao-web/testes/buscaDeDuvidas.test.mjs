// Busca de dúvidas ("Tirar dúvida"): acha a resposta no manual do sistema, sem IA, só com telas do ramo da loja.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buscarDuvida, buscaDeDuvidasLigada, PERGUNTAS_DO_SALAO, respostasDaLoja, SUGESTOES_DO_SALAO } from "../src/lib/buscaDeDuvidas.ts";
import { AJUDA_DAS_TELAS } from "../src/lib/ajuda.ts";
import { passosDoTour, rotuloNoMenu } from "../src/lib/tour.ts";

const SALAO = { modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Beleza", nicho: "BelezaServicos" };
const LOJA = { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros" };

const doSalao = respostasDaLoja(passosDoTour(SALAO), "Beleza", AJUDA_DAS_TELAS, rotuloNoMenu);
const primeira = (pergunta) => buscarDuvida(pergunta, doSalao)[0]?.id;

test("acha a resposta escrita do jeito da dona", () => {
  assert.equal(primeira("como fecho a conta?"), "fechar-conta");
  assert.equal(primeira("onde mudo meu pix"), "mudar-pix");
  assert.equal(primeira("a cliente quer marcar sozinha"), "link-agendamento");
  assert.equal(primeira("como tiro dinheiro da gaveta"), "retirada");
  assert.equal(primeira("quanto faturei esse mês"), "quanto-ganhei");
  assert.equal(primeira("cliente me deve, como cobro no zap"), "cobrar-whatsapp");
  assert.equal(primeira("foto do cabelo antes"), "foto-antes");
  assert.equal(primeira("Como Cadastro Um Serviço"), "cadastrar-servico");
  assert.equal(primeira("lembrete"), "lembrete");
});

test("mostra o caminho do botão a partir do menu", () => {
  assert.deepEqual(buscarDuvida("como fecho a conta", doSalao)[0].caminho, ["Menu", "Contas", "Fechar conta"]);
  assert.deepEqual(buscarDuvida("mudar pix", doSalao)[0].caminho, ["Menu", "Configurações", "Pix da loja"]);
});

test("não inventa: sem resposta no manual, devolve nada", () => {
  for (const q of ["receita de bolo", "abc xyz", "", "   ", "como faço uma comanda"]) assert.deepEqual(buscarDuvida(q, doSalao), [], q);
});

test("no máximo 3 respostas, sem repetir o mesmo caminho", () => {
  for (const q of ["fechar", "cliente", "caixa", "whatsapp", "foto"]) {
    const r = buscarDuvida(q, doSalao);
    assert.ok(r.length <= 3, q);
    assert.equal(new Set(r.map((x) => x.caminho.join(">"))).size, r.length, q);
  }
});

test("salão só recebe respostas de telas e textos do salão", () => {
  const telas = new Set(passosDoTour(SALAO).map((p) => p.href));
  for (const r of doSalao) {
    assert.ok(telas.has(r.href), `${r.id} aponta para ${r.href}`);
    assert.doesNotMatch(`${r.pergunta} ${r.resposta} ${r.caminho.join(" ")}`, /comanda|lanche[^z]|pratos|nova venda|produto|código de barras/i, r.id);
  }
});

test("toda pergunta frequente do salão aponta para uma tela que o salão tem", () => {
  const telas = new Set(passosDoTour(SALAO).map((p) => p.href));
  for (const f of PERGUNTAS_DO_SALAO) assert.ok(telas.has(f.href), `${f.id}: ${f.href}`);
  assert.equal(new Set(PERGUNTAS_DO_SALAO.map((f) => f.id)).size, PERGUNTAS_DO_SALAO.length);
  for (const id of SUGESTOES_DO_SALAO) assert.ok(PERGUNTAS_DO_SALAO.some((f) => f.id === id), id);
});

test("os botões citados nas respostas existem na ajuda da tela", () => {
  const titulos = new Set(Object.values(AJUDA_DAS_TELAS).flat().map((d) => d.titulo));
  const semDica = new Set(["Configurações da agenda", "Link de agendamento", "Pix da loja", "Aniversariantes", "Criar promoção", "Novo cliente", "Buscar"]);
  for (const f of PERGUNTAS_DO_SALAO) for (const b of f.botoes ?? []) assert.ok(titulos.has(b) || semDica.has(b), `${f.id}: ${b}`);
});

test("por enquanto só o salão tem o botão; os outros ramos não mudam", () => {
  assert.equal(buscaDeDuvidasLigada("Beleza"), true);
  assert.equal(buscaDeDuvidasLigada("Saude"), true);
  for (const t of ["Alimentacao", "Comercio", "Servicos", null]) assert.equal(buscaDeDuvidasLigada(t), false);
  assert.deepEqual(respostasDaLoja(passosDoTour(LOJA), "Comercio", AJUDA_DAS_TELAS, rotuloNoMenu), []);
});

test("a busca não chama servidor nem IA (a pergunta não sai do aparelho)", () => {
  for (const arquivo of ["../src/lib/buscaDeDuvidas.ts", "../src/app/_suave/TirarDuvida.tsx"]) {
    const codigo = fs.readFileSync(new URL(arquivo, import.meta.url), "utf8");
    assert.doesNotMatch(codigo, /fetch\(|api\(|localStorage|sessionStorage|XMLHttpRequest/, arquivo);
  }
});
