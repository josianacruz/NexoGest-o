// Depósito (etapa 4): inventário mensal. Abre, a atendente conta sem ver o saldo, a dona confere as diferenças,
// justifica, envia para aprovação e aprova: só então o estoque muda (só a diferença, no kardex).
// A atendente entra na loja mexendo direto no banco LOCAL (nunca na produção), como no teste grátis.
import { execFileSync } from "node:child_process";
import { req, check, contaComEmpresa, achados, novoIp } from "./lib.mjs";
const banco = process.env.QA_DB ?? "nexo_diario";
const sql = (q) => execFileSync("psql", ["-h", "127.0.0.1", "-U", "nexo", "-d", banco, "-qtAc", q], { env: { ...process.env, PGPASSWORD: "nexo" } }).toString().trim();

const a = await contaComEmpresa(0, "Depósito inventário");
const b = await contaComEmpresa(0, "Outra loja inventário");
const P = `/api/empresas/${a.empresaId}`, PB = `/api/empresas/${b.empresaId}`;
await req("PUT", P + "/modulos", { modulos: [{ modulo: "Deposito", habilitado: true }] }, a.token);
await req("PUT", PB + "/modulos", { modulos: [{ modulo: "Deposito", habilitado: true }] }, b.token);

// Atendente da loja: conta nova, colocada na loja pelo banco local.
const email = `qa-atendente${Date.now()}@teste.dev`, senha = "Teste@12345", ip = novoIp();
await req("POST", "/api/auth/registrar", { email, senha, telefone: "16 99999-4321" }, null, ip);
const idAtendente = sql(`SELECT "Id" FROM "AspNetUsers" WHERE "Email" = '${email}'`);
sql(`INSERT INTO "MembrosEmpresa" ("UsuarioId","EmpresaId","Papel") VALUES ('${idAtendente}', ${a.empresaId}, 2)`);
const at = (await req("POST", "/api/auth/login", { email, senha }, null, ip)).j.token;

const criar = async (c) => (await req("POST", P + "/produtos", { categoria: "T", custo: 2, estoqueMinimo: 0, ...c }, a.token)).j;
const lata = await criar({ nome: "Cerveja lata", preco: 5, estoque: 10 });
const whisky = await criar({ nome: "Whisky", preco: 100, custo: 80, estoque: 2, conteudoMl: 1000, unidadeMedida: "ml" });
const copo = await criar({ nome: "Copo 700", preco: 1, custo: 0.5, estoque: 50 });
await criar({ nome: "Copão", preco: 30, estoque: 0, itensCombo: [{ produtoId: copo.id, quantidade: 1 }] });

let r = await req("POST", P + "/deposito/inventarios", {}, at);
check("atendente não abre inventário", r.s === 403, r);
r = await req("POST", P + "/deposito/inventarios", {}, a.token);
check("dona abre o inventário do mês", r.s === 200 && r.j.itens === 3, r);
const inv = r.j.id;
r = await req("POST", P + "/deposito/inventarios", {}, a.token);
check("não abre dois inventários ao mesmo tempo", r.s === 409, r);

// Folha de contagem: só produto e unidade, sem saldo nem valores.
r = await req("GET", P + `/deposito/inventarios/${inv}/folha`, undefined, at);
check("atendente vê a folha de contagem", r.s === 200 && r.j.itens.length === 3, r);
const texto = JSON.stringify(r.j);
check("folha não mostra saldo nem custo", !/saldo|custo|valor/i.test(texto), texto);
r = await req("GET", P + "/deposito/estoque", undefined, at);
check("na contagem, o estoque do Depósito esconde o saldo da atendente", r.s === 200 && r.j.every((i) => i.saldo === undefined && i.saldoEscondido), r.j);
r = await req("GET", P + `/produtos/${lata.id}/kardex`, undefined, at);
check("na contagem, a atendente não vê o histórico do produto", r.s === 403, r.s);
r = await req("GET", P + `/deposito/inventarios/${inv}/relatorio`, undefined, at);
check("atendente não vê o relatório gerencial", r.s === 403, r.s);
r = await req("GET", P + "/deposito/estoque", undefined, a.token);
check("a dona continua vendo o saldo", r.s === 200 && r.j.some((i) => i.id === lata.id && Number(i.saldo) === 10), r.j);

// Conta: lata 8 (faltou 2), whisky 1 garrafa + 500 ml (faltou 500 ml), copo 50 (certo).
const folha = (await req("GET", P + `/deposito/inventarios/${inv}/folha`, undefined, at)).j;
const id = (nome) => folha.itens.find((i) => i.produto === nome).id;
r = await req("PUT", P + `/deposito/inventarios/${inv}/contagem`, { itens: [{ itemId: id("Cerveja lata"), contagem: 8 }] }, at);
check("salva a contagem pela metade", r.s === 200 && r.j.contados === 1, r);
r = await req("POST", P + `/deposito/inventarios/${inv}/enviar-contagem`, undefined, at);
check("não envia com produto sem contar", r.s === 400 || r.s === 409, r);
r = await req("PUT", P + `/deposito/inventarios/${inv}/contagem`, { itens: [{ itemId: id("Whisky"), contagem: 1500 }, { itemId: id("Copo 700"), contagem: 50 }] }, at);
r = await req("POST", P + `/deposito/inventarios/${inv}/enviar-contagem`, undefined, at);
check("atendente envia a contagem completa", r.s === 200 && r.j.divergencias === 2, r);
r = await req("PUT", P + `/deposito/inventarios/${inv}/contagem`, { itens: [{ itemId: id("Copo 700"), contagem: 1 }] }, at);
check("depois de enviada, a contagem não muda", r.s === 409, r);

// Venda durante o inventário: o ajuste aplica só a diferença em cima do saldo de agora.
await req("POST", P + "/caixa/abrir", { valorAbertura: 0 }, a.token);
r = await req("POST", P + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: lata.id, quantidade: 1 }] }, a.token);
check("venda no meio do inventário segue normal", r.s === 200, r);

r = await req("GET", P + `/deposito/inventarios/${inv}/relatorio`, undefined, a.token);
const linha = (nome) => r.j.itens.find((i) => i.produto === nome);
check("relatório mostra sistema, contagem e diferença", r.s === 200 && Number(linha("Cerveja lata").saldoSistema) === 10 && Number(linha("Cerveja lata").diferenca) === -2 && Number(linha("Whisky").diferenca) === -500, r.j);
check("relatório dá o valor das faltas", Number(linha("Cerveja lata").valor) === -4 && Number(linha("Whisky").valor) === -40 && Number(r.j.faltas) === -44, r.j);
r = await req("POST", P + `/deposito/inventarios/${inv}/enviar-aprovacao`, undefined, a.token);
check("não vai para aprovação sem justificar as diferenças", r.s === 400 || r.s === 409, r);
r = await req("PUT", P + `/deposito/inventarios/${inv}/justificativas`, { itens: [{ itemId: id("Cerveja lata"), justificativa: "quebrou no freezer" }, { itemId: id("Whisky"), justificativa: "dose sem lançar" }] }, a.token);
check("dona justifica as diferenças", r.s === 200 && r.j.semJustificativa === 0, r);
r = await req("POST", P + `/deposito/inventarios/${inv}/enviar-aprovacao`, undefined, a.token);
check("envia para aprovação", r.s === 200 && r.j.status === "AguardandoAprovacao", r);
r = await req("GET", P + "/deposito/estoque", undefined, a.token);
check("antes de aprovar, o estoque não muda", Number(r.j.find((i) => i.id === lata.id).saldo) === 9 && Number(r.j.find((i) => i.id === whisky.id).saldo) === 2000, r.j);
r = await req("POST", P + `/deposito/inventarios/${inv}/aprovar`, undefined, at);
check("atendente não aprova", r.s === 403, r.s);
r = await req("POST", PB + `/deposito/inventarios/${inv}/aprovar`, undefined, b.token);
check("outra loja não aprova o inventário daqui", r.s === 403 || r.s === 404, r.s);
r = await req("POST", P + `/deposito/inventarios/${inv}/aprovar`, undefined, a.token);
check("dona aprova", r.s === 200 && r.j.status === "Fechado" && r.j.ajustes === 2, r);
r = await req("POST", P + `/deposito/inventarios/${inv}/aprovar`, undefined, a.token);
check("aprovar duas vezes não ajusta de novo", r.s === 409, r);
r = await req("GET", P + "/deposito/estoque", undefined, a.token);
check("aprovado: lata 9 - 2 = 7, whisky 1500 ml", Number(r.j.find((i) => i.id === lata.id).saldo) === 7 && Number(r.j.find((i) => i.id === whisky.id).saldo) === 1500, r.j);
r = await req("GET", P + `/produtos/${lata.id}/kardex`, undefined, a.token);
check("ajuste fica no histórico com a justificativa", r.s === 200 && JSON.stringify(r.j).includes("quebrou no freezer"), r.j);
r = await req("GET", P + "/deposito/estoque", undefined, at);
check("fechado o inventário, a atendente volta a ver o saldo", r.s === 200 && r.j.some((i) => i.id === lata.id && Number(i.saldo) === 7), r.j);
r = await req("GET", PB + "/deposito/inventarios", undefined, b.token);
check("outra loja não vê o inventário daqui", r.s === 200 && !r.j.inventarios.some((i) => i.id === inv), r.j);
r = await req("GET", PB + `/deposito/inventarios/${inv}/folha`, undefined, b.token);
check("outra loja não abre a folha daqui", r.s === 403 || r.s === 404, r.s);

// Relatórios (etapa 5) e conferência do saldo com o histórico (etapa 6).
r = await req("GET", P + "/deposito/relatorios/estoque", undefined, at);
check("atendente não vê os relatórios", r.s === 403, r.s);
for (const tipo of ["estoque", "estoque-baixo", "entradas", "saidas", "perdas", "historico", "balanco", "divergencias", "conferencia"]) {
  r = await req("GET", P + `/deposito/relatorios/${tipo}`, undefined, a.token);
  check(`relatório ${tipo} abre`, r.s === 200 && Array.isArray(r.j.colunas) && Array.isArray(r.j.linhas) && r.j.linhas.every((l) => l.length === r.j.colunas.length), r);
}
r = await req("GET", P + "/deposito/relatorios/divergencias", undefined, a.token);
check("divergências trazem a justificativa", r.j.linhas.some((l) => l.includes("quebrou no freezer")), r.j);
r = await req("GET", P + "/deposito/relatorios/balanco", undefined, a.token);
check("balanço mensal mostra o inventário aprovado", r.j.linhas.length === 1 && Number(r.j.linhas[0][6]) === -44, r.j);
r = await req("GET", P + "/deposito/relatorios/conferencia", undefined, a.token);
check("conferência: lata e whisky batem com o histórico", ["Cerveja lata", "Whisky"].every((n) => r.j.linhas.find((l) => l[0] === n)?.[6] === "ok"), r.j);
r = await req("GET", P + "/deposito/relatorios/historico", undefined, a.token);
check("histórico tem venda, inventário e cadastro", ["Venda", "Inventário"].every((t) => r.j.linhas.some((l) => l[2] === t)), r.j);
r = await req("GET", PB + "/deposito/relatorios/historico", undefined, b.token);
check("relatório da outra loja não traz nada daqui", r.s === 200 && r.j.linhas.length === 0, r.j);
r = await req("GET", P + "/deposito/relatorios/estoque", undefined, b.token);
check("outra loja não abre relatório daqui", r.s === 403 || r.s === 404, r.s);

// Cancelar não mexe em nada.
r = await req("POST", P + "/deposito/inventarios", {}, a.token);
const inv2 = r.j.id;
r = await req("POST", P + `/deposito/inventarios/${inv2}/cancelar`, undefined, a.token);
check("cancelar o inventário", r.s === 200, r);
r = await req("GET", P + "/deposito/estoque", undefined, a.token);
check("cancelado: estoque igual", Number(r.j.find((i) => i.id === lata.id).saldo) === 7, r.j);
// Ficha Kardex: digita o código ou o nome e vê tudo que entrou e saiu, inclusive venda cancelada (devolução).
const gelo = await criar({ nome: "Gelo de coco", preco: 4, estoque: 0, codigoBarras: "7891234567895" });
await req("POST", P + "/deposito/entradas", { produtoId: gelo.id, quantidade: 5, fornecedor: "Fábrica de gelo" }, a.token);
const vendaGelo = (await req("POST", P + "/vendas", { formaPagamento: "PIX", itens: [{ produtoId: gelo.id, quantidade: 2 }] }, a.token)).j;
r = await req("POST", P + `/vendas/${vendaGelo.id}/cancelar`, undefined, a.token);
check("venda do gelo cancelada", r.s === 200, r);
r = await req("GET", P + "/deposito/relatorios/kardex?produto=7891234567895", undefined, a.token);
const tipos = (r.j.linhas ?? []).map((l) => l[1]);
check("ficha kardex pelo código mostra cadastro, entrada, venda e devolução", r.s === 200 && r.j.titulo.includes("Gelo de coco") && tipos.includes("Entrada") && tipos.includes("Venda") && tipos.some((t) => t.startsWith("Devolução")), r.j);
check("ficha kardex: saldo depois de cada movimento termina em 5", Number(r.j.linhas.at(-1)[5]) === 5 && r.j.resumo.includes("saldo agora 5 un"), r.j);
r = await req("GET", P + "/deposito/relatorios/kardex?produto=cerveja", undefined, a.token);
check("ficha kardex pelo nome acha a lata", r.s === 200 && r.j.titulo.includes("Cerveja lata") && r.j.linhas.some((l) => l[1] === "Inventário"), r.j);
r = await req("GET", P + "/deposito/relatorios/kardex?produto=co", undefined, a.token);
check("busca com mais de um produto devolve as opções", r.s === 200 && r.j.opcoes?.length >= 2 && r.j.linhas.length === 0, r.j);
const semMov = await criar({ nome: "Canudo", preco: 1, estoque: 0 });
r = await req("GET", P + `/deposito/relatorios/kardex?produtoId=${semMov.id}`, undefined, a.token);
check("produto sem movimento diz isso", r.s === 200 && r.j.linhas.length === 0 && r.j.resumo.includes("Sem movimentação"), r.j);
r = await req("GET", P + "/deposito/relatorios/kardex?produto=7891234567895", undefined, at);
check("atendente não vê a ficha kardex", r.s === 403, r.s);
r = await req("GET", PB + `/deposito/relatorios/kardex?produtoId=${gelo.id}`, undefined, b.token);
check("outra loja não vê a ficha do produto daqui", r.s === 200 && r.j.linhas.length === 0 && !JSON.stringify(r.j).includes("Gelo"), r.j);
console.log("\nACHADOS:", achados);
