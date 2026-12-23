// Story de produto: cores tiradas da foto, texto sempre legível e o link indo junto na mensagem.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PALETA_STORY_PADRAO,
  contraste,
  coresDosPixels,
  linkDoProduto,
  linkDoWhatsApp,
  mensagemDoProduto,
  paletaDoStory,
  FRASE_DO_STORY,
  MARGEM_SEGURA_STORY,
  ladoDaFotoDoProduto,
} from "../src/lib/storyProduto.ts";

// Foto de mentira: uma lista de pixels RGBA repetidos.
function foto(...partes) {
  const px = [];
  for (const [r, g, b, vezes] of partes) for (let i = 0; i < vezes; i++) px.push(r, g, b, 255);
  return px;
}

test("acha o fundo escuro e a cor viva da foto", () => {
  // azul-marinho ocupa quase tudo, um laranja vivo aparece num pedaço
  const { escura, viva } = coresDosPixels(foto([20, 30, 70, 800], [240, 120, 30, 200], [200, 200, 200, 300]));
  assert.ok(escura);
  assert.ok(viva);
  const [r, , b] = [1, 3, 5].map((i) => parseInt(escura.slice(i, i + 2), 16));
  assert.ok(b > r, "o fundo puxa para o azul da foto");
  const [vr, , vb] = [1, 3, 5].map((i) => parseInt(viva.slice(i, i + 2), 16));
  assert.ok(vr > vb, "o destaque puxa para o laranja da foto");
});

test("ignora a parte transparente da foto", () => {
  const px = [255, 0, 0, 0, 255, 0, 0, 0];
  assert.deepEqual(coresDosPixels(px), { escura: null, viva: null });
});

test("cada foto dá uma paleta diferente", () => {
  const azul = paletaDoStory(coresDosPixels(foto([20, 30, 90, 900], [80, 160, 240, 100])));
  const verde = paletaDoStory(coresDosPixels(foto([15, 60, 30, 900], [120, 220, 90, 100])));
  assert.notEqual(azul.fundo, verde.fundo);
  assert.notEqual(azul.destaque, verde.destaque);
});

test("o texto sempre dá para ler, até com foto bem clara", () => {
  const casos = [
    coresDosPixels(foto([250, 250, 245, 900], [255, 230, 120, 100])), // foto quase branca
    coresDosPixels(foto([10, 10, 10, 1000])), // foto preta
    coresDosPixels(foto([128, 128, 128, 1000])), // foto cinza
    { escura: "#ffe0e0", viva: "#ffd1dc" }, // tudo claro
  ];
  for (const cores of casos) {
    const p = paletaDoStory(cores);
    assert.ok(contraste(p.texto, p.fundo) >= 7, `nome legível sobre ${p.fundo}`);
    assert.ok(contraste(p.textoNoDestaque, p.destaque) >= 4.5, `preço legível sobre ${p.destaque}`);
    assert.ok(contraste(p.destaque, p.fundo) >= 3, `selo do preço aparece sobre ${p.fundo}`);
  }
});

test("sem foto, usa a paleta padrão", () => {
  assert.deepEqual(paletaDoStory({ escura: null, viva: null }), PALETA_STORY_PADRAO);
});

test("a mensagem leva o produto, o preço e o link no fim", () => {
  const link = linkDoProduto("https://nexo.vercel.app/", "92a29738f122c5ae", "Mini Jesus");
  assert.equal(link, "https://nexo.vercel.app/p/mini-jesus-92a29738");
  assert.equal(linkDoProduto("https://nexo.vercel.app", "92a29738f1", "Água & Pão!"), "https://nexo.vercel.app/p/agua-pao-92a29738");
  const msg = mensagemDoProduto(" Jesus ", 15, link);
  assert.match(msg, /^✨ Jesus por R\$\s15,00/);
  assert.ok(msg.trimEnd().endsWith(link), "o link fica no fim, para virar clicável");
  assert.ok(!/loja/i.test(msg), "sem nome da loja");
  const zap = linkDoWhatsApp(msg);
  assert.ok(zap.startsWith("https://wa.me/?text="));
  assert.equal(decodeURIComponent(zap.split("text=")[1]), msg);
});

test("a frase da arte é de Story", () => {
  assert.match(FRASE_DO_STORY, /link/i);
});

// ---------- Promoção ----------
import { paletaDaPromocao, ofertasValidas, textoDaOferta, mensagemDaPromocao, exemplosDaPromocao, PALETA_PROMOCAO_PADRAO } from "../src/lib/storyProduto.ts";

test("promoção: fundo com a cor viva da foto e tudo legível", () => {
  const casos = [
    { escura: "#14205a", viva: "#f07820" }, // azul com laranja
    { escura: "#2a1010", viva: "#ff4d6d" }, // rosa forte
    { escura: "#202020", viva: "#ffe14d" }, // amarelo (faixa vira branca)
    { escura: "#f5f5f0", viva: null }, // foto clara e sem cor
  ];
  for (const cores of casos) {
    const p = paletaDaPromocao(cores);
    assert.ok(contraste(p.texto, p.fundo) >= 4.5, `nome legível sobre ${p.fundo}`);
    assert.ok(contraste(p.textoNoPreco, p.preco) >= 4.5, `preço legível sobre ${p.preco}`);
    assert.ok(contraste(p.preco, p.fundo) >= 3, `selo do preço aparece sobre ${p.fundo}`);
    assert.ok(contraste(p.faixa, p.fundo) >= 3, `faixa aparece sobre ${p.fundo}`);
    assert.ok(contraste(p.textoNaFaixa, p.faixa) >= 4.5, "chamada legível na faixa");
  }
  assert.deepEqual(paletaDaPromocao({ escura: null, viva: null }), PALETA_PROMOCAO_PADRAO);
});

test("promoção: ofertas incompletas ou repetidas ficam de fora", () => {
  const ofertas = ofertasValidas([
    { quantidade: 3, preco: 33 },
    { quantidade: 2, preco: 25 },
    { quantidade: 2, preco: 24 }, // repetida
    { quantidade: 1, preco: 15 }, // 1 unidade não é oferta
    { quantidade: 4, preco: null },
  ]);
  assert.deepEqual(ofertas, [
    { quantidade: 2, preco: 25 },
    { quantidade: 3, preco: 33 },
  ]);
  assert.match(textoDaOferta(ofertas[0]), /^2 por R\$\s25,00$/);
});

test("promoção: mensagem com chamada, ofertas e link no fim", () => {
  const msg = mensagemDaPromocao({ nome: "Combo Jesus", preco: 15, frase: "Só hoje!", ofertas: [{ quantidade: 2, preco: 25 }], link: "https://x.app/interesse/t" });
  assert.match(msg, /^Só hoje! ✨ Combo Jesus por R\$\s15,00/);
  assert.match(msg, /Leve 2 por R\$\s25,00/);
  assert.ok(msg.endsWith("https://x.app/interesse/t"));
  assert.ok(!mensagemDaPromocao({ nome: "A", preco: 1 }).includes("link"));
});

test("promoção: exemplos dos campos seguem o ramo da loja", () => {
  assert.match(exemplosDaPromocao("Alimentos", true).nome, /X-Bacon/);
  for (const nicho of ["Outros", "Moda", "BelezaServicos", undefined]) {
    const ex = exemplosDaPromocao(nicho, true);
    assert.ok(!/bacon|hamb|pão|carne/i.test(ex.nome + ex.descricao), `sem lanche em ${nicho}`);
  }
  assert.match(exemplosDaPromocao("BelezaServicos", false).nome, /Corte/);
});

test("arte com preço por quantidade: todos ou só o escolhido", async () => {
  const { precosDaArte, textoDosPrecos, mensagemDoProduto } = await import("../src/lib/storyProduto.ts");
  const faixas = [{ quantidade: 2, preco: 25 }];
  assert.deepEqual(precosDaArte(15, faixas, "todos"), [{ quantidade: 1, preco: 15 }, { quantidade: 2, preco: 25 }]);
  assert.deepEqual(precosDaArte(15, faixas, 2), [{ quantidade: 2, preco: 25 }]);
  assert.deepEqual(precosDaArte(15, faixas, 9), [{ quantidade: 1, preco: 15 }]);
  assert.match(textoDosPrecos(precosDaArte(15, faixas, "todos")), /1 por R\$\s15,00 · 2 por R\$\s25,00/);
  assert.match(mensagemDoProduto("Kit Jesus", 15, "https://x/i/1", precosDaArte(15, faixas, "todos")), /Kit Jesus 1 por .* · 2 por /);
  assert.match(mensagemDoProduto("Kit Jesus", 15, "https://x/i/1"), /Kit Jesus por R\$/);
});

test("página do link: a cliente escolhe a opção e a mensagem segue a escolha", async () => {
  const { mensagemDeInteresse, opcoesDeCompra } = await import("../src/lib/storyProduto.ts");
  const opcoes = opcoesDeCompra(15, [{ quantidade: 3, preco: 35 }, { quantidade: 2, preco: 25 }, { quantidade: 1, preco: 9 }]);
  assert.deepEqual(opcoes, [{ quantidade: 1, preco: 15 }, { quantidade: 2, preco: 25 }, { quantidade: 3, preco: 35 }]);
  assert.match(mensagemDeInteresse(" Kit Jesus ", opcoes[0]), /^Oi! Vi no seu Story e quero o Kit Jesus \(R\$\s15,00\)\. Ainda tem\?$/);
  assert.match(mensagemDeInteresse("Kit Jesus", opcoes[1]), /quero 2 Kit Jesus por R\$\s25,00\./);
  assert.deepEqual(opcoesDeCompra(15, null), [{ quantidade: 1, preco: 15 }]);
});

test("Story do produto: a foto encolhe para o texto caber entre as margens seguras", () => {
  const curto = ladoDaFotoDoProduto({ nome: "Mini Jesus", linhasDePreco: 1 });
  const comFrase = ladoDaFotoDoProduto({ nome: "Mini Jesus", detalhe: "Na embalagem, com uma mensagem especial de Jesus para quem você ama", linhasDePreco: 2 });
  const tudo = ladoDaFotoDoProduto({ nome: "Kit presente de Natal completo", detalhe: "x".repeat(90), linhasDePreco: 3 });
  assert.ok(curto > comFrase && comFrase > tudo);
  assert.ok(tudo >= 150);
  // 640 de altura: sobra o miolo entre o topo e a base cobertos pelos botões do Instagram e do WhatsApp.
  assert.ok(MARGEM_SEGURA_STORY.topo >= 90 && MARGEM_SEGURA_STORY.base >= 110);
});

test("mensagem do link: com Pix, já diz que vai pagar o total certo", async () => {
  const { mensagemDeInteresse } = await import("../src/lib/storyProduto.ts");
  const m = mensagemDeInteresse("Mini Jesus", { quantidade: 3, preco: 35 }, true);
  assert.match(m, /3 Mini Jesus por R\$\s35,00/);
  assert.match(m, /Pix de R\$\s35,00/);
  assert.match(mensagemDeInteresse("Mini Jesus", { quantidade: 1, preco: 15 }), /Ainda tem\?/);
});

