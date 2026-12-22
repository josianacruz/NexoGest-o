export const API = "http://127.0.0.1:5104";
let ipN = Math.floor(Math.random() * 60000);
export function novoIp() { return `10.9.${Math.floor(ipN/250)}.${(ipN++%250)+1}`; }
export async function req(method, path, body, token, ip) {
  const h = { "Content-Type": "application/json", "X-Forwarded-For": ip ?? novoIp() };
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(API + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { s: r.status, j };
}
export const achados = [];
export function check(nome, ok, info) {
  console.log(`${ok ? "OK  " : "FALHA"} ${nome}${ok ? "" : "  -> " + JSON.stringify(info).slice(0, 300)}`);
  if (!ok) achados.push(nome);
}
let n = 0;
export async function contaComEmpresa(tipoNegocio, nome = "Loja QA") {
  const email = `qa${Date.now()}${n++}@teste.dev`, senha = "Teste@12345";
  const ip = novoIp();
  let r = await req("POST", "/api/auth/registrar", { email, senha, telefone: "16 99999-1234" }, null, ip);
  if (r.s !== 200) throw new Error("registrar " + JSON.stringify(r));
  r = await req("POST", "/api/auth/login", { email, senha }, null, ip);
  const token = r.j.token;
  r = await req("POST", "/api/empresas", { nome, tipoNegocio }, token);
  return { email, senha, token, empresaId: r.j.id };
}
// Administradora do teste local (Admin__Emails=admin@qa.dev). Cria na primeira vez e entra.
export async function tokenDaAdmin() {
  const ip = novoIp();
  await req("POST", "/api/auth/registrar", { email: "admin@qa.dev", senha: "Teste@12345", telefone: "16 99999-0000" }, null, ip);
  const r = await req("POST", "/api/auth/login", { email: "admin@qa.dev", senha: "Teste@12345" }, null, ip);
  if (r.s !== 200) throw new Error("login da administradora " + JSON.stringify(r));
  return r.j.token;
}
