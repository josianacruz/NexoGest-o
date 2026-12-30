// Lista de espera no navegador de verdade (Playwright), no celular: a dona vê a lista na Agenda, a vaga oferecida com
// o botão do WhatsApp (mensagem automática com o link), a marca "Vaga oferecida" no horário cancelado; a cliente abre
// o link, aceita, e a agenda mostra quem entrou no lugar. Loja de outro ramo não vê nada disso.
// Com QA_PRINTS, guarda os prints das telas nessa pasta.
// Precisa: API local (lib.mjs) e o site rodando em SITE (padrão http://localhost:3000), com `npm i` nesta pasta.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { req, check, contaComEmpresa, achados } from "./lib.mjs";

const SITE = process.env.SITE ?? "http://localhost:3000";
const PRINTS = process.env.QA_PRINTS;
if (PRINTS) mkdirSync(PRINTS, { recursive: true });

const S = await contaComEmpresa(2, "Studio Espera Tela QA");
const P = `/api/empresas/${S.empresaId}`, t = S.token;
const brasilia = new Date(Date.now() - 3 * 3600000);
const dia = new Date(Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth(), brasilia.getUTCDate() + 2)).toISOString().slice(0, 10);

const serv = (await req("POST", P + "/servicos", { nome: "Escova", duracaoMinutos: 60, preco: 50, permiteAutoagendamento: true }, t)).j;
const ana = (await req("POST", P + "/clientes", { nome: "Ana Lima", telefone: "16 97777-0101" }, t)).j;
const carla = (await req("POST", P + "/clientes", { nome: "Carla Souza", telefone: "16 97777-0102" }, t)).j;
const ag = (await req("POST", P + "/agendamentos", { clienteId: ana.id, servicoId: serv.id, servicoNome: "Escova", data: dia, hora: "14:00", duracaoMinutos: 60, valor: 50, forcarComConflito: true }, t)).j;
check("Ana marcada às 14:00", !!ag?.id, ag);

const navegador = await chromium.launch();
async function abrir(token, empresaId, caminho) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 1 });
  if (token)
    await ctx.addInitScript(([tk, id]) => {
      localStorage.setItem("nexo_token", tk);
      localStorage.setItem("nexo_refresh_token", "");
      localStorage.setItem("nexo_empresa_id", String(id));
      localStorage.setItem(`nexo_tour_visto_${id}`, "1");
    }, [token, empresaId]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERRO NA PÁGINA:", String(e).slice(0, 400)));
  await page.goto(SITE + caminho, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
  return { ctx, page };
}
async function print(page, nome) {
  if (!PRINTS) return;
  const img = await page.screenshot({ path: `${PRINTS}/${nome}.jpg`, type: "jpeg", quality: 70, fullPage: false });
  if (process.env.QA_PRINTS_NO_REGISTRO === "1") console.log(`PRINT ${nome}.jpg ${img.toString("base64")}`);
}
const temTexto = (page, txt) => page.getByText(txt, { exact: false }).first().isVisible().catch(() => false);

try {
  // 1. A dona põe a Carla na lista pela tela da Agenda.
  let { ctx, page } = await abrir(t, S.empresaId, `/agenda?data=${dia}`);
  check("Agenda do salão mostra o cartão Lista de espera", await temTexto(page, "Lista de espera"), (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
  await page.getByRole("button", { name: /Lista de espera/ }).first().click();
  // Tudo dentro da janela da lista (a própria Agenda também tem campos "Cliente" e "Serviço").
  const folha = page.getByRole("dialog", { name: "Lista de espera" });
  await folha.getByRole("button", { name: "+ Pôr na lista" }).click();
  await folha.getByLabel("Cliente", { exact: true }).fill("Carla");
  await folha.getByRole("button", { name: "Carla Souza" }).click();
  await folha.getByLabel("Serviço", { exact: true }).selectOption({ label: "Escova" });
  check("dia começa em Qualquer dia, sem o seletor do celular", (await folha.getByRole("radio", { name: "Qualquer dia" }).getAttribute("aria-checked")) === "true" && (await folha.locator('input[type="date"], input[type="time"]').count()) === 0, null);
  await folha.getByRole("radio", { name: "Tarde" }).click();
  await print(page, "1-por-na-lista");
  await folha.getByRole("button", { name: "Pôr na lista", exact: true }).click();
  await page.waitForTimeout(1500);
  check("Carla aparece na lista em 1º", await temTexto(page, "Carla Souza") && (await temTexto(page, "1º")), (await page.getByRole("dialog").innerText().catch(() => "")).slice(0, 300));
  await print(page, "2-lista-com-carla");
  await ctx.close();

  // 2. Ana cancela pelo link do lembrete: a vaga vai para a Carla.
  const lembretes = (await req("GET", P + "/agendamentos/lembretes/amanha", undefined, t)).j;
  let tokenAna = Array.isArray(lembretes) ? lembretes.find((x) => x.id === ag.id)?.token : null;
  if (!tokenAna) tokenAna = (await req("PUT", P + `/agendamentos/lembretes/${ag.id}/enviado`, undefined, t)).j?.token;
  const cancelou = await req("POST", `/api/publico/lembretes/${tokenAna}/cancelar`, {});
  check("Ana cancela pelo link do lembrete", cancelou.s === 200, cancelou);

  ({ ctx, page } = await abrir(t, S.empresaId, `/agenda?data=${dia}`));
  check("horário cancelado mostra a vaga oferecida para a Carla", await temTexto(page, "Vaga oferecida para Carla"), (await page.locator("main").innerText().catch(() => "")).slice(0, 400));
  await print(page, "3-agenda-vaga-oferecida");
  await page.getByRole("button", { name: /Lista de espera/ }).first().click();
  const zap = page.getByRole("dialog", { name: "Lista de espera" }).getByRole("link", { name: "Enviar no WhatsApp" });
  const href = (await zap.getAttribute("href").catch(() => "")) ?? "";
  const msg = decodeURIComponent(href.split("text=")[1] ?? "");
  check("botão do WhatsApp com a mensagem automática e o link da vaga", href.includes("wa.me/5516977770102") && msg.startsWith("Mensagem automática") && /\/espera\/[0-9a-f]{48}/.test(msg), msg.slice(0, 200));
  check("a mensagem não leva sobrenome nem o serviço", !msg.includes("Souza") && !msg.includes("Escova"), msg);
  await print(page, "4-enviar-vaga");
  const link = msg.match(/\/espera\/[0-9a-f]{48}/)?.[0];
  await ctx.close();

  // 3. A cliente abre o link e aceita.
  ({ ctx, page } = await abrir(null, null, link ?? "/espera/x"));
  check("link da vaga abre sem login com o primeiro nome", await temTexto(page, "Oi, Carla!"), (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
  check("página diz que é aviso automático", await temTexto(page, "aviso automático"), null);
  await print(page, "5-link-da-cliente");
  await page.getByRole("button", { name: "Quero esse horário" }).click();
  await page.waitForTimeout(2000);
  check("cliente aceitou e vê o horário confirmado", await temTexto(page, "Esse horário é seu"), (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
  await print(page, "6-cliente-aceitou");
  await ctx.close();

  // 4. A agenda mostra quem entrou no lugar.
  ({ ctx, page } = await abrir(t, S.empresaId, `/agenda?data=${dia}`));
  check("horário da Ana mostra que a Carla entrou no lugar", await temTexto(page, "Carla entrou no lugar"), (await page.locator("main").innerText().catch(() => "")).slice(0, 400));
  check("horário novo da Carla diz que entrou no lugar da Ana", await temTexto(page, "Entrou no lugar de Ana"), null);
  await print(page, "7-agenda-entrou-no-lugar");
  await ctx.close();

  // 5. Pelo link de agendar, uma cliente entra sozinha na lista de espera do dia.
  ({ ctx, page } = await abrir(null, null, `/agendar/${S.empresaId}`));
  await page.getByRole("button", { name: /Escova/ }).first().click();
  await page.waitForTimeout(2500);
  const botaoLista = page.getByRole("button", { name: "Entrar na lista de espera deste dia" });
  if (await botaoLista.isVisible().catch(() => false)) await botaoLista.click();
  const formLista = page.getByRole("form", { name: "Lista de espera" });
  check("link de agendar oferece a lista de espera do dia", await formLista.isVisible().catch(() => false), (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
  await formLista.getByRole("radio", { name: "Tarde" }).click();
  await formLista.getByLabel("Seu nome").fill("Helena Prado");
  await formLista.getByLabel("Seu WhatsApp (com DDD)").fill("16977770199");
  await print(page, "8-cliente-entra-na-lista");
  await formLista.getByRole("button", { name: "Entrar na lista de espera" }).click();
  await page.waitForTimeout(2000);
  check("cliente vê que entrou na lista de espera", await temTexto(page, "Você está na lista de espera"), (await page.locator("main").innerText().catch(() => "")).slice(0, 300));
  await print(page, "9-cliente-na-lista");
  await ctx.close();
  const naLista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
  check("a dona vê a Helena na lista, só à tarde", naLista?.esperando?.some((e) => e.clienteNome === "Helena Prado" && e.horaDe === "12:00" && e.horaAte === "18:00"), naLista?.esperando);

  // 6. Loja de outro ramo não vê a lista de espera.
  const V = await contaComEmpresa(0, "Loja Sem Espera QA");
  ({ ctx, page } = await abrir(V.token, V.empresaId, "/inicio"));
  check("loja de varejo não vê Lista de espera no Início", !(await temTexto(page, "Lista de espera")), null);
  await ctx.close();
} finally {
  await navegador.close();
}

console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
