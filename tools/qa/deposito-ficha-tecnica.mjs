// Ficha técnica do depósito no banco de verdade: 1 copão de whisky baixa copo, whisky (ml), energético e gelo (g),
// grava o kardex, avisa estoque baixo, o cancelamento devolve tudo e outra loja não vê o histórico.
import { req, check, contaComEmpresa, achados } from "./lib.mjs";
const a = await contaComEmpresa(1, "Depósito QA");
const b = await contaComEmpresa(1, "Outra QA");
const P = `/api/empresas/${a.empresaId}`;
const lista = async () => (await req("GET", P + "/produtos", undefined, a.token)).j;
const prod = async (id) => (await lista()).find((p) => p.id === id);
const ml = (p) => p.estoque * p.conteudoMl + p.estoqueMl;

const criar = async (corpo) => (await req("POST", P + "/produtos", { categoria: "Teste", custo: 1, estoqueMinimo: 0, ...corpo }, a.token)).j;
const copo = await criar({ nome: "Copo 700 ml", preco: 1, estoque: 10 });
const energetico = await criar({ nome: "Energético", preco: 10, estoque: 10 });
const whisky = await criar({ nome: "Whisky 1 L", preco: 120, estoque: 1, estoqueMinimo: 1, conteudoMl: 1000, unidadeMedida: "ml" });
const gelo = await criar({ nome: "Gelo a granel 5 kg", preco: 15, estoque: 1, conteudoMl: 5000, unidadeMedida: "g" });
check("insumos criados", [copo, energetico, whisky, gelo].every((x) => x?.id > 0), [copo, energetico, whisky, gelo]);
check("gelo em gramas na lista", (await prod(gelo.id))?.unidadeMedida === "g", await prod(gelo.id));
let r = await req("POST", P + "/produtos", { nome: "Gelo sem conteúdo", preco: 1, custo: 0, estoque: 1, estoqueMinimo: 0, unidadeMedida: "g" }, a.token);
check("gramas sem conteúdo do saco recusado", r.s === 400, r);

const copao = await criar({
  nome: "Copão de whisky", preco: 35, estoque: 0,
  itensCombo: [
    { produtoId: copo.id, quantidade: 1 },
    { produtoId: whisky.id, quantidade: 1, ml: 100 },
    { produtoId: energetico.id, quantidade: 1 },
    { produtoId: gelo.id, quantidade: 1, ml: 300 },
  ],
});
check("copão criado com a ficha", copao?.id > 0, copao);
const naLista = await prod(copao.id);
check("ficha mostra 300 g de gelo", naLista?.itensCombo?.some((i) => i.produtoId === gelo.id && i.ml === 300 && i.unidade === "g"), naLista?.itensCombo);

await req("POST", P + "/caixa/abrir", { valorAbertura: 0 }, a.token);
// Venda no PDV: 2 copões
r = await req("POST", P + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: copao.id, quantidade: 2 }] }, a.token);
check("venda de 2 copões", r.s === 200, r);
const venda = r.j;
check("aviso de estoque baixo do whisky", Array.isArray(venda.estoqueBaixo) && venda.estoqueBaixo.some((t) => t.startsWith("Whisky 1 L")), venda.estoqueBaixo);
check("copo baixou 2", (await prod(copo.id)).estoque === 8, await prod(copo.id));
check("energético baixou 2", (await prod(energetico.id)).estoque === 8, await prod(energetico.id));
check("whisky baixou 200 ml", ml(await prod(whisky.id)) === 800, await prod(whisky.id));
check("gelo baixou 600 g", ml(await prod(gelo.id)) === 4400, await prod(gelo.id));

let k = await req("GET", P + `/produtos/${whisky.id}/kardex`, undefined, a.token);
check("kardex do whisky tem a venda em ml", k.s === 200 && k.j.linhas.some((l) => l.tipo === "venda" && Number(l.quantidade) === -200 && l.unidade === "ml" && Number(l.saldoDepois) === 800 && l.produtoVendido === "Copão de whisky"), k.j);

// Comanda: 1 copão
const cmd = (await req("POST", P + "/comandas", { nomeCliente: "Mesa 1" }, a.token)).j;
await req("POST", P + `/comandas/${cmd.id}/itens`, { produtoId: copao.id, quantidade: 1 }, a.token);
r = await req("POST", P + `/comandas/${cmd.id}/fechar`, { formaPagamento: "PIX" }, a.token);
check("fechar comanda com copão", r.s === 200, r);
check("comanda baixou o whisky (700 ml)", ml(await prod(whisky.id)) === 700, await prod(whisky.id));
check("comanda baixou o gelo (4100 g)", ml(await prod(gelo.id)) === 4100, await prod(gelo.id));

// Comanda sem whisky suficiente: 8 copões pedem 800 ml e só tem 700
const cmd2 = (await req("POST", P + "/comandas", { nomeCliente: "Mesa 2" }, a.token)).j;
await req("POST", P + `/comandas/${cmd2.id}/itens`, { produtoId: copao.id, quantidade: 8 }, a.token);
r = await req("POST", P + `/comandas/${cmd2.id}/fechar`, { formaPagamento: "PIX" }, a.token);
check("comanda sem whisky suficiente recusada", r.s === 400, r);
check("recusa não baixou nada", ml(await prod(whisky.id)) === 700 && (await prod(copo.id)).estoque === 7, { w: await prod(whisky.id), c: await prod(copo.id) });

// Cancelar a venda do PDV devolve os insumos (pelo kardex)
r = await req("POST", P + `/vendas/${venda.id}/cancelar`, undefined, a.token);
check("cancelar venda", r.s === 200, r);
check("cancelar devolveu 2 copos", (await prod(copo.id)).estoque === 9, await prod(copo.id));
check("cancelar devolveu 200 ml", ml(await prod(whisky.id)) === 900, await prod(whisky.id));
check("cancelar devolveu 600 g", ml(await prod(gelo.id)) === 4700, await prod(gelo.id));
k = await req("GET", P + `/produtos/${gelo.id}/kardex`, undefined, a.token);
check("kardex do gelo tem o estorno", k.j.linhas.some((l) => l.tipo === "estorno" && Number(l.quantidade) === 600 && l.unidade === "g"), k.j.linhas);

// Duas vendas juntas da última dose: o saldo fica certo (trava da linha)
await Promise.all([1, 2, 3].map(() => req("POST", P + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: copao.id, quantidade: 1 }] }, a.token)));
check("3 vendas juntas baixaram 300 ml certinho", ml(await prod(whisky.id)) === 600, await prod(whisky.id));

// Outra loja não vê o kardex nem com o id certo
r = await req("GET", `/api/empresas/${b.empresaId}/produtos/${whisky.id}/kardex`, undefined, b.token);
check("outra loja não vê o kardex", r.s === 404, r);
r = await req("GET", P + `/produtos/${whisky.id}/kardex`, undefined, b.token);
check("outra dona não abre o kardex desta loja", r.s === 403 || r.s === 404, r);

console.log("\nACHADOS:", achados);
