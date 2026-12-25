// Módulo Depósito (etapa 1): a loja liga o módulo, vê o estoque atual e o PDV não vende sem estoque
// sem o ok da dona. Loja sem o Depósito continua vendendo e avisando, como sempre.
import { req, check, contaComEmpresa, achados } from "./lib.mjs";
const a = await contaComEmpresa(0, "Depósito com módulo");
const b = await contaComEmpresa(0, "Loja sem módulo");
const PA = `/api/empresas/${a.empresaId}`, PB = `/api/empresas/${b.empresaId}`;
const criar = async (P, tk, c) => (await req("POST", P + "/produtos", { categoria: "T", custo: 1, estoqueMinimo: 0, ...c }, tk)).j;

let r = await req("GET", PA + "/deposito/estoque", undefined, a.token);
check("sem ligar, o Depósito não abre", r.s === 403, r.s);
r = await req("PUT", PA + "/modulos", { modulos: [{ modulo: "Deposito", habilitado: true }] }, a.token);
check("dona liga o Depósito", r.s === 200, r);
const minhas = (await req("GET", "/api/empresas/minhas", undefined, a.token)).j;
const loja = (Array.isArray(minhas) ? minhas : minhas?.empresas ?? []).find((e) => e.id === a.empresaId);
check("ligar o Depósito não desliga Vendas nem Produtos", loja?.modulos?.includes("Vendas") && loja?.modulos?.includes("Produtos") && loja?.modulos?.includes("Deposito"), loja?.modulos);

const lata = await criar(PA, a.token, { nome: "Cerveja lata", preco: 5, estoque: 1, estoqueMinimo: 2 });
const whisky = await criar(PA, a.token, { nome: "Whisky", preco: 100, estoque: 1, conteudoMl: 1000, unidadeMedida: "ml" });
const copao = await criar(PA, a.token, { nome: "Copão", preco: 30, estoque: 0, itensCombo: [{ produtoId: whisky.id, quantidade: 1, ml: 600 }] });
r = await req("GET", PA + "/deposito/estoque", undefined, a.token);
check("estoque atual lista os produtos com unidade", r.s === 200 && r.j.some((i) => i.id === whisky.id && i.unidade === "ml" && Number(i.saldo) === 1000), r.j);
check("copão fica fora do depósito", r.s === 200 && !r.j.some((i) => i.id === copao.id), r.j);
check("lata no mínimo aparece como estoque baixo", r.j.find((i) => i.id === lata.id)?.estoqueBaixo === true, r.j);

await req("POST", PA + "/caixa/abrir", { valorAbertura: 0 }, a.token);
r = await req("POST", PA + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: lata.id, quantidade: 3 }] }, a.token);
check("PDV com Depósito: falta estoque pede o ok", r.s === 409 && r.j.faltaEstoque && r.j.podeAutorizar, r);
r = await req("POST", PA + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: copao.id, quantidade: 2 }] }, a.token);
check("PDV com Depósito: dose em ml sem whisky pede o ok", r.s === 409 && r.j.faltaEstoque, r);
const antes = (await req("GET", PA + "/deposito/estoque", undefined, a.token)).j.find((i) => i.id === whisky.id).saldo;
check("recusa não baixou o whisky", Number(antes) === 1000, antes);
r = await req("POST", PA + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: lata.id, quantidade: 3 }], autorizarSemEstoque: true }, a.token);
check("dona confirma e vende mesmo assim", r.s === 200, r);
r = await req("POST", PA + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: whisky.id, quantidade: 1 }] }, a.token);
check("venda com estoque segue normal (garrafa inteira)", r.s === 200, r);

// Loja sem Depósito: igual a antes
await req("POST", PB + "/caixa/abrir", { valorAbertura: 0 }, b.token);
const outra = await criar(PB, b.token, { nome: "Refri", preco: 6, estoque: 1 });
r = await req("POST", PB + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: outra.id, quantidade: 3 }] }, b.token);
check("loja sem Depósito vende sem estoque e avisa, como antes", r.s === 200 && r.j.estoqueNegativo?.length === 1, r);
r = await req("GET", PA + "/deposito/estoque", undefined, b.token);
check("outra loja não abre o Depósito desta", r.s === 403 || r.s === 404, r.s);

// Etapa 2: entrada e saída de mercadoria, com fornecedor/motivo, quem fez e sem lançar duas vezes
const chave = `qa-${Date.now()}`;
const duas = await Promise.all([1, 2, 3].map(() => req("POST", PA + "/deposito/entradas", { produtoId: whisky.id, quantidade: 2, fornecedor: "Distribuidora QA", notaFiscal: "123", chave }, a.token)));
check("3 toques na mesma entrada = 1 lançamento", duas.every((d) => d.s === 200), duas.map((d) => d.s));
let est = (await req("GET", PA + "/deposito/estoque", undefined, a.token)).j;
check("entrada somou 2 garrafas uma vez só", Number(est.find((i) => i.id === whisky.id).saldo) === 2000, est.find((i) => i.id === whisky.id));
r = await req("POST", PA + "/deposito/saidas", { produtoId: whisky.id, quantidade: 0, fracao: 250, motivoTipo: "avaria", destino: "lixo" }, a.token);
check("saída de 250 ml por avaria", r.s === 200 && Number(r.j.saldo) === 1750, r);
r = await req("POST", PA + "/deposito/saidas", { produtoId: whisky.id, quantidade: 5, motivoTipo: "perda" }, a.token);
check("saída maior que o estoque pede o ok", r.s === 409 && r.j.faltaEstoque, r);
r = await req("POST", PA + "/deposito/saidas", { produtoId: whisky.id, quantidade: 1, motivoTipo: "outro" }, a.token);
check("motivo outro sem texto recusado", r.s === 400, r);
r = await req("GET", PA + "/deposito/movimentos", undefined, a.token);
check("movimentos mostram a entrada com fornecedor e a saída com motivo", r.s === 200 && r.j.linhas.some((l) => l.tipo === "compra" && l.fornecedor === "Distribuidora QA" && l.responsavel) && r.j.linhas.some((l) => l.tipo === "saida" && l.motivoTipo === "avaria") && r.j.fornecedores.includes("Distribuidora QA"), r.j);
r = await req("POST", PA + "/deposito/entradas", { produtoId: whisky.id, quantidade: 1 }, b.token);
check("outra loja não lança entrada aqui", r.s === 403 || r.s === 404, r.s);
r = await req("POST", PB + "/deposito/entradas", { produtoId: whisky.id, quantidade: 1 }, b.token);
check("outra loja não lança no produto daqui pela loja dela", r.s === 403 || r.s === 404, r.s);
console.log("\nACHADOS:", achados);
