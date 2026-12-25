"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { baixarBlob } from "../../../../lib/pdfCardapio";
import { formatarCelula, gerarCsv, gerarPdfDoRelatorio, type Relatorio } from "../../../../lib/relatorioDeposito";

// Os relatórios do depósito. Os que olham a posição de agora não usam o período.
const RELATORIOS: { tipo: string; nome: string; usaPeriodo: boolean }[] = [
  { tipo: "estoque", nome: "Estoque atual", usaPeriodo: false },
  { tipo: "estoque-baixo", nome: "Estoque baixo", usaPeriodo: false },
  { tipo: "entradas", nome: "Entradas", usaPeriodo: true },
  { tipo: "saidas", nome: "Saídas", usaPeriodo: true },
  { tipo: "perdas", nome: "Perdas e avarias", usaPeriodo: true },
  { tipo: "historico", nome: "Histórico", usaPeriodo: true },
  { tipo: "balanco", nome: "Balanço mensal", usaPeriodo: true },
  { tipo: "divergencias", nome: "Divergências", usaPeriodo: true },
  { tipo: "conferencia", nome: "Conferência do saldo", usaPeriodo: false },
];

const hojeEmBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export default function RelatoriosDoDeposito() {
  const { empresa, api } = useEmpresa();
  const [tipo, setTipo] = useState("estoque");
  const [de, setDe] = useState(() => hojeEmBrasilia().slice(0, 8) + "01");
  const [ate, setAte] = useState(hojeEmBrasilia);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const atual = RELATORIOS.find((r) => r.tipo === tipo)!;

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    const consulta = atual.usaPeriodo ? `?de=${de}&ate=${ate}` : "";
    api(`/deposito/relatorios/${tipo}${consulta}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok) {
          setErro(d?.mensagem ?? "Não consegui gerar esse relatório.");
          setRelatorio(null);
          return;
        }
        setErro(null);
        setRelatorio(d);
      })
      .catch(() => vivo && setErro("Sem conexão com o servidor. Tente de novo."));
    return () => {
      vivo = false;
    };
  }, [empresa?.id, tipo, de, ate]);

  if (!empresa) return null;
  const loja = separarNomeEslogan(empresa.nome).nome;
  const arquivo = `${tipo}-${atual.usaPeriodo ? `${de}-a-${ate}` : hojeEmBrasilia()}`;
  const campo = "min-h-11 rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5";

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 sm:px-6">
      <Link href="/deposito" className={`text-sm ${SUAVE.textoSuave}`}>← Depósito</Link>
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-wide">Relatórios do depósito</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
      </header>

      <div className="flex flex-wrap gap-2">
        {RELATORIOS.map((r) => (
          <button key={r.tipo} type="button" aria-pressed={tipo === r.tipo} onClick={() => setTipo(r.tipo)} className={tipo === r.tipo ? SUAVE.chipAtivo : SUAVE.chip}>
            {r.nome}
          </button>
        ))}
      </div>

      {atual.usaPeriodo && (
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label>De<input type="date" value={de} onChange={(e) => e.target.value && setDe(e.target.value)} className={`${campo} block`} /></label>
          <label>Até<input type="date" value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} className={`${campo} block`} /></label>
        </div>
      )}

      {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}

      {relatorio && (
        <>
          <p className={`text-sm ${SUAVE.textoSuave}`}>{relatorio.periodo} · {relatorio.resumo}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={async () => baixarBlob(await gerarPdfDoRelatorio(loja, relatorio), `${arquivo}.pdf`)} className={SUAVE.chip}>Baixar PDF</button>
            <button type="button" onClick={() => baixarBlob(gerarCsv(relatorio), `${arquivo}.csv`)} className={SUAVE.chip}>Baixar planilha (Excel)</button>
          </div>
          {relatorio.linhas.length === 0 ? (
            <p className={`text-sm ${SUAVE.textoSuave}`}>Nada para mostrar aqui.</p>
          ) : (
            <div className={`${SUAVE.cartao} overflow-x-auto`}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs">
                    {relatorio.colunas.map((c) => (
                      <th key={c.nome} className="whitespace-nowrap px-3 py-2">{c.nome}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {relatorio.linhas.slice(0, 500).map((l, n) => (
                    <tr key={n} className="border-t border-black/5 dark:border-white/5">
                      {l.map((c, i) => (
                        <td key={i} className={`px-3 py-2 ${relatorio.colunas[i].tipo === "texto" ? "" : "whitespace-nowrap"} ${c === "não bate" || c === "negativo" ? "font-semibold text-rose-700 dark:text-rose-300" : ""}`}>
                          {formatarCelula(c, relatorio.colunas[i].tipo)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {relatorio.linhas.length > 500 && <p className={`px-3 py-2 text-xs ${SUAVE.textoSuave}`}>Na tela vão as primeiras 500 linhas. O PDF e a planilha levam todas.</p>}
            </div>
          )}
        </>
      )}
    </main>
  );
}
