// Toda rota de loja: token de outra loja dá 403, sem login dá 401, e trocar ids na mão não mexe nos dados da outra.
import { fileURLToPath } from "node:url";
import { req, check, contaComEmpresa, achados } from "./lib.mjs";
import { rotasDaApi } from "./rotas.mjs";
const rotas = rotasDaApi(fileURLToPath(new URL("../../src/NexoGestao.Api", import.meta.url)))
  .filter(([, p]) => p.includes("{empresaId:int}") && !p.includes("publico"));
const A = await contaComEmpresa(2, "Salão da Ana");
const B = await contaComEmpresa(0, "Loja do Beto");
// Dados na loja A
const PA = `/api/empresas/${A.empresaId}`;
const cli = (await req("POST", PA + "/clientes", { nome: "Cliente Da Ana", telefone: "16 99999-1111" }, A.token)).j;
const serv = (await req("POST", PA + "/servicos", { nome: "Corte", duracaoMinutos: 30, preco: 40 }, A.token)).j;
const amanha = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const ag = (await req("POST", PA + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Corte", data: amanha, hora: "14:00", duracaoMinutos: 30, valor: 40 }, A.token));
console.log("setup A:", cli.id, serv.id, ag.s, JSON.stringify(ag.j).slice(0, 120));
// 1) token da B na empresa da A: tudo tem que ser 403 (ou 400 de corpo inválido antes de entrar)
let vazou = 0;
for (const [m, p] of rotas) {
  const url = p.replace("{empresaId:int}", A.empresaId).replace(/\{[a-zA-Z]+(:int)?\}/g, "1");
  const r = await req(m, url, m === "GET" || m === "DELETE" ? undefined : {}, B.token);
  if (r.s < 400 || r.s >= 500) { vazou++; check(`B em A: ${m} ${p} -> ${r.s}`, false, r.j); }
}
check(`token de outra loja recusado em ${rotas.length} rotas`, vazou === 0, vazou);
// 2) B usando o próprio empresaId com ids da A
const PB = `/api/empresas/${B.empresaId}`;
const tent = [
  ["PUT", `/clientes/${cli.id}`, { nome: "Hackeado" }],
  ["DELETE", `/clientes/${cli.id}`],
  ["GET", `/clientes/${cli.id}/contas-receber`],
  ["PUT", `/servicos/${serv.id}`, { nome: "Hack", duracaoMinutos: 30, preco: 1 }],
  ["DELETE", `/servicos/${serv.id}`],
  ["POST", `/vendas`, { clienteId: cli.id, itens: [], formaPagamento: "PIX" }],
];
if (ag.j?.id) tent.push(["PUT", `/agendamentos/${ag.j.id}/status`, { status: "Cancelado" }], ["PUT", `/agendamentos/${ag.j.id}/chegou`, {}], ["PUT", `/agendamentos/${ag.j.id}/reagendar`, { data: amanha, hora: "16:00" }]);
for (const [m, p, b] of tent) {
  const r = await req(m, PB + p, b, B.token);
  const vazio = m === "GET" && Array.isArray(r.j) && r.j.length === 0;
  check(`B com id da A: ${m} ${p} não funciona (${r.s})`, (r.s >= 400 && r.s < 500) || vazio, r.j);
}
const lista = (await req("GET", PA + "/clientes", undefined, A.token)).j;
check("cliente da A continua intacto", lista.find(c => c.id === cli.id)?.nome === "Cliente Da Ana", lista);
// 3) sem token. Duas rotas são abertas de propósito: a foto de uma novidade (aparece no link da loja) e a
// chamada do agendador do Radar (usa uma chave própria em vez de login).
const abertas = new Set(["/api/empresas/{empresaId:int}/stories/{storyId:int}/imagem", "/api/empresas/{empresaId:int}/afiliados/radar/executar-agendadas"]);
let semToken = 0;
for (const [m, p] of rotas.filter(([, p]) => !abertas.has(p))) {
  const r = await req(m, p.replace("{empresaId:int}", A.empresaId).replace(/\{[a-zA-Z]+(:int)?\}/g, "1"), m === "GET" || m === "DELETE" ? undefined : {}, null);
  if (r.s !== 401) { semToken++; check(`sem login: ${m} ${p} -> ${r.s}`, false, r.j); }
}
check("sem login dá 401 em todas", semToken === 0, semToken);
// 4) token inventado / vencido
let r = await req("GET", PA + "/clientes", undefined, A.token.slice(0, -4) + "abcd");
check("token adulterado -> 401", r.s === 401, r.s);
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
