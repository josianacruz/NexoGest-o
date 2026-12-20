// "Preciso ver pessoalmente": a cliente sempre recebe o próximo passo (combinar a visita, como vir, o que acontece).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mensagemComValor, mensagemVerPessoalmente, passosDaVisita, textoParaCombinarVisita } from "../src/lib/proximoPassoAvaliacao.ts";
import { criarLinkWhatsAppComTexto } from "../src/lib/whatsapp.ts";

test("mensagem do WhatsApp diz o que fazer e leva o link", () => {
  const m = mensagemVerPessoalmente("Ana", "Escova e hidratação", null, "https://x/avaliacao/abc");
  assert.match(m, /Preciso ver pessoalmente/);
  assert.match(m, /qual dia e horário/);
  assert.match(m, /cabelo solto/);
  assert.match(m, /\nhttps:\/\/x\/avaliacao\/abc\n/);
  assert.ok(m.endsWith("Te espero!")); // termina em texto, não no link
  assert.match(mensagemVerPessoalmente("Ana", "Corte", "Tem química?", "l"), /Tem química\?\n\nMe responde/);
});

test("página da cliente mostra os passos, com ou sem WhatsApp do salão", () => {
  assert.equal(passosDaVisita(true).length, 3);
  assert.match(passosDaVisita(true)[0], /WhatsApp/);
  assert.doesNotMatch(passosDaVisita(false)[0], /WhatsApp/);
  assert.match(textoParaCombinarVisita("Escova"), /Qual dia e horário/);
});

test("mensagem com valor leva o texto, o link e termina em texto", () => {
  const m = mensagemComValor("Ana", "Escova", "R$ 300,00", null, "https://x/avaliacao/abc");
  assert.match(m, /^Oi, Ana! Vi suas fotos para Escova\. O valor fica R\$ 300,00\./);
  assert.match(m, /\nhttps:\/\/x\/avaliacao\/abc\n/);
  assert.ok(m.endsWith("é só responder aqui."));
});

test("link do WhatsApp leva a mensagem inteira, com acento, R$ e quebras de linha", () => {
  const texto = mensagemComValor("Ana", "Escova e hidratação", "R$ 300,00", null, "https://x/avaliacao/abc?y=1&z=2");
  const link = criarLinkWhatsAppComTexto("(16) 99123-4567", texto);
  const u = new URL(link);
  assert.equal(u.origin + u.pathname, "https://api.whatsapp.com/send");
  assert.equal(u.searchParams.get("phone"), "5516991234567");
  assert.equal(u.searchParams.get("text"), texto);
  assert.equal(criarLinkWhatsAppComTexto("", texto), null);
});
