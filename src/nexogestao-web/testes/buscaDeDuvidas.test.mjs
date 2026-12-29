// Tirar dúvida: acha a resposta no manual do sistema, sem IA, em todos os ramos, só com telas e textos do ramo
// da loja. Consultas dos dados da loja: só as telas que a loja tem, e o texto sai da resposta da própria API.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  acharConsulta,
  buscarDuvida,
  consultasDaLoja,
  enderecoDaConsulta,
  FORA_DO_RAMO,
  lerConsulta,
  manualParaIa,
  PERGUNTAS,
  ramoDaLoja,
  respostasDaLoja,
  SUGESTOES,
  sugestoesDaLoja,
} from "../src/lib/buscaDeDuvidas.ts";
import { AJUDA_DAS_TELAS } from "../src/lib/ajuda.ts";
import { passosDoTour } from "../src/lib/tour.ts";
import { podeAbrirRota } from "../src/lib/modulos.ts";
import { gruposVisiveis } from "../src/lib/menuDoSistema.ts";

const EMPRESAS = {
  salao: { modulos: ["Clientes", "Agenda", "Servicos", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Beleza", nicho: "BelezaServicos", papel: "Dono" },
  loja: { modulos: ["Clientes", "Produtos", "Vendas", "Cobrancas", "Marketing", "Interesses", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Outros", papel: "Dono" },
  deposito: { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro", "Deposito"], comandasHabilitadas: true, tipoNegocio: "Comercio", nicho: "Alimentos", papel: "Dono" },
  comida: { modulos: ["Clientes", "Produtos", "Vendas", "Comandas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Alimentacao", nicho: "Alimentos", papel: "Dono" },
  servicos: { modulos: ["Clientes", "Agenda", "Servicos", "Vendas", "Cobrancas", "Marketing", "Financeiro"], comandasHabilitadas: true, tipoNegocio: "Servicos", nicho: "Outros", papel: "Dono" },
};

const menuDe = (e) => gruposVisiveis(e).flatMap((g) => g.itens.map((i) => ({ href: i.href, rotulo: i.rotulo })));
const respostasDe = (nome) => {
  const e = EMPRESAS[nome];
  return respostasDaLoja(menuDe(e), passosDoTour(e, (h) => podeAbrirRota(h, e)), ramoDaLoja(e.tipoNegocio, e.modulos), AJUDA_DAS_TELAS);
};
const primeira = (nome, pergunta) => buscarDuvida(pergunta, respostasDe(nome))[0]?.id;

test("cada empresa de teste cai no ramo certo", () => {
  for (const [nome, e] of Object.entries(EMPRESAS)) assert.equal(ramoDaLoja(e.tipoNegocio, e.modulos), nome);
  assert.equal(ramoDaLoja("Saude", []), "salao");
  assert.equal(ramoDaLoja(null, []), "outro");
});

test("salão: acha a resposta escrita do jeito da dona", () => {
  assert.equal(primeira("salao", "como fecho a conta?"), "fechar-conta");
  assert.equal(primeira("salao", "onde mudo meu pix"), "mudar-pix");
  assert.equal(primeira("salao", "a cliente quer marcar sozinha"), "link-agendamento");
  assert.equal(primeira("salao", "como tiro dinheiro da gaveta"), "retirada");
  assert.equal(primeira("salao", "cliente me deve, como cobro no zap"), "cobrar-whatsapp");
  assert.equal(primeira("salao", "foto do cabelo antes"), "foto-antes");
  assert.equal(primeira("salao", "Como Cadastro Um Serviço"), "cadastrar-servico");
});

test("loja: produto, venda, Story, fiado e estoque", () => {
  assert.equal(primeira("loja", "como cadastro produto"), "cadastrar-produto");
  assert.equal(primeira("loja", "como faço uma venda"), "nova-venda");
  assert.equal(primeira("loja", "como cria story"), "story-produto");
  assert.equal(primeira("loja", "vender fiado"), "venda-fiado");
  assert.equal(primeira("loja", "mudar o estoque"), "mudar-estoque");
  assert.equal(primeira("loja", "preço de kit 2 por 25"), "preco-por-quantidade");
  assert.equal(primeira("loja", "como recebo no pix qr code"), "pix-venda");
});

test("depósito: entrada de mercadoria, copão, cascos, entrega e boleto", () => {
  assert.equal(primeira("deposito", "chegou mercadoria como dou entrada"), "entrada-deposito");
  assert.equal(primeira("deposito", "como cadastro copão de whisky"), "copao-combo");
  assert.equal(primeira("deposito", "cliente levou casco"), "cascos");
  assert.equal(primeira("deposito", "venda para entregar com motoboy"), "venda-entrega");
  assert.equal(primeira("deposito", "anotar boleto"), "contas-a-pagar");
  assert.equal(primeira("deposito", "inventário do mês"), "inventario");
});

test("lanchonete: comanda, pedido pelo site, cozinha e cardápio", () => {
  assert.equal(primeira("comida", "como abro comanda da mesa"), "abrir-comanda");
  assert.equal(primeira("comida", "como fecho a comanda"), "fechar-comanda");
  assert.equal(primeira("comida", "cliente fazer pedido pelo site"), "pedido-pelo-site");
  assert.equal(primeira("comida", "dividir a conta"), "dividir-conta");
  assert.equal(primeira("comida", "arte do cardápio"), "criar-cardapio-arte");
});

test("mostra o caminho do botão a partir do menu", () => {
  assert.deepEqual(buscarDuvida("como fecho a conta", respostasDe("salao"))[0].caminho, ["Menu", "Contas", "Fechar conta"]);
  assert.deepEqual(buscarDuvida("mudar pix", respostasDe("loja"))[0].caminho, ["Menu", "Configurações", "Pix da loja"]);
  assert.deepEqual(buscarDuvida("pedido pelo site", respostasDe("comida"))[0].caminho, ["Menu", "Comandas", "🌐 Pedidos pelo site", "Salvar"]);
  assert.deepEqual(buscarDuvida("caixas de outros dias", respostasDe("loja"))[0].caminho, ["Menu", "Caixa", "Histórico"]);
});

test("não inventa: sem resposta no manual, devolve nada", () => {
  for (const nome of Object.keys(EMPRESAS)) for (const q of ["receita de bolo", "abc xyz", "", "   "]) assert.deepEqual(buscarDuvida(q, respostasDe(nome)), [], `${nome}: ${q}`);
  assert.deepEqual(buscarDuvida("como faço uma comanda", respostasDe("salao")), []);
  assert.equal(buscarDuvida("como cria story", respostasDe("deposito"))[0]?.id === "story-produto", false);
});

test("no máximo 3 respostas, sem repetir o mesmo caminho", () => {
  for (const nome of Object.keys(EMPRESAS))
    for (const q of ["fechar", "cliente", "caixa", "whatsapp", "produto", "estoque"]) {
      const r = buscarDuvida(q, respostasDe(nome));
      assert.ok(r.length <= 3, `${nome}: ${q}`);
      assert.equal(new Set(r.map((x) => x.caminho.join(">"))).size, r.length, `${nome}: ${q}`);
    }
});

test("trava por ramo: cada loja só recebe telas e textos do próprio ramo", () => {
  for (const nome of Object.keys(EMPRESAS)) {
    const telas = new Set(menuDe(EMPRESAS[nome]).map((t) => t.href));
    for (const r of respostasDe(nome)) {
      const entrada = PERGUNTAS.find((f) => f.id === r.id)?.via ?? r.href;
      assert.ok(telas.has(entrada), `${nome}: ${r.id} aponta para ${r.href}`);
      if (FORA_DO_RAMO[nome]) assert.doesNotMatch(`${r.pergunta} ${r.resposta} ${r.caminho.join(" ")}`, FORA_DO_RAMO[nome], `${nome}: ${r.id}`);
    }
  }
});

test("função Caixa não recebe respostas de telas de gestão", () => {
  const e = { ...EMPRESAS.loja, papel: "Caixa" };
  const r = respostasDaLoja(menuDe(e), passosDoTour(e), "loja", AJUDA_DAS_TELAS);
  for (const x of r) assert.ok(!["/produtos", "/relatorios", "/marketing", "/configuracoes"].includes(x.href), x.id);
  assert.deepEqual(consultasDaLoja(menuDe(e)).map((c) => c.id), ["quem-me-deve"]);
});

test("perguntas frequentes: ids únicos, sugestões existentes e cada ramo tem as suas", () => {
  assert.equal(new Set(PERGUNTAS.map((f) => f.id)).size, PERGUNTAS.length);
  for (const [ramo, ids] of Object.entries(SUGESTOES)) for (const id of ids) assert.ok(PERGUNTAS.some((f) => f.id === id), `${ramo}: ${id}`);
  for (const nome of Object.keys(EMPRESAS)) assert.ok(sugestoesDaLoja(nome, respostasDe(nome)).length >= 4, nome);
});

test("os botões citados nas perguntas existem no código das telas", () => {
  const arquivos = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? arquivos(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : []));
  const codigo = arquivos(new URL("../src", import.meta.url).pathname).map((f) => fs.readFileSync(f, "utf8")).join("\n");
  const ajuda = new Set(Object.values(AJUDA_DAS_TELAS).flat().map((d) => d.titulo));
  for (const f of PERGUNTAS) for (const b of f.botoes ?? []) assert.ok(ajuda.has(b) || codigo.includes(b), `${f.id}: botão "${b}" não está em nenhuma tela`);
});

test("consultas: só aparecem as telas que a loja tem", () => {
  const ids = (nome) => consultasDaLoja(menuDe(EMPRESAS[nome])).map((c) => c.id).sort();
  assert.deepEqual(ids("salao"), ["agenda-hoje", "mais-vendido", "quem-me-deve", "vendas-hoje", "vendas-mes", "vendas-semana"]);
  assert.deepEqual(ids("loja"), ["estoque-baixo", "mais-vendido", "quem-me-deve", "vendas-hoje", "vendas-mes", "vendas-semana"]);
});

test("consultas: acha a pergunta do jeito da dona", () => {
  const c = consultasDaLoja(menuDe(EMPRESAS.loja));
  assert.equal(acharConsulta("quanto vendi hoje", c)?.id, "vendas-hoje");
  assert.equal(acharConsulta("quanto vendi essa semana", c)?.id, "vendas-semana");
  assert.equal(acharConsulta("quanto vendi", c)?.id, "vendas-mes");
  assert.equal(acharConsulta("faturamento do mês", c)?.id, "vendas-mes");
  assert.equal(acharConsulta("qual produto mais vendido", c)?.id, "mais-vendido");
  assert.equal(acharConsulta("quem me deve", c)?.id, "quem-me-deve");
  assert.equal(acharConsulta("o que está acabando no estoque", c)?.id, "estoque-baixo");
  assert.equal(acharConsulta("como cadastro produto", c), null);
  assert.equal(acharConsulta("hoje", c), null);
  assert.equal(acharConsulta("quem eu atendo hoje", c), null); // loja não tem agenda
});

test("consultas: endereços só da própria empresa (o caminho começa dentro de /api/empresas/{id})", () => {
  for (const c of consultasDaLoja(menuDe(EMPRESAS.salao))) {
    const e = enderecoDaConsulta(c.id, "2026-12-29");
    assert.match(e, /^\/(relatorios|contas-receber|produtos|agendamentos)/);
    assert.doesNotMatch(e, /empresas|http/);
  }
  assert.equal(enderecoDaConsulta("agenda-hoje", "2026-12-29"), "/agendamentos?inicio=2026-12-29&fim=2026-12-29");
});

test("manual para a IA: só como usar o sistema, sem repetir", () => {
  const m = manualParaIa(respostasDe("loja"));
  assert.ok(m.length > 20 && m.length <= 150);
  assert.equal(new Set(m.map((t) => t.id)).size, m.length);
  for (const t of m) assert.ok(t.caminho.startsWith("Menu"), t.id);
});

test("consultas: frases curtas a partir da resposta da API", () => {
  assert.deepEqual(lerConsulta("vendas-hoje", { totalVendido: 150.5, quantidadeVendas: 3, totalRecebido: 100, faltaReceber: 50 }, "loja").linhas, [
    "Você vendeu R$ 150,50 hoje, em 3 vendas.",
    "Recebeu R$ 100,00 no período.",
    "Falta receber R$ 50,00 no fiado, somando todos os dias.",
  ]);
  assert.equal(lerConsulta("vendas-mes", { totalVendido: 0, quantidadeVendas: 0, totalRecebido: 0 }, "loja").vazio, true);
  assert.deepEqual(lerConsulta("mais-vendido", { produtosMaisVendidos: [{ produtoNome: "Mini Jesus", quantidade: 7, totalVendido: 84 }] }, "loja").linhas, ["1. Mini Jesus: 7 unidades, R$ 84,00"]);
  assert.deepEqual(lerConsulta("mais-vendido", { servicosMaisFeitos: [{ servicoNome: "Escova", quantidade: 1, totalVendido: 60 }] }, "salao").linhas, ["1. Escova: 1 vez, R$ 60,00"]);
  const devem = lerConsulta("quem-me-deve", [
    { clienteNome: "Ana", valorPendente: 30, status: "VENCIDO" },
    { clienteNome: "Ana", valorPendente: 20, status: "PENDENTE" },
    { clienteNome: "Bia", valorPendente: 10, status: "PENDENTE" },
    { clienteNome: "Caio", valorPendente: 99, status: "PAGO" },
  ], "loja").linhas;
  assert.deepEqual(devem, ["2 pessoas devem R$ 60,00 no total.", "Ana: R$ 50,00 (vencido)", "Bia: R$ 10,00"]);
  const estoque = lerConsulta("estoque-baixo", [
    { nome: "Jesus", estoque: 2, estoqueMinimo: 5, ativo: true },
    { nome: "Folha", estoque: 0, estoqueMinimo: 0, ativo: true },
    { nome: "Saquinho", estoque: 50, estoqueMinimo: 5, ativo: true },
    { nome: "Kit", estoque: 0, estoqueMinimo: 0, ativo: true, ehCombo: true },
    { nome: "Velho", estoque: 0, estoqueMinimo: 0, ativo: false },
  ], "loja").linhas;
  assert.deepEqual(estoque, ["Folha: acabou", "Jesus: restam 2 (mínimo 5)"]);
  assert.deepEqual(lerConsulta("agenda-hoje", [
    { dataHora: "2026-12-29T14:30:00Z", clienteNome: "Ana", servicoNome: "Escova", status: "Agendado" },
    { dataHora: "2026-12-29T16:00:00Z", clienteNome: "Bia", servicoNome: "Corte", status: "Cancelado" },
  ], "salao").linhas, ["1 horário marcado hoje.", "14:30 Ana, Escova"]);
});

test("a busca não chama servidor nem IA; a consulta usa só a API da própria loja", () => {
  const lib = fs.readFileSync(new URL("../src/lib/buscaDeDuvidas.ts", import.meta.url), "utf8");
  assert.doesNotMatch(lib, /fetch\(|api\(|localStorage|sessionStorage|XMLHttpRequest|https?:\/\//);
  const tela = fs.readFileSync(new URL("../src/app/_suave/TirarDuvida.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(tela, /fetch\(|localStorage|sessionStorage|XMLHttpRequest|https?:\/\//);
  const chamadas = tela.match(/api\([^,)]*/g) ?? [];
  assert.deepEqual(chamadas.map((c) => c.replace(/\s/g, "")).sort(), ['api("/ajuda/perguntar"', "api(enderecoDaConsulta(consulta.id"].sort(), "só a consulta da loja e a ajuda com IA do próprio servidor");
});

import { conversaSocial, fala, saudacao } from "../src/lib/buscaDeDuvidas.ts";

test("assistente fala como gente, mas nunca diz que é uma pessoa", () => {
  assert.equal(saudacao("Josiana", 15).startsWith("Boa tarde, Josiana! Eu sou a assistente do NexoGestão"), true);
  assert.equal(saudacao(null, 9).startsWith("Bom dia! "), true);
  assert.match(conversaSocial("você é humana?", 0), /assistente virtual do NexoGestão, um programa, não uma pessoa/);
  assert.match(conversaSocial("é robô?", 1), /não uma pessoa/);
  assert.match(conversaSocial("obrigada!", 2), /nada|Imagina/);
  assert.match(conversaSocial("oi, tudo bem?", 0), /Oi|Olá/);
  assert.equal(conversaSocial("como faço uma venda", 0), null);
  assert.equal(conversaSocial("oi como faço venda no pix", 0), null);
  // As frases variam para não soar repetidas.
  assert.notEqual(fala.abertura(0), fala.abertura(1));
  assert.notEqual(fala.naoAchei(0), fala.naoAchei(1));
  for (const f of [fala.abertura, fala.convite, fala.antesDaConsulta, fala.naoAchei, fala.talvez]) for (const n of [0, 1, 2, 3, 99]) assert.doesNotMatch(f(n), /sou (uma )?(pessoa|humana)/i);
});
