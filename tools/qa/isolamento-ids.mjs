// Mesma categoria de loja (mesmos módulos): B tenta usar os ids da A no próprio empresaId.
import { req, check, contaComEmpresa, achados } from "./lib.mjs";
for (const tipo of [1, 2]) {
  const A = await contaComEmpresa(tipo, `A tipo ${tipo}`), B = await contaComEmpresa(tipo, `B tipo ${tipo}`);
  const PA = `/api/empresas/${A.empresaId}`, PB = `/api/empresas/${B.empresaId}`;
  for (const P of [PA, PB]) await req("POST", P + "/caixa/abrir", { valorAbertura: 0 }, P === PA ? A.token : B.token);
  const cli = (await req("POST", PA + "/clientes", { nome: "Cliente Da Ana" }, A.token)).j;
  const prod = (await req("POST", PA + "/produtos", { nome: "Produto A", preco: 10, custo: 5, estoque: 50, estoqueMinimo: 0 }, A.token)).j;
  const prodB = (await req("POST", PB + "/produtos", { nome: "Produto B", preco: 10, custo: 5, estoque: 50, estoqueMinimo: 0 }, B.token)).j;
  const venda = (await req("POST", PA + "/vendas", { clienteId: cli.id, formaPagamento: "Fiado", itens: [{ produtoId: prod.id, quantidade: 1 }] }, A.token));
  const contas = (await req("GET", PA + "/contas-receber", undefined, A.token)).j;
  const conta = Array.isArray(contas) ? contas[0] : contas?.contas?.[0];
  const t = [
    ["POST", "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: prod.id, quantidade: 1 }] }],
    ["POST", "/vendas", { clienteId: cli.id, formaPagamento: "PIX", itens: [{ produtoId: prodB.id, quantidade: 1 }] }],
    ["PUT", `/produtos/${prod.id}`, { nome: "Hack", preco: 1, custo: 0, estoque: 0, estoqueMinimo: 0 }],
    ["GET", `/clientes/${cli.id}/contas-receber`],
  ];
  if (prod?.id && venda.j?.id) t.push(["POST", `/vendas/${venda.j.id}/cancelar`, {}], ["DELETE", `/vendas/${venda.j.id}`], ["POST", `/vendas/${venda.j.id}/pagamentos`, { valor: 1, formaPagamento: 0 }]);
  if (conta?.id) t.push(["POST", `/contas-receber/${conta.id}/pagamento`, { formaPagamento: 0, valor: 1 }]);
  if (tipo === 1) {
    const com = (await req("POST", PA + "/comandas", { nomeCliente: "Mesa 1" }, A.token)).j;
    const item = (await req("POST", PA + `/comandas/${com.id}/itens`, { produtoId: prod.id, quantidade: 1 }, A.token)).j;
    const comB = (await req("POST", PB + "/comandas", { nomeCliente: "Mesa B" }, B.token)).j;
    t.push(["POST", `/comandas/${com.id}/itens`, { produtoId: prodB.id, quantidade: 1 }], ["POST", `/comandas/${comB.id}/itens`, { produtoId: prod.id, quantidade: 1 }],
      ["POST", `/comandas/${com.id}/fechar`, { formaPagamento: "PIX" }], ["DELETE", `/comandas/${com.id}`]);
    if (item?.id) t.push(["DELETE", `/comandas/${com.id}/itens/${item.id}`]);
  } else {
    const serv = (await req("POST", PA + "/servicos", { nome: "Corte", duracaoMinutos: 30, preco: 40 }, A.token)).j;
    const amanha = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const ag = (await req("POST", PA + "/agendamentos", { clienteId: cli.id, servicoId: serv.id, servicoNome: "Corte", data: amanha, hora: "14:00", duracaoMinutos: 30, valor: 40 }, A.token)).j;
    t.push(["PUT", `/servicos/${serv.id}`, { nome: "Hack", duracaoMinutos: 30, preco: 1 }], ["DELETE", `/servicos/${serv.id}`],
      ["POST", "/agendamentos", { clienteId: cli.id, servicoNome: "X", data: amanha, hora: "15:00", duracaoMinutos: 30, valor: 1 }],
      ["PUT", `/agendamentos/${ag.id}/status`, { status: "Cancelado" }], ["PUT", `/agendamentos/${ag.id}/chegou`, {}], ["PUT", `/agendamentos/${ag.id}/reagendar`, { data: amanha, hora: "16:00" }]);
  }
  for (const [m, p, b] of t) {
    const r = await req(m, PB + p, b, B.token);
    const ok = (r.s >= 400 && r.s < 500) || (m === "GET" && Array.isArray(r.j) && r.j.length === 0);
    check(`tipo ${tipo}: B com id da A ${m} ${p} -> ${r.s}`, ok, r.j);
  }
  if (!prod?.id) continue; // salão não tem o módulo de produtos ligado
  const prodDepois = (await req("GET", PA + "/produtos", undefined, A.token)).j;
  check(`tipo ${tipo}: produto da A intacto`, (prodDepois.itens ?? prodDepois).find?.(x => x.id === prod.id)?.nome === "Produto A", prodDepois);
}
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
