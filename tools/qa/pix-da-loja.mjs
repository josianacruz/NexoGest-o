import { req, check, contaComEmpresa } from "./lib.mjs";
// Pix da loja: uma chave só, que vale em todas as telas de pagamento e no pedido pelo site.
const L = await contaComEmpresa(1, "Lanchonete Pix QA");
const S = await contaComEmpresa(2, "Salao Pix QA");
const P = `/api/empresas/${L.empresaId}`;
const g = (p, t = L.token) => req("GET", P + p, undefined, t), pu = (p, b, t = L.token) => req("PUT", P + p, b, t), po = (p, b) => req("POST", P + p, b, L.token);

let r = await g("/pix");
check("loja nova começa sem Pix", r.s === 200 && r.j.temPix === false, r);
r = await pu("/pix", { tipoChavePix: "Cpf", chavePix: "(16) 99123-4567", nomeRecebedor: "Ana", cidadeRecebedor: "Ribeirão Preto" });
check("celular digitado como CPF é recusado", r.s === 400, r);
r = await pu("/pix", { tipoChavePix: "Celular", chavePix: "(16) 99123-4567", nomeRecebedor: "", cidadeRecebedor: "Ribeirão Preto" });
check("sem nome de quem recebe é recusado", r.s === 400, r);
r = await pu("/pix", { tipoChavePix: "Celular", chavePix: "(16) 99123-4567", nomeRecebedor: "Ana Lanches", cidadeRecebedor: "Ribeirão Preto" });
check("dona salva a chave", r.s === 200 && r.j.temPix && r.j.chavePix === "+5516991234567" && r.j.nomeRecebedor === "ANA LANCHES", r);
r = await g("/pix");
check("chave lida de volta", r.s === 200 && r.j.chavePix === "+5516991234567" && r.j.cidadeRecebedor === "RIBEIRAO PRETO", r);

// Outra loja não lê nem muda.
r = await g("/pix", S.token);
check("outra loja não lê o Pix", r.s === 403, r);
r = await pu("/pix", { tipoChavePix: "Email", chavePix: "golpe@x.com", nomeRecebedor: "Golpe", cidadeRecebedor: "SP" }, S.token);
check("outra loja não muda o Pix", r.s === 403, r);
r = await g("/pix");
check("chave continua a da dona", r.j.chavePix === "+5516991234567", r);
r = await req("GET", P + "/pix");
check("sem login não lê", r.s === 401, r);

// Salão também tem Pix (não só lanchonete).
r = await req("PUT", `/api/empresas/${S.empresaId}/pix`, { tipoChavePix: "Email", chavePix: "Bia@Salao.com", nomeRecebedor: "Bia", cidadeRecebedor: "Franca" }, S.token);
check("salão cadastra Pix", r.s === 200 && r.j.chavePix === "bia@salao.com", r);

// O pedido pelo site usa a mesma chave.
await po("/produtos", { nome: "X-Burguer", categoria: "Lanches", preco: 20, custo: 8, estoque: 5, estoqueMinimo: 1 });
r = await pu("/pedido-online", { ativo: true, aceitaNoLocal: true, aceitaRetirar: true, aceitaEntrega: false, aviso: null });
check("liga o pedido pelo site", r.s === 200 && r.j.temPix === true, r);
r = await req("GET", `/api/publico/pedido-online/${L.empresaId}`);
check("cardápio público oferece Pix", r.s === 200 && r.j.temPix === true, r);

// Apagar a chave tira o Pix de tudo.
r = await pu("/pix", { tipoChavePix: "Celular", chavePix: "", nomeRecebedor: "", cidadeRecebedor: "" });
check("apagar a chave", r.s === 200 && r.j.temPix === false, r);
r = await req("GET", `/api/publico/pedido-online/${L.empresaId}`);
check("cardápio público sem Pix depois", r.s === 200 && r.j.temPix === false, r);
