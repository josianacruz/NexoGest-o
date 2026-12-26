import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
export const API = "http://127.0.0.1:5104";
let ipN = Math.floor(Math.random() * 60000);
// Endereços da faixa 198.18.0.0/15 (reservada para testes, mas o servidor os trata como de fora): os internos (10.x)
// são pulados pelo servidor, que procura o IP de verdade de quem está usando (IpDoVisitante).
export function novoIp() { return `198.${18 + (Math.floor(ipN/250/250) % 2)}.${Math.floor(ipN/250) % 250}.${(ipN++%250)+1}`; }
export async function req(method, path, body, token, ip) {
  const h = { "Content-Type": "application/json", "X-Forwarded-For": ip ?? novoIp() };
  if (token) h.Authorization = `Bearer ${token}`;
  const r = await fetch(API + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === "string" ? body : JSON.stringify(body)) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { s: r.status, j };
}
export const achados = [];
export function check(nome, ok, info) {
  console.log(`${ok ? "OK  " : "FALHA"} ${nome}${ok ? "" : "  -> " + String(JSON.stringify(info ?? null)).slice(0, 300)}`);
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
// Desde a etapa 2 da segurança, a administradora só tem os poderes com o app autenticador ligado.
// Na primeira vez o teste liga o app (como ela faz em /seguranca) e guarda a chave num arquivo
// temporário (QA_ADMIN_CHAVE) para os outros roteiros entrarem com o código de 6 dígitos.
const ARQ_ADMIN = process.env.QA_ADMIN_CHAVE || `${tmpdir()}/nexo-qa-admin-chave.json`;
function base32(txt) {
  const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = "";
  for (const c of txt.replace(/[^A-Z2-7]/gi, "").toUpperCase()) bits += a.indexOf(c).toString(2).padStart(5, "0");
  const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
export function codigoDoApp(chave, passo) {
  const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(passo));
  const h = createHmac("sha1", base32(chave)).update(b).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
const lerAdmin = () => { try { return JSON.parse(readFileSync(ARQ_ADMIN, "utf8")); } catch { return null; } };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// Um código só vale uma vez: usa o próximo passo de 30 s ainda não usado (o servidor aceita até 1 passo à frente).
async function proximoCodigo(dados) {
  for (;;) {
    const agora = Math.floor(Date.now() / 30000);
    const passo = Math.max(agora - 1, (dados.ultimo ?? 0) + 1);
    if (passo <= agora + 1) { dados.ultimo = passo; writeFileSync(ARQ_ADMIN, JSON.stringify(dados)); return codigoDoApp(dados.chave, passo); }
    await espera(31000 - (Date.now() % 30000));
  }
}
export async function tokenDaAdmin() {
  const ip = novoIp();
  await req("POST", "/api/auth/registrar", { email: "admin@qa.dev", senha: "Teste@12345", telefone: "16 99999-0000" }, null, ip);
  let r = await req("POST", "/api/auth/login", { email: "admin@qa.dev", senha: "Teste@12345" }, null, ip);
  if (r.s !== 200) throw new Error("login da administradora " + JSON.stringify(r));
  if (r.j.etapa === "app") {
    const dados = lerAdmin();
    if (!dados) throw new Error("a administradora já tem app autenticador, mas a chave do teste sumiu: " + ARQ_ADMIN);
    for (let tentativa = 0; tentativa < 3; tentativa++) {
      const v = await req("POST", "/api/auth/login/verificar", { desafio: r.j.desafio, codigo: await proximoCodigo(dados) }, null, ip);
      if (v.s === 200 && v.j.token) return v.j.token;
    }
    throw new Error("código do app da administradora recusado");
  }
  if (!r.j.token) throw new Error("login da administradora pediu outra etapa " + JSON.stringify(r.j));
  if (!r.j.precisaLigarAutenticador) return r.j.token;
  const ini = await req("POST", "/api/conta/seguranca/autenticador/iniciar", {}, r.j.token);
  if (ini.s !== 200) throw new Error("iniciar app autenticador " + JSON.stringify(ini));
  const dados = { chave: ini.j.chave };
  const at = await req("POST", "/api/conta/seguranca/autenticador/ativar", { codigo: await proximoCodigo(dados) }, r.j.token);
  if (at.s !== 200 || !at.j.token) throw new Error("ligar app autenticador " + JSON.stringify(at));
  return at.j.token;
}
