"use client";

import { SUAVE } from "../../_suave/tokens";
import type { Relatorio } from "../../../lib/relatorioDeposito";

const num = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR");
const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const diaHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(",", "");
// O e-mail de quem fez fica comprido no celular: mostra só a parte antes do @.
const curto = (quem: string) => quem.split("@")[0];

type Mov = { data: string; movimento: string; entrou: number; saiu: number; unidade: string; saldo: number; detalhe: string; quem: string };
type Grupo = { produto: string; movs: Mov[] };

// Ficha Kardex em lista: um produto por bloco, com o saldo do começo, uma linha por movimento (hora, o que foi,
// entrou ou saiu e o saldo depois) e no fim o total do que entrou, saiu e o saldo final, em verde ou vermelho.
// A data aparece uma vez no topo quando o período é um dia só.
export default function KardexLista({ relatorio, umDia }: { relatorio: Relatorio; umDia: boolean }) {
  const col = (nome: string) => relatorio.colunas.findIndex((c) => c.nome === nome);
  const iProduto = col("Produto"), iData = col("Data"), iMov = col("Movimento"), iEntrou = col("Entrou"), iSaiu = col("Saiu");
  const iUn = col("Unidade"), iSaldo = col("Saldo depois"), iDet = col("Detalhe"), iQuem = col("Responsável");
  const nomeUnico = relatorio.produto ? `${relatorio.produto.nome}${relatorio.produto.codigo ? ` (${relatorio.produto.codigo})` : ""}` : "";
  const grupos: Grupo[] = [];
  for (const l of relatorio.linhas.slice(0, 1000)) {
    const produto = iProduto >= 0 ? String(l[iProduto] ?? "") : nomeUnico;
    let g = grupos[grupos.length - 1];
    if (!g || g.produto !== produto) grupos.push((g = { produto, movs: [] }));
    g.movs.push({
      data: String(l[iData] ?? ""), movimento: String(l[iMov] ?? ""), entrou: Number(l[iEntrou] ?? 0), saiu: Number(l[iSaiu] ?? 0),
      unidade: String(l[iUn] ?? ""), saldo: Number(l[iSaldo] ?? 0), detalhe: String(l[iDet] ?? ""), quem: iQuem >= 0 ? curto(String(l[iQuem] ?? "")) : "",
    });
  }
  const cor = (v: number) => (v < 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300");

  return (
    <div className="space-y-3">
      {umDia && relatorio.linhas.length > 0 && (
        <p className="text-sm font-semibold">{new Date(String(relatorio.linhas[0][iData])).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}</p>
      )}
      {grupos.map((g, n) => {
        const primeiro = g.movs[0];
        const inicial = primeiro.saldo - primeiro.entrou + primeiro.saiu;
        const entrou = g.movs.reduce((s, m) => s + m.entrou, 0);
        const saiu = g.movs.reduce((s, m) => s + m.saiu, 0);
        const final = g.movs[g.movs.length - 1].saldo;
        const un = primeiro.unidade;
        return (
          <section key={n} className={`${SUAVE.cartao} min-w-0 overflow-hidden`}>
            <div className="flex items-baseline justify-between gap-2 border-b border-black/5 px-3 py-2 dark:border-white/5">
              <h3 className="min-w-0 font-semibold break-words">{g.produto}</h3>
              <span className={`shrink-0 text-xs ${SUAVE.textoSuave}`}>início {num(inicial)} {un}</span>
            </div>
            <ul className="text-sm">
              {g.movs.map((m, i) => (
                <li key={i} className="border-b border-black/5 px-3 py-1.5 last:border-0 dark:border-white/5">
                  <div className="flex items-center gap-2">
                    <span className={`${umDia ? "w-12" : "w-20"} shrink-0 tabular-nums text-xs ${SUAVE.textoSuave}`}>{umDia ? hora(m.data) : diaHora(m.data)}</span>
                    <span className="min-w-0 flex-1 truncate">{m.movimento}</span>
                    <span className={`w-14 shrink-0 text-right tabular-nums font-semibold ${m.entrou ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                      {m.entrou ? `+${num(m.entrou)}` : `−${num(m.saiu)}`}
                    </span>
                    <span className="w-14 shrink-0 text-right tabular-nums">{num(m.saldo)}</span>
                  </div>
                  {(m.detalhe || m.quem) && (
                    <p className={`truncate text-xs ${SUAVE.textoSuave} ${umDia ? "pl-14" : "pl-22"}`}>{[m.detalhe, m.quem].filter(Boolean).join(" · ")}</p>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 bg-slate-50 px-3 py-2 text-sm dark:bg-white/5">
              <span>Entrou <b className="text-emerald-700 dark:text-emerald-300">{num(entrou)}</b></span>
              <span>Saiu <b className="text-rose-700 dark:text-rose-300">{num(saiu)}</b></span>
              <span>
                Saldo final <b className={cor(final)}>{num(final)} {un}</b>
                <span className={`ml-1 text-xs ${cor(final)}`}>({final < 0 ? "negativo" : "positivo"})</span>
              </span>
            </div>
          </section>
        );
      })}
      {relatorio.linhas.length > 1000 && <p className={`text-xs ${SUAVE.textoSuave}`}>Na tela vão os primeiros 1000 movimentos. O PDF e a planilha levam todos.</p>}
    </div>
  );
}
