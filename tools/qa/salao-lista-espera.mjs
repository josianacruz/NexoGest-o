// Lista de espera do salão: quem cancela libera o horário e a vaga vai para a primeira da lista, uma pessoa por vez.
// Ela aceita ou diz que não pode pelo link (sem login). Confere as travas: outra loja não vê, loja sem agenda não usa,
// o link não mostra celular nem quem cancelou, e dois toques ou duas pessoas ao mesmo tempo nunca marcam o horário duas vezes.
import { req, check, contaComEmpresa, achados, novoIp } from "./lib.mjs";

const S = await contaComEmpresa(2, "Salão Espera QA");
const P = `/api/empresas/${S.empresaId}`, t = S.token;

// Daqui a 2 dias em Brasília (a agenda grava hora "de relógio").
const brasilia = new Date(Date.now() - 3 * 3600000);
const diaMais = (n) => new Date(Date.UTC(brasilia.getUTCFullYear(), brasilia.getUTCMonth(), brasilia.getUTCDate() + n)).toISOString().slice(0, 10);
const dia = diaMais(2);

const serv = (await req("POST", P + "/servicos", { nome: "Escova", duracaoMinutos: 60, preco: 50, permiteAutoagendamento: true }, t)).j;
const cli = {};
for (const [k, nome, tel] of [["ana", "Ana Lima", "16 97777-0001"], ["carla", "Carla Souza", "16 97777-0002"], ["bia", "Bia Reis", "16 97777-0003"], ["julia", "Júlia Prado", "16 97777-0004"]]) {
  cli[k] = (await req("POST", P + "/clientes", { nome, telefone: tel }, t)).j;
}
let r = await req("POST", P + "/agendamentos", { clienteId: cli.ana.id, servicoId: serv.id, servicoNome: "Escova", data: dia, hora: "10:00", duracaoMinutos: 60, valor: 50, forcarComConflito: true }, t);
check("dona marca Ana às 10:00", r.s === 200, r);
const agAna = r.j?.id;
r = await req("POST", P + "/agendamentos", { clienteId: cli.julia.id, servicoId: serv.id, servicoNome: "Escova", data: dia, hora: "11:00", duracaoMinutos: 60, valor: 50, forcarComConflito: true }, t);
check("dona marca Júlia às 11:00", r.s === 200, r);

// Lista de espera
r = await req("POST", P + "/agenda/espera", { clienteId: cli.carla.id, servicoId: serv.id, dia }, t);
check("Carla entra na lista de espera para o dia", r.s === 200, r);
r = await req("POST", P + "/agenda/espera", { clienteId: cli.carla.id, servicoId: serv.id, dia }, t);
check("Carla de novo no mesmo dia -> 409", r.s === 409, r.s);
r = await req("POST", P + "/agenda/espera", { clienteId: cli.bia.id, servicoId: serv.id, horaDe: "09:00", horaAte: "18:00" }, t);
check("Bia entra na lista (qualquer dia, 09:00 às 18:00)", r.s === 200, r);
r = await req("POST", P + "/agenda/espera", { clienteId: cli.bia.id, servicoId: serv.id, horaDe: "9h" }, t);
check("horário escrito errado -> 400", r.s === 400, r.s);
let lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
check("lista mostra as duas na ordem de chegada", lista?.esperando?.length === 2 && lista.esperando[0].clienteNome === "Carla Souza", lista);

// Travas entre lojas e por ramo
const B = await contaComEmpresa(2, "Outro Salão Espera QA");
r = await req("GET", P + "/agenda/espera", undefined, B.token);
check("outra loja não vê a lista -> 403", r.s === 403, r.s);
r = await req("POST", `/api/empresas/${B.empresaId}/agenda/espera`, { clienteId: cli.carla.id, servicoId: serv.id }, B.token);
check("outra loja não põe cliente que não é dela -> 400", r.s === 400, r.s);
const V = await contaComEmpresa(0, "Loja Varejo Espera QA");
r = await req("GET", `/api/empresas/${V.empresaId}/agenda/espera`, undefined, V.token);
check("loja sem agenda não usa lista de espera -> 403", r.s === 403, r.s);

// Ana cancela: a vaga vai para a Carla (só para ela)
r = await req("PUT", P + `/agendamentos/${agAna}/status`, { status: "Cancelado" }, t);
check("dona cancela o horário da Ana", r.s === 200, r);
lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
let abertas = (lista?.ofertas ?? []).filter((o) => o.status === "Aguardando");
check("vaga oferecida para uma pessoa só: a Carla", abertas.length === 1 && abertas[0].clienteNome === "Carla Souza" && abertas[0].clienteId === cli.carla.id && abertas[0].agendamentoCanceladoId === agAna, lista?.ofertas);
const tokenCarla = abertas[0]?.token;
check("link da vaga tem código secreto", typeof tokenCarla === "string" && tokenCarla.length === 48, tokenCarla);
let avisos = (await req("GET", P + "/notificacoes", undefined, t)).j;
check("sininho avisa que tem vaga para oferecer", Array.isArray(avisos) && avisos.some((n) => n.titulo === "Vaga para oferecer à lista de espera" && n.clienteNome === "Carla Souza"), avisos);

r = await req("PUT", P + `/agenda/espera/ofertas/${abertas[0]?.id}/enviada`, undefined, t);
check("dona toca em Enviar: começa o prazo", r.s === 200 && !!r.j.expiraEm, r);
r = await req("PUT", `/api/empresas/${B.empresaId}/agenda/espera/ofertas/${abertas[0]?.id}/enviada`, undefined, B.token);
check("outra loja não mexe na vaga -> 404", r.s === 404, r.s);

const L = (tk) => `/api/publico/espera/${tk}`;
r = await req("GET", L(tokenCarla));
check("link abre sem login", r.s === 200 && r.j.primeiroNome === "Carla" && r.j.status === "Aguardando", r);
const texto = JSON.stringify(r.j);
check("link não mostra celular, sobrenome nem quem cancelou", !texto.includes("97777") && !texto.includes("Souza") && !texto.includes("Ana"), r.j);
r = await req("GET", L("0".repeat(48)));
check("link inventado -> 404", r.s === 404, r.s);

// Carla não pode: a vaga vai para a Bia
r = await req("POST", L(tokenCarla) + "/recusar", {}, null, novoIp());
check("Carla diz que não pode", r.s === 200, r);
r = await req("POST", L(tokenCarla) + "/aceitar", {}, null, novoIp());
check("depois de recusar, o link da Carla não aceita mais -> 409", r.s === 409, r.s);
lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
abertas = (lista?.ofertas ?? []).filter((o) => o.status === "Aguardando");
check("a vaga passou para a Bia", abertas.length === 1 && abertas[0].clienteNome === "Bia Reis", lista?.ofertas);
check("Carla continua na lista", lista?.esperando?.some((e) => e.clienteNome === "Carla Souza" && e.status === "Esperando"), lista?.esperando);
const tokenBia = abertas[0]?.token;

// Bia aceita com dois toques e, ao mesmo tempo, uma cliente nova tenta o mesmo horário pela página de agendar.
const [a1, a2, outra] = await Promise.all([
  req("POST", L(tokenBia) + "/aceitar", {}, null, novoIp()),
  req("POST", L(tokenBia) + "/aceitar", {}, null, novoIp()),
  req("POST", `/api/publico/empresas/${S.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: dia, hora: "10:00", nomeCliente: "Dora Lima", celular: "16 97777-0009" }, null, novoIp()),
]);
const doDia = (await req("GET", P + `/agendamentos?inicio=${dia}&fim=${dia}`, undefined, t)).j;
const as10 = doDia.filter((x) => x.status !== "Cancelado" && x.dataHora.slice(11, 16) === "10:00");
check("nenhum horário dobrado às 10:00", as10.length === 1, [a1.s, a2.s, outra.s, as10]);
const daLista = doDia.filter((x) => x.origem === "ListaDeEspera");
if (a1.s === 200 || a2.s === 200) {
  check("Bia entrou no lugar, já confirmada, uma vez só", daLista.length === 1 && daLista[0].clienteNome === "Bia Reis" && daLista[0].status === "Confirmado" && daLista[0].entrouNoLugarDeId === agAna, daLista);
  avisos = (await req("GET", P + "/notificacoes", undefined, t)).j;
  check("sininho avisa que entrou no lugar", avisos.some((n) => n.titulo === "Lista de espera: cliente entrou no lugar"), avisos);
  lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
  check("Bia saiu da lista de espera", !lista.esperando.some((e) => e.clienteNome === "Bia Reis"), lista.esperando);
} else {
  check("a cliente nova pegou o horário e a vaga da Bia fechou", outra.s === 200 && daLista.length === 0, [a1, a2, outra]);
  lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
  check("Bia continua na lista esperando outro horário", lista.esperando.some((e) => e.clienteNome === "Bia Reis" && e.status === "Esperando"), lista.esperando);
}
const biaFicou = lista.esperando.some((e) => e.clienteNome === "Bia Reis");
const ana = doDia.find((x) => x.id === agAna);
check("agenda mostra a Ana cancelada", ana?.status === "Cancelado", ana);

// Botão "Oferecer à lista de espera" e tirar da lista
r = await req("POST", P + "/agenda/espera/oferecer", { agendamentoId: agAna }, t);
check("horário já preenchido não é oferecido de novo -> 409", r.s === 409, r.s);
const carla = lista.esperando.find((e) => e.clienteNome === "Carla Souza");
r = await req("DELETE", P + `/agenda/espera/${carla?.id}`, undefined, t);
check("dona tira a Carla da lista", r.s === 200, r);
lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
check("Carla saiu da lista", !lista.esperando.some((e) => e.clienteNome === "Carla Souza") && lista.esperando.length === (biaFicou ? 1 : 0), lista.esperando);

// Pelo link de agendar: a cliente entra sozinha na lista de espera do dia
const pubEspera = `/api/publico/empresas/${S.empresaId}/agenda/espera`;
const [e1, e2] = await Promise.all([
  req("POST", pubEspera, { servicoId: serv.id, data: dia, periodo: "manha", nomeCliente: "Gabi Rocha", celular: "16 97777-0010" }, null, novoIp()),
  req("POST", pubEspera, { servicoId: serv.id, data: dia, periodo: "manha", nomeCliente: "Gabi Rocha", celular: "16 97777-0010" }, null, novoIp()),
]);
check("cliente entra na lista pelo link (dois toques juntos não duplicam)", e1.s === 200 && e2.s === 200, [e1, e2]);
lista = (await req("GET", P + "/agenda/espera", undefined, t)).j;
const gabis = lista.esperando.filter((e) => e.clienteNome === "Gabi Rocha");
check("dona vê a Gabi uma vez, de manhã", gabis.length === 1 && gabis[0].horaDe === "08:00" && gabis[0].horaAte === "12:00", lista.esperando);
const clientes = (await req("GET", P + "/clientes", undefined, t)).j;
check("Gabi virou uma cliente só", Array.isArray(clientes) && clientes.filter((x) => x.nome === "Gabi Rocha").length === 1, clientes?.length);
r = await req("POST", pubEspera, { servicoId: serv.id, data: dia, periodo: "madrugada", nomeCliente: "Gabi Rocha", celular: "16 97777-0010" }, null, novoIp());
check("período inventado -> 400", r.s === 400, r.s);
r = await req("POST", `/api/publico/empresas/${V.empresaId}/agenda/espera`, { servicoId: serv.id, data: dia, nomeCliente: "Gabi Rocha", celular: "16 97777-0010" }, null, novoIp());
check("loja sem agenda não recebe lista pelo link -> 404", r.s === 404, r.s);

console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
