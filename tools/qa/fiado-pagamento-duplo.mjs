// Mesma corrida no pagamento de fiado de uma venda (Vendas > Receber).
import { req, check, contaComEmpresa, achados } from "./lib.mjs";
const L = await contaComEmpresa(0, "Loja Fiado");
const P = `/api/empresas/${L.empresaId}`, t = L.token;
await req("POST", P + "/caixa/abrir", { valorAbertura: 0 }, t);
const cli = (await req("POST", P + "/clientes", { nome: "Rita Alves" }, t)).j;
const prod = (await req("POST", P + "/produtos", { nome: "Brinco", preco: 40, custo: 10, estoque: 10, estoqueMinimo: 0 }, t)).j;
const dv = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
const v = await req("POST", P + "/vendas", { clienteId: cli.id, formaPagamento: "Fiado", itens: [{ produtoId: prod.id, quantidade: 1 }], dataVencimento: dv, formaPagamentoRecebimento: 0 }, t);
check("venda fiado", v.s === 200, v);
const [a, b] = await Promise.all([1, 2].map(() => req("POST", P + `/vendas/${v.j.id}/pagamentos`, { valor: 40, formaPagamento: 0 }, t)));
check("receber o fiado duas vezes ao mesmo tempo: só uma vale", [a.s, b.s].filter(s => s === 200).length === 1, [a.s, b.s, a.j, b.j]);
const rel = (await req("GET", P + "/relatorios/resumo", undefined, t)).j;
check("relatório recebeu 40, não 80", Number(rel.totalRecebido) === 40, rel);
console.log(achados.length ? `\n${achados.length} falha(s)` : "\nTudo certo");
