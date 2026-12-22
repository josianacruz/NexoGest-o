import { req, check, contaComEmpresa, achados, novoIp } from "./lib.mjs";
const S = await contaComEmpresa(2, "Salão QA");
const P = `/api/empresas/${S.empresaId}`, t = S.token, pub = `/api/publico/empresas/${S.empresaId}/agenda`;
const serv = (await req("POST", P + "/servicos", { nome: "Escova", duracaoMinutos: 60, preco: 50, permiteAutoagendamento: true }, t)).j;
let dia, horas = [];
for (let d = 1; d <= 7 && horas.length === 0; d++) {
  dia = new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
  const r = await req("GET", `${pub}/horarios?servicoId=${serv.id}&data=${dia}`);
  horas = Array.isArray(r.j) ? r.j : (r.j?.horarios ?? []);
}
check("link público mostra horários livres", horas.length > 0, horas);
const h0 = typeof horas[0] === "string" ? horas[0] : horas[0]?.hora;
const [a, b] = await Promise.all([
  req("POST", `${pub}/agendamento`, { servicoId: serv.id, data: dia, hora: h0, nomeCliente: "Carla Souza", celular: "16 97777-1111" }, null, novoIp()),
  req("POST", `${pub}/agendamento`, { servicoId: serv.id, data: dia, hora: h0, nomeCliente: "Dora Lima", celular: "16 97777-2222" }, null, novoIp()),
]);
check("duas clientes no mesmo horário ao mesmo tempo: só uma marca", [a.s, b.s].filter(s => s === 200).length === 1, [a.s, b.s, a.j?.mensagem, b.j?.mensagem]);
let r = await req("GET", `${pub}/horarios?servicoId=${serv.id}&data=${dia}`);
const depois = Array.isArray(r.j) ? r.j : (r.j?.horarios ?? []);
check("o horário marcado some da lista", !depois.some(x => (typeof x === "string" ? x : x.hora) === h0), depois.slice(0, 5));
r = await req("POST", `${pub}/agendamento`, { servicoId: serv.id, data: "2020-01-01", hora: "10:00", nomeCliente: "Eva Reis", celular: "16 97777-3333" }, null, novoIp());
check("data no passado -> 400", r.s === 400, r); console.log("     ", r.j?.mensagem);
r = await req("POST", `${pub}/agendamento`, { servicoId: serv.id, data: dia, hora: "03:00", nomeCliente: "Eva Reis", celular: "16 97777-3333" }, null, novoIp());
check("3 da manhã -> 400", r.s === 400, r); console.log("     ", r.j?.mensagem);
r = await req("POST", `${pub}/agendamento`, { servicoId: serv.id, data: dia, hora: "25:99", nomeCliente: "Eva Reis", celular: "16 97777-3333" }, null, novoIp());
check("hora inventada -> 400", r.s === 400, r);
r = await req("POST", `${pub}/agendamento`, { servicoId: 999999, data: dia, hora: h0, nomeCliente: "Eva Reis", celular: "16 97777-3333" }, null, novoIp());
check("serviço de outra loja / inexistente -> 404", r.s === 404, r);
// Dona conclui o atendimento e a cobrança aparece
const lista = (await req("GET", P + `/agendamentos?inicio=${dia}&fim=${dia}`, undefined, t)).j;
const ag = (Array.isArray(lista) ? lista : lista?.itens ?? [])[0];
check("agendamento aparece na agenda da dona", !!ag, lista);
if (ag) {
  await req("POST", P + "/caixa/abrir", { valorAbertura: 0 }, t);
  r = await req("PUT", P + `/agendamentos/${ag.id}/status`, { status: "Concluido", valorRecebido: 20, formaPagamento: "PIX" }, t);
  console.log("      concluir (sem receber):", r.s, r.j?.mensagem ?? "");
  const cr = (await req("GET", P + "/contas-receber", undefined, t)).j;
  const lc = Array.isArray(cr) ? cr : (cr?.itens ?? cr?.contas ?? []);
  check("o que faltou (R$ 30) foi para Cobranças", lc.some(c => Number(c.valorPendente) === 30), cr);
  const c = lc[0];
  if (c) {
    const [p1, p2] = await Promise.all([req("POST", P + `/contas-receber/${c.id}/pagamento`, { formaPagamento: 0, valor: 30 }, t), req("POST", P + `/contas-receber/${c.id}/pagamento`, { formaPagamento: 0, valor: 30 }, t)]);
    check("pagar a mesma cobrança duas vezes ao mesmo tempo: só uma vale", [p1.s, p2.s].filter(s => s === 200).length === 1, [p1.s, p2.s, p1.j, p2.j]);
    const rel = (await req("GET", P + "/relatorios/resumo", undefined, t)).j;
    check("relatório recebeu 50 (20 + 30), não 80", Number(rel.totalRecebido) === 50, rel);
  }
}
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
