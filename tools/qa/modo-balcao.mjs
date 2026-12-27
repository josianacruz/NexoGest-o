// Modo balcão da Nova venda, no navegador de verdade (Playwright): computador, tablet deitado e celular.
// Confere: abre sozinho em tela grande, o cursor já fica na busca, Enter com o código põe o item, "3*" põe 3,
// Esc tira o último, nome com vários resultados deixa escolher pelas setas, F6 + valor recebido mostra o troco,
// F2 fecha a venda e a tela fica pronta para o próximo cliente. No celular abre a Nova venda de sempre, e o botão
// troca para o balcão (e a escolha fica guardada no aparelho).
// Com QA_PRINTS, guarda os prints das telas nessa pasta.
// Precisa: API local (lib.mjs) e o site rodando em SITE (padrão http://localhost:3000), com `npm i` nesta pasta.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { req, check, contaComEmpresa, achados } from "./lib.mjs";

const SITE = process.env.SITE ?? "http://localhost:3000";
const PRINTS = process.env.QA_PRINTS;
if (PRINTS) mkdirSync(PRINTS, { recursive: true });

const loja = await contaComEmpresa(0, "Depósito Balcão QA");
const P = `/api/empresas/${loja.empresaId}`;
const novos = [
  { nome: "Refrigerante Cola 2L", preco: 8.5, custo: 5, estoque: 50, estoqueMinimo: 1, codigoBarras: "7894900011517" },
  { nome: "Água Mineral 500ml", preco: 3, custo: 1, estoque: 50, estoqueMinimo: 1, codigoBarras: "AGUA-01" },
  { nome: "Salgado de Frango", preco: 6, custo: 2, estoque: 20, estoqueMinimo: 1 },
  { nome: "Salgado de Queijo", preco: 6, custo: 2, estoque: 20, estoqueMinimo: 1 },
];
for (const p of novos) {
  const r = await req("POST", P + "/produtos", p, loja.token);
  check(`produto ${p.nome} cadastrado`, r.s === 200, r);
}
const caixa = await req("POST", P + "/caixa/abrir", { valorAbertura: 50 }, loja.token);
check("caixa aberto para o teste", caixa.s === 200, caixa);

const navegador = await chromium.launch();

async function abrirVenda(viewport, extras = {}) {
  const ctx = await navegador.newContext({ viewport, hasTouch: !!extras.toque, deviceScaleFactor: 1 });
  await ctx.addInitScript(([t, id]) => {
    localStorage.setItem("nexo_token", t);
    localStorage.setItem("nexo_refresh_token", "");
    localStorage.setItem("nexo_empresa_id", String(id));
    localStorage.setItem(`nexo_tour_visto_${id}`, "1");
  }, [loja.token, loja.empresaId]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERRO NA PÁGINA:", String(e).slice(0, 400)));
  await page.goto(SITE + "/vendas?nova=1", { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const balcao = (page) => page.locator("[data-modo-balcao]");
const busca = (page) => page.locator('input[aria-label="Código de barras"]');
const total = async (page) => (await page.locator("[data-total-balcao]").innerText()).replace(/\s/g, " ");
const focoNaBusca = (page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Código de barras");
// Prints: em arquivo (QA_PRINTS) e, com QA_PRINTS_NO_REGISTRO=1, também no registro (o artefato do GitHub nem
// sempre pode ser baixado de fora). Vão como JPEG para o registro não ficar enorme.
async function print(page, nome) {
  if (!PRINTS) return;
  const img = await page.screenshot({ path: `${PRINTS}/${nome}.jpg`, type: "jpeg", quality: 70, fullPage: false });
  if (process.env.QA_PRINTS_NO_REGISTRO === "1") console.log(`PRINT ${nome}.jpg ${img.toString("base64")}`);
}
// Quando uma conferência falha, mostra o começo do que a tela tinha, para achar o porquê.
async function contarTela(page, rotulo) {
  const texto = await page.locator("body").innerText().catch(() => "(sem tela)");
  console.log(`TELA ${rotulo}: ${texto.replace(/\s+/g, " ").slice(0, 600)}`);
}

// ── Computador ───────────────────────────────────────────────────────────────
{
  const { ctx, page } = await abrirVenda({ width: 1366, height: 768 });
  const aberto = await balcao(page).waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  check("computador: a Nova venda abre sozinha no modo balcão", aberto, page.url());
  if (aberto) {
    check("computador: o cursor já está na busca", await focoNaBusca(page), null);
    const caixa = await balcao(page).boundingBox();
    check("computador: o caixa ocupa a tela toda, por cima do menu", !!caixa && caixa.x === 0 && caixa.y === 0 && caixa.width === 1366 && caixa.height === 768, caixa);
    const campo = await busca(page).boundingBox();
    check("computador: a busca vai de ponta a ponta (mais de 1000 de largura)", !!campo && campo.width > 1000, campo);
    await print(page, "1-computador-vazio");
    await page.keyboard.type("7894900011517");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("computador: Enter com o código põe o item na venda", /8,50/.test(await total(page)), await total(page));
    await page.keyboard.type("3*AGUA-01");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("computador: 3* antes do código põe 3 de uma vez", /17,50/.test(await total(page)), await total(page));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
    check("computador: Esc tira o último que entrou (os 3)", /8,50/.test(await total(page)), await total(page));
    await page.keyboard.type("2*AGUA-01");
    await page.keyboard.press("Enter");
    await page.keyboard.type("salgado");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    const textoNaBusca = await busca(page).inputValue({ timeout: 5000 }).catch(() => null);
    if (textoNaBusca === null) await contarTela(page, "depois de procurar salgado");
    check("computador: nome com vários produtos deixa o texto para escolher", textoNaBusca === "salgado", textoNaBusca);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("computador: setas + Enter escolhem o salgado", /20,50/.test(await total(page)), await total(page));
    check("computador: o cursor continua na busca depois de bipar", await focoNaBusca(page), null);
    await print(page, "2-computador-com-itens");
    await page.keyboard.press("F6");
    await page.waitForTimeout(300);
    const naoFoco = await page.evaluate(() => document.activeElement?.id);
    check("computador: F6 escolhe Dinheiro e leva o cursor ao valor recebido", naoFoco === "venda-valor-recebido", naoFoco);
    await page.keyboard.type("50");
    await page.waitForTimeout(300);
    const t = await page.locator("[data-modo-balcao]").innerText();
    check("computador: mostra o troco grande", /Troco: R\$\s?29,50/.test(t), t.slice(0, 300));
    await print(page, "3-computador-dinheiro-troco");
    await page.keyboard.press("F2");
    await page.getByText("Venda finalizada").first().waitFor({ timeout: 15000 }).catch(() => {});
    const depois = await page.locator("body").innerText();
    check("computador: F2 fecha a venda", /Venda finalizada/.test(depois), depois.slice(0, 300));
    check("computador: o balcão continua aberto para o próximo cliente", await balcao(page).isVisible(), null);
    await page.waitForTimeout(500);
    check("computador: o total volta a zero", /0,00/.test(await total(page)), await total(page));
    check("computador: o cursor volta para a busca", await focoNaBusca(page), null);
    const vendas = (await req("GET", P + "/vendas", undefined, loja.token)).j;
    const v = Array.isArray(vendas) ? vendas[0] : null;
    check("computador: a venda foi gravada (R$ 20,50 no dinheiro)", !!v && Number(v.total) === 20.5 && v.formaPagamento === "Dinheiro", v);
    // Sem item, F2 não fecha nada e avisa.
    await page.keyboard.press("F2");
    await page.waitForTimeout(300);
    const vendas2 = (await req("GET", P + "/vendas", undefined, loja.token)).j;
    check("computador: F2 com a venda vazia não grava nada", Array.isArray(vendas2) && vendas2.length === 1, vendas2?.length);
    // Pix pelo F4, para o print.
    await page.keyboard.type("7894900011517");
    await page.keyboard.press("Enter");
    await page.keyboard.press("F4");
    await page.waitForTimeout(500);
    check("computador: F4 escolhe Pix", (await page.locator('[data-modo-balcao] button[aria-pressed="true"]').allInnerTexts()).some((x) => /Pix/.test(x)), null);
    await print(page, "4-computador-pix");
    // Sem as teclas F (notebook que usa F para brilho e volume): Alt+2 Dinheiro, Alt+1 Pix, com o cursor na busca.
    await busca(page).focus();
    await page.keyboard.press("Alt+Digit2");
    await page.waitForTimeout(300);
    const pressionado = async () => (await page.locator('[data-modo-balcao] button[aria-pressed="true"]').allInnerTexts()).join(" ");
    check("computador: Alt+2 escolhe Dinheiro", /Dinheiro/.test(await pressionado()), await pressionado());
    await busca(page).focus();
    await page.keyboard.press("Alt+Digit1");
    await page.waitForTimeout(300);
    check("computador: Alt+1 volta para Pix", /Pix/.test(await pressionado()), await pressionado());
    // Uma letra só: Enter com a busca vazia vai para o pagamento, e lá B escolhe Débito e P volta para Pix.
    await busca(page).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    const naZona = await page.evaluate(() => document.activeElement?.hasAttribute("data-zona-pagamento"));
    check("computador: Enter com a busca vazia leva o cursor para o pagamento", !!naZona, null);
    await page.keyboard.press("b");
    await page.waitForTimeout(200);
    check("computador: a letra B escolhe Débito", /Débito/.test(await pressionado()), await pressionado());
    await page.keyboard.press("p");
    await page.waitForTimeout(200);
    check("computador: a letra P escolhe Pix", /Pix/.test(await pressionado()), await pressionado());
    const antesDoBipe = await total(page);
    await page.keyboard.type("AGUA-01");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("computador: bipar com o cursor no pagamento volta para a busca e põe o item", (await total(page)) !== antesDoBipe && (await focoNaBusca(page)), [antesDoBipe, await total(page)]);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    // Na busca, a letra é o nome do produto (não muda o pagamento).
    await busca(page).focus();
    await page.keyboard.type("d");
    await page.waitForTimeout(200);
    check("computador: na busca, a letra D digita o nome e não escolhe Dinheiro", /Pix/.test(await pressionado()) && (await busca(page).inputValue()) === "d", await busca(page).inputValue());
    await busca(page).fill("");
    await busca(page).focus();
    await page.keyboard.press("F9");
    await page.waitForTimeout(300);
    check("computador: F9 escolhe Fiado e leva o cursor ao cliente", /Fiado/.test(await pressionado()) && (await page.evaluate(() => document.activeElement?.tagName)) === "SELECT", await pressionado());
    await busca(page).focus();
    await page.keyboard.press("F4");
    await page.waitForTimeout(300);
    // Desconto com retirada: o desconto é da venda, a venda sai como retirada (sem virar entrega).
    await page.getByText("Desconto na venda").first().click();
    await page.locator("#venda-desconto").fill("1");
    await page.waitForTimeout(300);
    check("computador: desconto de R$ 1 baixa o total para 7,50", /7,50/.test(await total(page)), await total(page));
    const recebe = page.locator("[data-recebe-balcao]");
    if (await recebe.count()) check("computador: o total mostra que é retirada no balcão", /Retirada no balcão/.test(await recebe.innerText()), await recebe.innerText());
    await print(page, "4b-computador-desconto-retirada");
    const comandasAntes = (await req("GET", P + "/comandas", undefined, loja.token)).j;
    // Fecha com Ctrl+Enter (o jeito sem F2), com o cursor ainda no campo do desconto.
    await page.keyboard.press("Control+Enter");
    await page.getByText("Venda finalizada").first().waitFor({ timeout: 15000 }).catch(() => {});
    const msg = await page.locator("body").innerText();
    check("computador: a confirmação mostra o desconto da venda", /Desconto: R\$ 1,00/.test(msg), msg.slice(0, 300));
    const vendas3 = (await req("GET", P + "/vendas", undefined, loja.token)).j;
    const v3 = Array.isArray(vendas3) ? vendas3.find((x) => Number(x.total) === 7.5) : null;
    check("computador: a venda com desconto foi gravada (R$ 7,50, desconto R$ 1)", !!v3 && Number(v3.desconto) === 1, v3);
    const comandasDepois = (await req("GET", P + "/comandas", undefined, loja.token)).j;
    check("computador: retirada com desconto não vira entrega", JSON.stringify(comandasAntes) === JSON.stringify(comandasDepois), [comandasAntes?.length, comandasDepois?.length]);
    // Dinheiro rápido: D e Enter fecham a venda com o valor exato (campo vazio = pagou certinho, sem troco).
    const contarVendas = async () => { const j = (await req("GET", P + "/vendas", undefined, loja.token)).j; return Array.isArray(j) ? j.length : -1; };
    await busca(page).fill("AGUA-01");
    await page.keyboard.press("Enter");
    await busca(page).fill("7894900011517");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    check("dinheiro: venda de R$ 11,50 na tela", /11,50/.test(await total(page)), await total(page));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    await page.keyboard.press("d");
    await page.waitForTimeout(300);
    const noRecebido = await page.evaluate(() => document.activeElement?.id);
    check("dinheiro: a letra D leva o cursor ao valor recebido", noRecebido === "venda-valor-recebido", noRecebido);
    const textoD = await balcao(page).innerText();
    check("dinheiro: com o campo vazio não pede cliente nem fala que falta", !/Escolha o cliente|Falta|faltam|alto demais/i.test(textoD), textoD.slice(0, 400));
    await print(page, "15-balcao-dinheiro-exato");
    const antesD = await contarVendas();
    await page.keyboard.press("Enter");
    await page.getByText("Venda finalizada").first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const vendasD = (await req("GET", P + "/vendas", undefined, loja.token)).j;
    const vD = Array.isArray(vendasD) ? vendasD[0] : null;
    check("dinheiro: D e Enter gravam a venda no valor exato, sem troco e sem fiado",
      (await contarVendas()) === antesD + 1 && !!vD && Number(vD.total) === 11.5 && vD.formaPagamento === "Dinheiro" && !Number(vD.troco) && !Number(vD.saldoDevedor), vD);
    // Valor menor que o total: avisa com clareza e não fecha (nem vira fiado sozinho).
    await busca(page).fill("AGUA-01");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    await page.keyboard.press("d");
    await page.waitForTimeout(300);
    await page.keyboard.type("1");
    await page.waitForTimeout(300);
    const textoMenos = await balcao(page).innerText();
    check("dinheiro: R$ 1 de R$ 3 avisa quanto falta e pede para corrigir", /Recebeu R\$\s?1,00, faltam R\$\s?2,00/.test(textoMenos), textoMenos.slice(0, 500));
    check("dinheiro: não aparece o aviso de valor alto demais", !/alto demais/.test(textoMenos), null);
    await print(page, "16-balcao-dinheiro-menos");
    const antesMenos = await contarVendas();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    check("dinheiro: com valor menor e sem cliente, Enter não grava a venda", (await contarVendas()) === antesMenos, null);
    // Código bipado com o cursor no dinheiro: o produto entra na lista e o campo fica limpo.
    await page.locator("#venda-valor-recebido").fill("");
    await page.locator("#venda-valor-recebido").focus();
    await page.keyboard.type("7894900011517");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("dinheiro: código bipado no valor recebido põe o produto na lista", /11,50/.test(await total(page)), await total(page));
    check("dinheiro: o valor recebido fica vazio e o cursor volta para a busca",
      (await page.locator("#venda-valor-recebido").inputValue()) === "" && (await focoNaBusca(page)), await page.locator("#venda-valor-recebido").inputValue());
    // Troco só quando digita mais: 20 de 11,50 dá R$ 8,50.
    await page.locator("#venda-valor-recebido").focus();
    await page.keyboard.type("20");
    await page.waitForTimeout(300);
    check("dinheiro: 20 em 11,50 mostra troco de R$ 8,50", /Troco: R\$\s?8,50/.test(await balcao(page).innerText()), null);
    await page.keyboard.press("Enter");
    await page.getByText("Venda finalizada").first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const vendasT = (await req("GET", P + "/vendas", undefined, loja.token)).j;
    const vT = Array.isArray(vendasT) ? vendasT[0] : null;
    check("dinheiro: a venda com troco foi gravada (recebeu 20, troco 8,50)", !!vT && Number(vT.total) === 11.5 && Number(vT.troco) === 8.5, vT);
    // Campo Qtd ao lado da busca: digita 6, Enter, bipa, e entram 6. Depois volta para 1.
    const qtd = page.locator("[data-qtd-balcao]");
    check("qtd: o campo Qtd aparece ao lado da busca com 1", (await qtd.count()) === 1 && (await qtd.inputValue()) === "1", null);
    await qtd.click();
    await page.keyboard.type("6");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    check("qtd: Enter no Qtd leva o cursor para a busca", await focoNaBusca(page), null);
    await page.keyboard.type("AGUA-01");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("qtd: 6 no Qtd e depois o código põem 6 águas (R$ 18,00)", /18,00/.test(await total(page)), await total(page));
    check("qtd: depois de bipar o Qtd volta para 1", (await qtd.inputValue()) === "1", await qtd.inputValue());
    // Leitor USB bipando direto com o cursor no Qtd: a quantidade fica e o código vai para a busca.
    await qtd.click();
    await page.keyboard.type("2");
    await page.waitForTimeout(400);
    await page.keyboard.type("7894900011517", { delay: 5 });
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("qtd: 2 no Qtd e o leitor bipando direto põem 2 refrigerantes (total R$ 35,00)", /35,00/.test(await total(page)), await total(page));
    await busca(page).fill("3*AGUA-01");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("qtd: 3*AGUA-01 põe mais 3 águas (total R$ 44,00)", /44,00/.test(await total(page)), await total(page));
    // Lista com cara de cupom: código de cada produto na linha.
    const cupom = await page.locator("[data-cupom-balcao]").innerText();
    check("cupom: a linha mostra o código do produto", /7894900011517/.test(cupom) && /AGUA-01/.test(cupom), cupom.slice(0, 300));
    await print(page, "17-balcao-qtd-cupom");
    await busca(page).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    await page.keyboard.press("p");
    await page.waitForTimeout(200);
    await page.keyboard.press("Enter");
    await page.getByText("Venda finalizada").first().waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const vendasQ = (await req("GET", P + "/vendas", undefined, loja.token)).j;
    const vQ = Array.isArray(vendasQ) ? vendasQ[0] : null;
    const itensQ = (vQ?.itens ?? []).map((i) => i.quantidade).sort((a, b) => a - b).join(",");
    check("qtd: a venda foi gravada com 9 águas e 2 refrigerantes", !!vQ && Number(vQ.total) === 44 && itensQ === "2,9", vQ);
    // Sair: com item na venda, pergunta antes; depois volta para a tela de Vendas.
    await busca(page).fill("AGUA-01");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    // Entrega: o endereço, o cliente e o Finalizar cabem na tela, sem rolar.
    const botaoEntrega = page.locator("[data-faixa-entrega]").getByRole("button", { name: /Entrega/ });
    if (await botaoEntrega.count()) {
      await botaoEntrega.click();
      await page.waitForTimeout(300);
      const dentro = async (loc) => {
        const c = await loc.boundingBox().catch(() => null);
        return !!c && c.y >= 0 && c.y + c.height <= 768;
      };
      const tudo = {
        motoboy: await dentro(page.getByPlaceholder("Motoboy (opcional)")),
        cep: await dentro(page.getByPlaceholder("CEP")),
        cliente: await dentro(page.locator("[data-faixa-entrega] select").first()),
        finalizar: await dentro(page.getByRole("button", { name: /Finalizar venda/ })),
        finalizarInteiro: ((await page.getByRole("button", { name: /Finalizar venda/ }).boundingBox())?.height ?? 0) >= 50,
      };
      check("computador: com Entrega, endereço, cliente e Finalizar cabem na tela sem rolar", Object.values(tudo).every(Boolean), tudo);
      await print(page, "4c-computador-entrega");
      await page.locator("[data-faixa-entrega]").getByRole("button", { name: /Retirada/ }).click();
    } else {
      console.log("(esta loja não faz entrega: conferência de entrega pulada)");
    }
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    check("computador: Sair com item na venda pergunta antes", await page.getByText("Sair e apagar os itens desta venda?").isVisible(), null);
    await page.getByRole("button", { name: "Sim, sair" }).click();
    await page.waitForTimeout(500);
    check("computador: Sim, sair volta para a tela de Vendas", !(await balcao(page).isVisible()) && (await page.getByRole("button", { name: "+ Nova venda" }).isVisible()), null);
  }
  await ctx.close();
}

// ── Tablet deitado ───────────────────────────────────────────────────────────
{
  const { ctx, page } = await abrirVenda({ width: 1024, height: 768 }, { toque: true });
  const aberto = await balcao(page).waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  check("tablet deitado: abre sozinho no modo balcão", aberto, null);
  if (aberto) {
    await busca(page).fill("7894900011517");
    await page.keyboard.press("Enter");
    await busca(page).fill("2*AGUA-01");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    check("tablet deitado: os itens entram", /14,50/.test(await total(page)), await total(page));
    await print(page, "5-tablet-deitado");
  }
  await ctx.close();
}

// ── Celular ──────────────────────────────────────────────────────────────────
{
  const { ctx, page } = await abrirVenda({ width: 390, height: 844 }, { toque: true });
  await page.getByText("Nova venda").first().waitFor({ timeout: 20000 }).catch(() => {});
  const simples = page.getByText("Toque no produto e ele já entra na venda");
  check("celular: abre a Nova venda de sempre, sem o balcão", !(await balcao(page).isVisible()) && (await simples.isVisible()), null);
  check("celular: não tem mais o passo do + Adicionar", !(await page.getByRole("button", { name: "+ Adicionar" }).isVisible()), null);
  // Na tela simples o produto também entra direto: código + Enter, e toque na sugestão.
  await busca(page).fill("7894900011517");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const lista = page.getByRole("button", { name: /Mais um Refrigerante Cola 2L/ });
  check("celular (tela simples): código + Enter põe o item direto na lista", await lista.isVisible(), null);
  await busca(page).fill("Água");
  await page.waitForTimeout(300);
  await page.getByRole("option", { name: /Água Mineral 500ml/ }).click().catch(() => {});
  await page.waitForTimeout(400);
  check("celular (tela simples): tocar na sugestão põe o item direto na lista", await page.getByRole("button", { name: /Mais um Água Mineral 500ml/ }).isVisible(), null);
  await busca(page).fill("2*salgado de frango");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const qtdSalgado = await page.locator("li", { hasText: "Salgado de Frango" }).first().innerText().catch(() => "");
  check("celular (tela simples): 2* põe 2 de uma vez", /\b2\b/.test(qtdSalgado), qtdSalgado.slice(0, 120));
  await print(page, "6-celular-nova-venda-de-sempre");
  const botao = page.getByRole("button", { name: "Modo balcão" });
  check("celular: tem o botão para trocar para o balcão", await botao.isVisible(), null);
  if (await botao.isVisible()) {
    await botao.click();
    const virou = await balcao(page).waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
    check("celular: o botão troca para o balcão", virou, null);
    await busca(page).fill("7894900011517");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(400);
    await print(page, "7-celular-modo-balcao");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
    await page.goto(SITE + "/vendas?nova=1", { waitUntil: "domcontentloaded" });
    const lembrou = await balcao(page).waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    check("celular: a escolha fica guardada no aparelho", lembrou, null);
    if (lembrou) {
      await page.getByRole("button", { name: "Tela simples" }).click();
      check("celular: o botão volta para a Nova venda de sempre", await simples.isVisible(), null);
    }
  }
  await ctx.close();
}

await navegador.close();
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
