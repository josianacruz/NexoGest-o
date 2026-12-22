import { req, check, contaComEmpresa, achados, novoIp } from "./lib.mjs";
const a = await contaComEmpresa(0, "Loja Campos");
const P = `/api/empresas/${a.empresaId}`;
const casos = [
  ["cliente nome com número", "POST", "/clientes", { nome: "Maria 2" }, 400],
  ["cliente nome com <script>", "POST", "/clientes", { nome: "<script>alert(1)</script>" }, 400],
  ["cliente telefone com letra", "POST", "/clientes", { nome: "Maria", telefone: "16 9999a-1111" }, 400],
  ["cliente telefone sem DDD", "POST", "/clientes", { nome: "Maria", telefone: "99999-1111" }, 400],
  ["cliente e-mail errado", "POST", "/clientes", { nome: "Maria", email: "maria@" }, 400],
  ["cliente certo", "POST", "/clientes", { nome: "Maria D'Ávila", telefone: "(16) 99999-1111", email: "maria@gmail.com" }, 200],
  ["produto nome com {", "POST", "/produtos", { nome: "Brinco {x}", preco: 1, custo: 0, estoque: 1, estoqueMinimo: 0 }, 400],
  ["produto preço 9 milhões", "POST", "/produtos", { nome: "Brinco", preco: 9000000, custo: 0, estoque: 1, estoqueMinimo: 0 }, 400],
  ["produto estoque 5 milhões", "POST", "/produtos", { nome: "Brinco", preco: 1, custo: 0, estoque: 5000000, estoqueMinimo: 0 }, 400],
  ["produto preço como texto", "POST", "/produtos", '{"nome":"Brinco","preco":"abc","custo":0,"estoque":1,"estoqueMinimo":0}', 400],
  ["produto certo com emoji", "POST", "/produtos", { nome: "Café ☕ 250 g", preco: 12.5, custo: 5, estoque: 10, estoqueMinimo: 1 }, 200],
  ["comanda nome com <", "POST", "/comandas", { nomeCliente: "<Mesa>" }, 403],
];
for (const [nome, m, rota, corpo, esperado] of casos) {
  const r = await req(m, P + rota, corpo, a.token);
  check(`${nome} -> ${esperado}`, r.s === esperado, r);
  if (r.s === 400) console.log("     mensagem:", r.j?.mensagem ?? JSON.stringify(r.j).slice(0, 120));
}
const ip = novoIp();
let r = await req("POST", "/api/auth/registrar", { email: `n${Date.now()}@lojateste.com.br`, senha: "Teste@12345", telefone: "16 99999-1234", nome: "Ana123" }, null, ip);
check("cadastro nome da pessoa com número recusado", r.s === 400, r); console.log("     mensagem:", r.j?.mensagem);
const s = await contaComEmpresa(2, "Salão Campos");
const serv = (await req("POST", `/api/empresas/${s.empresaId}/servicos`, { nome: "Corte", duracaoMinutos: 30, preco: 40, permiteAutoagendamento: true }, s.token)).j;
const dia = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
r = await req("POST", `/api/publico/empresas/${s.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: dia, hora: "11:00", nomeCliente: "Carla 99", celular: "16 97777-2222" });
check("link do salão: nome com número recusado", r.s === 400, r); console.log("     mensagem:", r.j?.mensagem);
r = await req("POST", `/api/publico/empresas/${s.empresaId}/agenda/agendamento`, { servicoId: serv.id, data: dia, hora: "11:00", nomeCliente: "Carla Souza", celular: "16 97777-2222" });
check("link do salão: nome certo", r.s === 200, r);
r = await req("POST", `/api/empresas/${s.empresaId}/servicos`, { nome: "Corte <b>", duracaoMinutos: 30, preco: 40 }, s.token);
check("serviço nome com < recusado", r.s === 400, r);
console.log("\nACHADOS:", achados);
