import { req, check, contaComEmpresa, achados } from "./lib.mjs";
const a = await contaComEmpresa(1, "Lanchonete A");
const P = `/api/empresas/${a.empresaId}`;
const est = async (id) => (await req("GET", P + "/produtos", undefined, a.token)).j.find(p => p.id === id).estoque;
const x = (await req("POST", P + "/produtos", { nome: "X-Burguer", preco: 20, custo: 8, estoque: 10, estoqueMinimo: 2 }, a.token)).j;
const coca = (await req("POST", P + "/produtos", { nome: "Coca", preco: 6, custo: 3, estoque: 10, estoqueMinimo: 2 }, a.token)).j;
const combo = (await req("POST", P + "/produtos", { nome: "Combo", preco: 22, custo: 0, estoque: 0, estoqueMinimo: 0, itensCombo: [{ produtoId: x.id, quantidade: 1 }, { produtoId: coca.id, quantidade: 1 }] }, a.token)).j;
check("combo criado", combo.id > 0, combo);
let r = await req("POST", P + "/produtos", { nome: "Combo de combo", preco: 1, custo: 0, estoque: 0, estoqueMinimo: 0, itensCombo: [{ produtoId: combo.id, quantidade: 1 }] }, a.token);
check("combo dentro de combo recusado", r.s === 400, r);
r = await req("POST", P + "/produtos", { nome: "Combo qtd 0", preco: 1, custo: 0, estoque: 0, estoqueMinimo: 0, itensCombo: [{ produtoId: x.id, quantidade: 0 }] }, a.token);
check("combo com quantidade 0 recusado", r.s === 400, r);
await req("POST", P + "/caixa/abrir", { valorAbertura: 0 }, a.token);
// comandas
const cmd = (await req("POST", P + "/comandas", { nomeCliente: "Mesa 1" }, a.token)).j;
r = await req("POST", P + `/comandas/${cmd.id}/itens`, { produtoId: combo.id, quantidade: 2 }, a.token);
check("item combo na comanda", r.s === 200, r);
r = await req("POST", P + `/comandas/${cmd.id}/itens`, { produtoId: x.id, quantidade: -3 }, a.token);
check("item negativo recusado", r.s === 400, r);
r = await req("POST", P + `/comandas/${cmd.id}/fechar`, { formaPagamento: "Dinheiro", valorRecebido: 10 }, a.token);
check("fechar comanda pagando menos sem cliente recusado", r.s === 400, r);
const cli = (await req("POST", P + "/clientes", { nome: "João", telefone: "16 97777-1111" }, a.token)).j;
r = await req("POST", P + `/comandas/${cmd.id}/fechar`, { formaPagamento: "Dinheiro", valorRecebido: 10, clienteId: cli.id }, a.token);
check("fechar comanda dinheiro parcial ok", r.s === 200, r);
r = await req("GET", P + "/contas-receber", undefined, a.token);
check("resto da comanda em Cobranças", r.s === 200 && r.j.length === 1, r);
check("estoque X depois do combo x2 = 8", (await est(x.id)) === 8, await est(x.id));
const fechar2 = await req("POST", P + `/comandas/${cmd.id}/fechar`, { formaPagamento: "PIX" }, a.token);
check("fechar comanda 2x recusado", fechar2.s !== 200, fechar2);
// duplo clique fechar comanda
const cmd2 = (await req("POST", P + "/comandas", { nomeCliente: "Mesa 2" }, a.token)).j;
await req("POST", P + `/comandas/${cmd2.id}/itens`, { produtoId: coca.id, quantidade: 1 }, a.token);
const dupla = await Promise.all([1,2,3].map(() => req("POST", P + `/comandas/${cmd2.id}/fechar`, { formaPagamento: "PIX" }, a.token)));
check("3 cliques em fechar = 1 venda", dupla.filter(d => d.s === 200).length === 1, dupla.map(d => d.s));
// fechar comanda com desconto (valor final): Coca de R$ 6 cobrando R$ 5
const cmd3 = (await req("POST", P + "/comandas", { nomeCliente: "Mesa 3" }, a.token)).j;
await req("POST", P + `/comandas/${cmd3.id}/itens`, { produtoId: coca.id, quantidade: 1 }, a.token);
r = await req("POST", P + `/comandas/${cmd3.id}/fechar`, { formaPagamento: "PIX", desconto: 7 }, a.token);
check("desconto maior que a comanda recusado", r.s === 400, r);
r = await req("POST", P + `/comandas/${cmd3.id}/fechar`, { formaPagamento: "PIX", desconto: 1 }, a.token);
check("fechar comanda com desconto cobra o valor final", r.s === 200 && Number(r.j.total) === 5, r);
// vendas + cancelar
const v = (await req("POST", P + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: x.id, quantidade: 3 }] }, a.token)).j;
const antes = await est(x.id);
const canc = await Promise.all([1,2,3].map(() => req("POST", P + `/vendas/${v.id}/cancelar`, undefined, a.token)));
check("3 cliques em cancelar = 1", canc.filter(c => c.s === 200).length === 1, canc.map(c => c.s));
check("cancelar devolve 3 só uma vez", (await est(x.id)) === antes + 3, { antes, depois: await est(x.id) });
r = await req("DELETE", P + `/vendas/${v.id}`, undefined, a.token);
check("excluir venda cancelada não devolve de novo", r.s === 200 && (await est(x.id)) === antes + 3, { r, depois: await est(x.id) });
// excluir cliente com dívida
r = await req("DELETE", P + `/clientes/${cli.id}`, undefined, a.token);
console.log("excluir cliente com dívida:", r.s, JSON.stringify(r.j));
r = await req("GET", P + "/contas-receber", undefined, a.token);
console.log("cobranças depois:", r.s, JSON.stringify(r.j).slice(0,300));
// fiado na venda
const vf = await req("POST", P + "/vendas", { formaPagamento: "Fiado", clienteId: cli.id, dataVencimento: "2027-01-10", itens: [{ produtoId: coca.id, quantidade: 1 }] }, a.token);
console.log("fiado com cliente excluído:", vf.s, JSON.stringify(vf.j).slice(0,200));
// caixa fechar e venda depois (a venda fiado acima é recusada de propósito; esta é uma venda normal)
const vPix = await req("POST", P + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: coca.id, quantidade: 1 }] }, a.token);
r = await req("POST", P + "/caixa/fechar", { valorContado: 10 }, a.token);
check("fechar caixa", r.s === 200, r);
r = await req("POST", P + `/vendas/${vPix.j.id}/cancelar`, undefined, a.token);
check("cancelar venda de caixa fechado recusa", r.s === 400, r);
// relatorios
r = await req("GET", P + "/relatorios/resumo", undefined, a.token);
check("relatório resumo sem erro", r.s === 200, r);
r = await req("GET", P + "/relatorios/vendas?inicio=2027-13-45", undefined, a.token);
check("relatório data inválida sem 500", r.s !== 500, r);
r = await req("GET", P + "/relatorios/vendas?inicio=2027-01-10&fim=2020-01-01", undefined, a.token);
check("relatório fim antes do início sem 500", r.s !== 500, r);
console.log("\nACHADOS:", achados);
