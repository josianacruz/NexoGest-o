// Lê os controllers da API e devolve [método, rota] de cada ação, para o teste de isolamento passar por todas.
import fs from "node:fs";
import path from "node:path";
export function rotasDaApi(pastaApi) {
  const arquivos = [];
  const andar = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory() && !["bin", "obj"].includes(f.name)) andar(p); else if (f.name.endsWith("Controller.cs")) arquivos.push(p); } };
  andar(pastaApi);
  const rotas = new Set();
  for (const a of arquivos) {
    const txt = fs.readFileSync(a, "utf8");
    const base = (txt.match(/^\[Route\("([^"]+)"\)\]/m) ?? [])[1];
    if (!base) continue;
    for (const m of txt.matchAll(/\[Http(Get|Post|Put|Delete|Patch)(?:\("([^"]*)"\))?\]/g)) rotas.add(`${m[1].toUpperCase()} /${base}${m[2] ? "/" + m[2] : ""}`);
  }
  return [...rotas].sort().map((l) => l.split(" "));
}
