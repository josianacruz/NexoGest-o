// "Comece por aqui" no Início: aparece numa loja zerada, com os passos do ramo, e marca ✓ o que já foi feito.
// Abre o site de verdade (Playwright) com uma loja nova de cada ramo, como a dona e como a administradora no suporte.
import { chromium } from "playwright";
import { req, check, contaComEmpresa, achados, tokenDaAdmin } from "./lib.mjs";

const SITE = process.env.SITE ?? "http://localhost:3000";

async function abrirInicio(navegador, token, empresaId, extras = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(([t, id, ex]) => {
    localStorage.setItem("nexo_token", t);
    localStorage.setItem("nexo_refresh_token", "");
    localStorage.setItem("nexo_empresa_id", String(id));
    for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v);
  }, [token, empresaId, extras]);
  const page = await ctx.newPage();
  await page.goto(SITE + "/inicio", { waitUntil: "domcontentloaded", timeout: 30000 });
  const cartao = page.getByRole("region", { name: "Comece por aqui" });
  let apareceu = await cartao.waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  // Servidor local ocupado com os outros roteiros: a tela mostra "Não consegui falar com o servidor". Tenta mais uma vez.
  if (!apareceu && /Não consegui falar com o servidor/.test(await page.locator("main").innerText().catch(() => ""))) {
    await page.waitForTimeout(3000);
    await page.reload({ waitUntil: "domcontentloaded" });
    apareceu = await cartao.waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  }
  const texto = apareceu ? await cartao.innerText() : (await page.locator("main").innerText().catch(() => "")).slice(0, 300);
  return { ctx, page, apareceu, texto };
}

const navegador = await chromium.launch();
const adm = await tokenDaAdmin();

for (const r of [
  { tipo: 0, nome: "Loja Vazia QA", espera: [/produto/i, /cliente/i, /venda/i], nao: /agend|serviço|comanda/i },
  { tipo: 2, nome: "Salão Vazio QA", espera: [/serviço/i, /cliente/i, /agendamento/i], nao: /comanda|produto/i },
  { tipo: 1, nome: "Lanchonete Vazia QA", espera: [/cardápio/i, /venda/i], nao: /agend|serviço/i },
]) {
  const loja = await contaComEmpresa(r.tipo, r.nome);
  for (const [quem, token, extras] of [["dona", loja.token, {}], ["suporte", adm, { nexo_admin_ver_como_cliente: "1" }]]) {
    const { ctx, apareceu, texto } = await abrirInicio(navegador, token, loja.empresaId, extras);
    check(`${r.nome} (${quem}): Comece por aqui aparece na loja zerada`, apareceu, texto);
    if (apareceu) {
      for (const e of r.espera) check(`${r.nome} (${quem}): tem o passo ${e}`, e.test(texto), texto);
      check(`${r.nome} (${quem}): nada de outro ramo no passo a passo`, !r.nao.test(texto), texto);
    }
    await ctx.close();
  }
  // Depois de cadastrar uma cliente, o passo dela vira ✓ e o cartão continua (ainda falta o resto).
  if (r.tipo !== 1) {
    await req("POST", `/api/empresas/${loja.empresaId}/clientes`, { nome: "Carla Souza", telefone: "16 99999-1111" }, loja.token);
    const { ctx, apareceu, texto } = await abrirInicio(navegador, loja.token, loja.empresaId);
    check(`${r.nome}: com uma cliente, o cartão continua e marca o passo feito`, apareceu && /✓/.test(texto), texto);
    await ctx.close();
  }
}
await navegador.close();
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
