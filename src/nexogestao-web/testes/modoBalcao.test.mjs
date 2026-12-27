// Modo balcão da Nova venda (computador com leitor USB e teclado).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  atalhoDaTecla,
  cabeBalcao,
  desfazerUltimo,
  lerQuantidadeRapida,
  modoBalcaoLigado,
  unidadesNoCarrinho,
} from "../src/lib/modoBalcao.ts";

test("abre sozinho no computador e no tablet deitado; no celular só pelo botão", () => {
  assert.equal(modoBalcaoLigado(1366, 768, null), true); // notebook
  assert.equal(modoBalcaoLigado(1024, 768, undefined), true); // iPad deitado
  assert.equal(modoBalcaoLigado(960, 600, null), true); // tablet Android pequeno deitado
  assert.equal(modoBalcaoLigado(390, 844, null), false); // celular em pé
  assert.equal(modoBalcaoLigado(932, 430, null), false); // celular deitado
  assert.equal(modoBalcaoLigado(768, 1024, null), false); // tablet em pé
  assert.equal(modoBalcaoLigado(390, 844, "balcao"), true); // no celular, só se ela apertar o botão
  assert.equal(modoBalcaoLigado(1920, 1080, "simples"), false); // escolheu a tela simples
  assert.equal(cabeBalcao(1024, 768), true);
  assert.equal(cabeBalcao(844, 390), false);
});

test("3* antes do código ou do nome põe 3 de uma vez", () => {
  assert.deepEqual(lerQuantidadeRapida("3*7894900011517"), { ok: true, quantidade: 3, texto: "7894900011517" });
  assert.deepEqual(lerQuantidadeRapida(" 12 * coca "), { ok: true, quantidade: 12, texto: "coca" });
  assert.deepEqual(lerQuantidadeRapida("7894900011517"), { ok: true, quantidade: 1, texto: "7894900011517" });
  assert.deepEqual(lerQuantidadeRapida("Coca 2L"), { ok: true, quantidade: 1, texto: "Coca 2L" });
});

test("quantidade rápida errada avisa e não adiciona", () => {
  assert.equal(lerQuantidadeRapida("0*coca").ok, false);
  assert.equal(lerQuantidadeRapida("3*").ok, false);
  assert.equal(lerQuantidadeRapida("10000*coca").ok, false);
});

test("atalhos: F2 fecha, F4 Pix, Esc tira, Ctrl+F2 não faz nada", () => {
  assert.equal(atalhoDaTecla({ key: "F2" }), "finalizar");
  assert.equal(atalhoDaTecla({ key: "F4" }), "pix");
  assert.equal(atalhoDaTecla({ key: "F6" }), "dinheiro");
  assert.equal(atalhoDaTecla({ key: "F5" }), null);
  assert.equal(atalhoDaTecla({ key: "Escape" }), "desfazer");
  assert.equal(atalhoDaTecla({ key: "Escape" }, true), null);
  assert.equal(atalhoDaTecla({ key: "F2" }, true), "finalizar");
  assert.equal(atalhoDaTecla({ key: "F2", ctrlKey: true }), null);
  assert.equal(atalhoDaTecla({ key: "a" }), null);
});

test("Esc desfaz a última leitura com a quantidade dela", () => {
  const carrinho = [
    { produtoId: 2, quantidade: 4 },
    { produtoId: 1, quantidade: 1 },
  ];
  const pilha = [{ produtoId: 1, quantidade: 1 }, { produtoId: 2, quantidade: 1 }, { produtoId: 2, quantidade: 3 }];
  const r1 = desfazerUltimo(carrinho, pilha);
  assert.deepEqual(r1.carrinho, [{ produtoId: 2, quantidade: 1 }, { produtoId: 1, quantidade: 1 }]);
  assert.deepEqual(r1.tirado, { produtoId: 2, quantidade: 3 });
  const r2 = desfazerUltimo(r1.carrinho, r1.pilha);
  assert.deepEqual(r2.carrinho, [{ produtoId: 1, quantidade: 1 }]);
  const r3 = desfazerUltimo(r2.carrinho, r2.pilha);
  assert.deepEqual(r3.carrinho, []);
  assert.equal(desfazerUltimo([], []).tirado, null);
});

test("Esc sem leitura guardada tira a linha de cima; leitura de linha já removida é pulada", () => {
  const carrinho = [{ produtoId: 5, quantidade: 2 }, { produtoId: 1, quantidade: 1 }];
  assert.deepEqual(desfazerUltimo(carrinho, []).carrinho, [{ produtoId: 1, quantidade: 1 }]);
  assert.deepEqual(desfazerUltimo(carrinho, [{ produtoId: 1, quantidade: 1 }, { produtoId: 9, quantidade: 1 }]).carrinho, [{ produtoId: 5, quantidade: 2 }]);
  // A pessoa baixou a linha no − depois de ler 3: o Esc só tira o que ainda está lá.
  assert.deepEqual(desfazerUltimo([{ produtoId: 1, quantidade: 2 }], [{ produtoId: 1, quantidade: 3 }]).carrinho, []);
});

test("uma letra escolhe o pagamento, só fora dos campos de texto", () => {
  assert.equal(atalhoDaTecla({ key: "p" }, false, true), "pix");
  assert.equal(atalhoDaTecla({ key: "D" }, false, true), "dinheiro");
  assert.equal(atalhoDaTecla({ key: "b" }, false, true), "debito");
  assert.equal(atalhoDaTecla({ key: "c" }, false, true), "credito");
  assert.equal(atalhoDaTecla({ key: "f" }, false, true), "fiado");
  // Na busca, a letra é o começo do nome do produto.
  assert.equal(atalhoDaTecla({ key: "p" }), null);
  assert.equal(atalhoDaTecla({ key: "p" }, true), null);
  assert.equal(atalhoDaTecla({ key: "x" }, false, true), null);
  assert.equal(atalhoDaTecla({ key: "p", ctrlKey: true }, false, true), null);
});

test("conta as unidades da venda", () => {
  assert.equal(unidadesNoCarrinho([{ quantidade: 3 }, { quantidade: 2 }]), 5);
  assert.equal(unidadesNoCarrinho([]), 0);
});

test("no notebook sem Fn: Ctrl+Enter fecha e Alt+1 a Alt+4 escolhem o pagamento", () => {
  assert.equal(atalhoDaTecla({ key: "Enter", ctrlKey: true }), "finalizar");
  assert.equal(atalhoDaTecla({ key: "Enter", ctrlKey: true }, true), "finalizar");
  assert.equal(atalhoDaTecla({ key: "Enter", metaKey: true }), "finalizar");
  assert.equal(atalhoDaTecla({ key: "Enter" }), null);
  assert.equal(atalhoDaTecla({ key: "1", code: "Digit1", altKey: true }), "pix");
  assert.equal(atalhoDaTecla({ key: "¡", code: "Digit1", altKey: true }), "pix"); // Mac
  assert.equal(atalhoDaTecla({ key: "2", code: "Digit2", altKey: true }), "dinheiro");
  assert.equal(atalhoDaTecla({ key: "3", code: "Numpad3", altKey: true }), "debito");
  assert.equal(atalhoDaTecla({ key: "4", code: "Digit4", altKey: true }), "credito");
  assert.equal(atalhoDaTecla({ key: "5", code: "Digit5", altKey: true }), "fiado");
  assert.equal(atalhoDaTecla({ key: "6", code: "Digit6", altKey: true }), null);
  assert.equal(atalhoDaTecla({ key: "F9" }), "fiado");
  // AltGr no teclado brasileiro chega como Ctrl+Alt: não é atalho.
  assert.equal(atalhoDaTecla({ key: "¹", code: "Digit1", altKey: true, ctrlKey: true }), null);
});
