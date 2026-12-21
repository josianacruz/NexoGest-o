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
  const link = linkDoProduto("https://nexo.vercel.app/", "abc123");
  assert.equal(link, "https://nexo.vercel.app/interesse/abc123");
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
