import { req, check, contaComEmpresa, achados } from "./lib.mjs";
const s = await contaComEmpresa(2, "Salão QA");
const P = `/api/empresas/${s.empresaId}`;
let r = await req("POST", P + "/servicos", { nome: "Corte", duracaoMinutos: 60, preco: 50, permiteAutoagendamento: true }, s.token);
const serv = r.j; check("serviço criado", r.s === 200, r);
r = await req("POST", P + "/servicos", { nome: "Grátis neg", duracaoMinutos: 60, preco: -5 }, s.token);
check("serviço preço negativo 400", r.s === 400, r);
r = await req("POST", P + "/servicos", { nome: "Duração enorme", duracaoMinutos: 100000, preco: 5 }, s.token);
check("serviço duração 100000 min recusado", r.s === 400, r);
const cli = (await req("POST", P + "/clientes", { nome: "Bia", telefone: "16 98888-1111" }, s.token)).j;
const amanha = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
r = await req("POST", P + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Corte", data: amanha, hora: "10:00", duracaoMinutos: 60, valor: -50 }, s.token);
check("agendamento valor negativo recusado", r.s === 400, r);
r = await req("POST", P + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Corte", data: amanha, hora: "25:99", duracaoMinutos: 60, valor: 50 }, s.token);
check("hora 25:99 recusada", r.s === 400, r);
r = await req("POST", P + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Corte", data: amanha, hora: "10:00", duracaoMinutos: 60, valor: 50 }, s.token);
check("agendamento ok", r.s === 200, r);
const ag = r.j;
r = await req("POST", P + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Corte", data: amanha, hora: "10:30", duracaoMinutos: 60, valor: 50 }, s.token);
check("horário em cima avisa conflito 409", r.s === 409, r);
// público
r = await req("GET", `/api/publico/empresas/999999/agenda/pagina`);
check("página de empresa inexistente 404", r.s === 404, r);
r = await req("GET", `/api/publico/empresas/${s.empresaId}/agenda/horarios?servicoId=${serv.id}&data=${amanha}`);
check("horários públicos", r.s === 200, r);
r = await req("GET", `/api/publico/empresas/${s.empresaId}/agenda/horarios?servicoId=${serv.id}&data=lixo`);
check("horários com data lixo sem 500", r.s !== 500, r);
r = await req("POST", `/api/publico/empresas/${s.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: amanha, hora: "10:00", nomeCliente: "Carla", celular: "16 97777-2222" });
check("link: horário ocupado recusado", r.s === 409 || r.s === 400, r);
r = await req("POST", `/api/publico/empresas/${s.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: amanha, hora: "14:00", nomeCliente: "<script>alert(1)</script>", celular: "16 97777-2222" });
console.log("link nome com script:", r.s);
r = await req("POST", `/api/publico/empresas/${s.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: amanha, hora: "15:00", nomeCliente: "Carla", celular: "123" });
check("link celular curto recusado", r.s === 400, r);
r = await req("POST", `/api/publico/empresas/${s.empresaId}/agenda/agendamento`, {});
check("link corpo vazio sem 500", r.s !== 500, r);
// status
r = await req("PUT", P + `/agendamentos/${ag.id}/status`, { status: "Concluido", valorRecebido: -5, formaPagamento: "PIX" }, s.token);
check("concluir com valor negativo recusado", r.s === 400, r);
r = await req("PUT", P + `/agendamentos/${ag.id}/status`, { status: "Xyz" }, s.token);
check("status inválido 400", r.s === 400, r);
// config
r = await req("PUT", P + "/agenda/configuracao", { horasAntesLembrete: -1, horasMinimasCancelamento: 2, cobrarCancelamentoForaPrazo: false }, s.token);
check("config negativa 400", r.s === 400, r);
// relatórios / cobranças
for (const rota of ["/relatorios/resumo", "/relatorios/formas-pagamento", "/relatorios/vendas", "/relatorios/pagamentos", "/contas-receber", "/contas-receber/resumo", "/clientes/sumidos", "/clientes/aniversariantes?mes=13", "/notificacoes", "/caixa/historico", "/agendamentos/resumo", "/agendamentos/cobrancas"]) {
  r = await req("GET", P + rota, undefined, s.token);
  check(`GET ${rota} sem 500`, r.s !== 500, r);
}
// isolamento: outra empresa tenta rotas do salão
const o = await contaComEmpresa(2, "Outro salão");
for (const rota of ["/agendamentos", "/clientes", "/servicos", "/relatorios/resumo", "/contas-receber", "/caixa", "/notificacoes", "/agenda/configuracao"]) {
  r = await req("GET", P + rota, undefined, o.token);
  check(`outra empresa não lê ${rota}`, r.s === 403 || r.s === 404, r);
}
r = await req("PUT", P + `/agendamentos/${ag.id}/status`, { status: "Cancelado" }, o.token);
check("outra empresa não cancela agendamento", r.s === 403 || r.s === 404, r);
r = await req("DELETE", P + `/clientes/${cli.id}`, undefined, o.token);
check("outra empresa não exclui cliente", r.s === 403 || r.s === 404, r);
console.log("\nACHADOS:", achados);
