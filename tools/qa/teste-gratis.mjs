// Teste grátis: loja nova em teste, prazo vencido tranca a loja (402) sem apagar nada, link público para de aceitar,
// e a administradora prorroga, bloqueia e libera. Vence o prazo mexendo direto no banco LOCAL (nunca na produção).
import { execFileSync } from "node:child_process";
import { req, check, contaComEmpresa, achados, novoIp, tokenDaAdmin } from "./lib.mjs";
const banco = process.env.QA_DB ?? "nexo_diario";
const sql = (q) => execFileSync("psql", ["-h", "127.0.0.1", "-U", "nexo", "-d", banco, "-qtAc", q], { env: { ...process.env, PGPASSWORD: "nexo" } }).toString().trim();

const adm = await tokenDaAdmin();

const L = await contaComEmpresa(2, "Salão Teste Grátis");
const P = `/api/empresas/${L.empresaId}`;
let r = await req("GET", "/api/empresas/minhas", undefined, L.token);
const minha = r.j.find((e) => e.id === L.empresaId);
check("loja nova está em teste com 15 dias", minha?.acesso?.situacao === "EmTeste" && minha.acesso.diasRestantes === 15, minha?.acesso);
await req("POST", P + "/clientes", { nome: "Carla Souza" }, L.token);
const serv = (await req("POST", P + "/servicos", { nome: "Escova", duracaoMinutos: 60, preco: 50, permiteAutoagendamento: true }, L.token)).j;

sql(`UPDATE "Empresas" SET "TesteAte" = now() - interval '1 hour' WHERE "Id" = ${L.empresaId}`);
r = await req("GET", P + "/clientes", undefined, L.token);
check("prazo vencido: a loja recebe 402 com explicação", r.s === 402 && r.j?.codigo === "acesso_bloqueado", r);
r = await req("GET", "/api/empresas/minhas", undefined, L.token);
check("o menu sabe que a loja está parada", r.j.find((e) => e.id === L.empresaId)?.acesso?.bloqueia === true, r.j);
const amanha = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
r = await req("POST", `/api/publico/empresas/${L.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: amanha, hora: "10:00", nomeCliente: "Dora Lima", celular: "16 97777-2222" }, null, novoIp());
check("link público não aceita agendamento de loja parada", r.s === 409, r);
check("nada foi apagado", sql(`SELECT count(*) FROM "Clientes" WHERE "EmpresaId" = ${L.empresaId}`) === "1");

r = await req("GET", "/api/admin/novos-clientes", undefined, adm);
const loja = r.j.contas.flatMap((c) => c.lojas).find((l) => l.id === L.empresaId);
check("Novos clientes mostra Teste acabou", loja?.situacao === "TesteAcabou", loja);
r = await req("PUT", `/api/admin/empresas/${L.empresaId}/acesso`, { acao: "prorrogar", dias: 7 }, adm);
check("prorrogar 7 dias", r.s === 200 && r.j.diasRestantes === 7, r);
r = await req("GET", P + "/clientes", undefined, L.token);
check("depois de prorrogar a loja volta a usar", r.s === 200 && r.j.length === 1, r);
await req("PUT", `/api/admin/empresas/${L.empresaId}/acesso`, { acao: "bloquear" }, adm);
r = await req("GET", P + "/clientes", undefined, L.token);
check("bloquear agora tranca", r.s === 402, r);
await req("PUT", `/api/admin/empresas/${L.empresaId}/acesso`, { acao: "liberar" }, adm);
r = await req("GET", "/api/empresas/minhas", undefined, L.token);
check("liberar deixa a loja sem prazo", r.j.find((e) => e.id === L.empresaId)?.acesso?.situacao === "Liberada", r.j);
r = await req("PUT", `/api/admin/empresas/${L.empresaId}/acesso`, { acao: "liberar" }, L.token);
check("a dona não consegue se liberar sozinha", r.s === 403, r);
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
