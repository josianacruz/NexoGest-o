// Lembrete do dia anterior: a dona pega o link de cada horário de amanhã e a cliente confirma, remarca ou cancela
// sem login. Confere também as travas: outra loja não vê, loja sem agenda não usa, e o link só mexe no próprio horário.
import { req, check, contaComEmpresa, achados, novoIp } from "./lib.mjs";

const S = await contaComEmpresa(2, "Salão Lembrete QA");
const P = `/api/empresas/${S.empresaId}`, t = S.token;
const pubAgenda = `/api/publico/empresas/${S.empresaId}/agenda`;

// Amanhã e depois de amanhã em Brasília (a agenda grava hora "de relógio").
const brasilia = new Date(Date.now() - 3 * 3600000);
const diaMais = (n) => new Date(Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth(), brasilia.getUTCDate() + n)).toISOString().slice(0, 10);
const amanha = diaMais(1), depois = diaMais(2);

const serv = (await req("POST", P + "/servicos", { nome: "Escova", duracaoMinutos: 60, preco: 50, permiteAutoagendamento: true }, t)).j;
const cli = (await req("POST", P + "/clientes", { nome: "Carla Souza", telefone: "16 97777-1111" }, t)).j;
let r = await req("POST", P + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Escova", data: amanha, hora: "10:00", duracaoMinutos: 60, valor: 50, forcarComConflito: true }, t);
check("dona marca um horário para amanhã", r.s === 200, r);
const agId = r.j?.id;

r = await req("GET", P + "/agendamentos/lembretes/amanha", undefined, t);
const item = Array.isArray(r.j) ? r.j.find((x) => x.id === agId) : null;
check("lembretes de amanhã trazem o horário com link", !!item?.token && item.token.length === 48, r);
const token = item?.token;
r = await req("GET", P + "/agendamentos/lembretes/amanha", undefined, t);
check("abrir de novo mantém o mesmo link", Array.isArray(r.j) && r.j.find((x) => x.id === agId)?.token === token, r.j);

// Confirmar pela agenda (qualquer dia): o horário já nasce com o link da cliente e a agenda entrega o link.
r = await req("POST", P + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Escova", data: depois, hora: "15:00", duracaoMinutos: 60, valor: 50, forcarComConflito: true }, t);
check("horário novo já vem com o link da cliente", r.s === 200 && r.j?.tokenLembrete?.length === 48, r);
const tokDepois = r.j?.tokenLembrete, idDepois = r.j?.id;
r = await req("GET", P + `/agendamentos?inicio=${depois}&fim=${depois}`, undefined, t);
check("agenda entrega o link para o botão Confirmar", Array.isArray(r.j) && r.j.some((x) => x.tokenLembrete === tokDepois), r.j);
r = await req("GET", `/api/publico/lembretes/${tokDepois}`);
check("esse link abre para a cliente", r.s === 200 && r.j?.primeiroNome === "Carla", r);
r = await req("PUT", P + `/agendamentos/${idDepois}/status`, { status: "Cancelado" }, t);
check("dona desmarca esse horário de teste", r.s === 200, r);

// Travas entre lojas e por ramo
const B = await contaComEmpresa(2, "Outro Salão QA");
r = await req("GET", P + "/agendamentos/lembretes/amanha", undefined, B.token);
check("outra loja não vê os lembretes -> 403", r.s === 403, r.s);
r = await req("PUT", `/api/empresas/${B.empresaId}/agendamentos/lembretes/${agId}/enviado`, undefined, B.token);
check("outra loja não marca lembrete de horário que não é dela -> 404", r.s === 404, r);
const V = await contaComEmpresa(0, "Loja Varejo QA");
r = await req("GET", `/api/empresas/${V.empresaId}/agendamentos/lembretes/amanha`, undefined, V.token);
check("loja sem agenda não usa lembretes -> 403", r.s === 403, r.s);

// Link da cliente
const L = `/api/publico/lembretes/${token}`;
r = await req("GET", L);
check("link abre sem login", r.s === 200 && r.j.servicoNome === "Escova" && r.j.primeiroNome === "Carla", r);
check("link não mostra celular nem sobrenome", !JSON.stringify(r.j).includes("97777") && !JSON.stringify(r.j).includes("Souza"), r.j);
r = await req("GET", `/api/publico/lembretes/${"0".repeat(48)}`);
check("link inventado -> 404", r.s === 404, r.s);

r = await req("PUT", P + `/agendamentos/lembretes/${agId}/enviado`, undefined, t);
check("dona marca lembrete enviado", r.s === 200 && !!r.j.lembreteEnviadoEm, r);

const [c1, c2] = await Promise.all([req("POST", L + "/confirmar", {}, null, novoIp()), req("POST", L + "/confirmar", {}, null, novoIp())]);
check("cliente confirma (dois toques ao mesmo tempo não quebram)", c1.s === 200 && c2.s === 200, [c1, c2]);
let ag = (await req("GET", P + `/agendamentos?inicio=${amanha}&fim=${amanha}`, undefined, t)).j.find((x) => x.id === agId);
check("agenda da dona mostra Confirmado", ag?.status === "Confirmado", ag);
let avisos = (await req("GET", P + "/notificacoes", undefined, t)).j;
check("sininho avisa que confirmou", Array.isArray(avisos) && avisos.some((n) => n.titulo === "Cliente confirmou pelo lembrete" && n.agendamentoId === agId), avisos);

// Tenho uma dúvida: vai para o sininho da dona com o celular da cliente; outra loja não vê.
r = await req("POST", L + "/duvida", { texto: "Posso chegar 10 minutos antes?" }, null, novoIp());
check("cliente manda uma dúvida pelo link", r.s === 200 && r.j?.enviada === true, r);
r = await req("POST", L + "/duvida", { texto: " " }, null, novoIp());
check("dúvida vazia -> 400", r.s === 400, r.s);
avisos = (await req("GET", P + "/notificacoes", undefined, t)).j;
const duv = Array.isArray(avisos) ? avisos.find((n) => n.titulo === "Cliente tem uma dúvida" && n.agendamentoId === agId) : null;
check("sininho mostra a dúvida com o celular para responder", duv?.texto === "Posso chegar 10 minutos antes?" && /97777/.test(duv?.clienteTelefone ?? ""), duv);
r = await req("GET", `/api/empresas/${B.empresaId}/notificacoes`, undefined, B.token);
check("outra loja não vê a dúvida", Array.isArray(r.j) && !r.j.some((n) => n.titulo === "Cliente tem uma dúvida"), r.j);

// Remarcar: disputa pelo mesmo horário com uma cliente nova pela página de agendar
r = await req("GET", `${L}/horarios?data=${depois}`);
const livres = Array.isArray(r.j) ? r.j : [];
check("horários livres para remarcar", livres.length > 0, r);
const h = livres[0];
const [rem, nova] = await Promise.all([
  req("POST", L + "/remarcar", { data: depois, hora: h }, null, novoIp()),
  req("POST", `${pubAgenda}/agendamento`, { servicoId: serv.id, data: depois, hora: h, nomeCliente: "Dora Lima", celular: "16 97777-2222" }, null, novoIp()),
]);
check("remarcar e outra cliente no mesmo horário ao mesmo tempo: só uma fica", [rem.s, nova.s].filter((s) => s === 200).length === 1, [rem.s, nova.s, rem.j, nova.j]);
const doDia = (await req("GET", P + `/agendamentos?inicio=${depois}&fim=${depois}`, undefined, t)).j.filter((x) => x.status !== "Cancelado" && x.dataHora.slice(11, 16) === h);
check("nenhum horário dobrado", doDia.length === 1, doDia);
if (rem.s !== 200) {
  const outro = livres.find((x) => x !== h);
  r = await req("POST", L + "/remarcar", { data: depois, hora: outro }, null, novoIp());
  check("remarca para outro horário livre", r.s === 200, r);
}
r = await req("POST", L + "/remarcar", { data: depois, hora: "03:00" }, null, novoIp());
check("remarcar de madrugada -> 400", r.s === 400, r.s);
avisos = (await req("GET", P + "/notificacoes", undefined, t)).j;
check("sininho avisa que remarcou", avisos.some((n) => n.titulo === "Cliente remarcou pelo lembrete"), avisos);

// Cancelar
r = await req("POST", L + "/cancelar", {}, null, novoIp());
check("cliente cancela pelo link", r.s === 200 && r.j.status === "Cancelado", r);
ag = (await req("GET", P + `/agendamentos?inicio=${depois}&fim=${depois}`, undefined, t)).j.find((x) => x.id === agId);
check("agenda da dona mostra Cancelado", ag?.status === "Cancelado", ag);
r = await req("POST", L + "/confirmar", {}, null, novoIp());
check("depois de cancelado não confirma mais -> 409", r.s === 409, r.s);

console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
