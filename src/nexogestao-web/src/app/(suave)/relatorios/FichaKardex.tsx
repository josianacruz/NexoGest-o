"use client";

import { useEffect, useState } from "react";
import { useEmpresaOpcional } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";
import { separarNomeEslogan } from "../../../lib/modulos";
import { baixarBlob } from "../../../lib/pdfCardapio";
import { formatarCelula, gerarCsv, gerarPdfDoRelatorio, type Relatorio } from "../../../lib/relatorioDeposito";

const hojeEmBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

// Ficha Kardex nos Relatórios: digita o código ou o nome do produto e vê tudo que entrou e saiu do estoque
// (entradas, saídas, vendas, devoluções de venda cancelada, inventário), com o saldo depois de cada movimento.
// Mesmo relatório do Depósito, só para a dona e a gerente.
export default function FichaKardex() {
  const ctx = useEmpresaOpcional();
  const empresa = ctx?.empresa;
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState<{ produto?: string; produtoId?: number }>({});
  const [de, setDe] = useState(() => hojeEmBrasilia().slice(0, 8) + "01");
  const [ate, setAte] = useState(hojeEmBrasilia);
  const [relatorio, setRelatorio] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const pode = !!empresa && ["Dono", "Gerente", "Admin"].includes(empresa.papel) && empresa.modulos.includes("Produtos");

  useEffect(() => {
    if (!ctx || !pode || (!busca.produto && !busca.produtoId)) return;
    let vivo = true;
    const filtros = new URLSearchParams({ de, ate });
    if (busca.produtoId) filtros.set("produtoId", String(busca.produtoId));
    else if (busca.produto) filtros.set("produto", busca.produto);
    ctx.api(`/deposito/relatorios/kardex?${filtros}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok) {
          setErro(d?.mensagem ?? "Não consegui gerar a ficha agora.");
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
  }, [empresa?.id, busca, de, ate, pode]);

  if (!ctx || !empresa || !pode) return null;
  const loja = separarNomeEslogan(empresa.nome).nome;
  const arquivo = `kardex-${(relatorio?.produto?.nome ?? "produto").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${de}-a-${ate}`;
  const campo = "min-h-11 rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5";
  const mostrar = busca.produto || busca.produtoId ? relatorio : null;

  return (
    <section className="mt-8 space-y-3" data-ajuda="rel-kardex">
      <h2 className="text-sm font-semibold">📦 Ficha Kardex: o que entrou e saiu de um produto</h2>
      <form
        className="flex flex-wrap items-end gap-2 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (texto.trim()) setBusca({ produto: texto.trim() });
        }}
      >
        <label className="min-w-0 flex-1">
          Código ou nome do produto
          <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: 789... ou whisky" className={`${campo} block w-full`} />
        </label>
        <label>De<input type="date" value={de} onChange={(e) => e.target.value && setDe(e.target.value)} className={`${campo} block`} /></label>
        <label>Até<input type="date" value={ate} onChange={(e) => e.target.value && setAte(e.target.value)} className={`${campo} block`} /></label>
        <button type="submit" className="min-h-11 rounded-2xl bg-violet-700 px-4 text-sm font-semibold text-white">Buscar</button>
      </form>

      {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}

      {mostrar && (
        <>
          <p className="font-semibold">{mostrar.titulo}</p>
          <p className={`text-sm ${SUAVE.textoSuave}`}>{mostrar.periodo} · {mostrar.resumo}</p>
          {mostrar.opcoes && mostrar.opcoes.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {mostrar.opcoes.map((o) => (
                <button key={o.id} type="button" onClick={() => setBusca({ produtoId: o.id })} className={SUAVE.chip}>
                  {o.nome}{o.codigo ? ` (${o.codigo})` : ""}
                </button>
              ))}
            </div>
          )}
          {mostrar.linhas.length > 0 && (
            <>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={async () => baixarBlob(await gerarPdfDoRelatorio(loja, mostrar), `${arquivo}.pdf`)} className={SUAVE.chip}>Baixar PDF</button>
                <button type="button" onClick={() => baixarBlob(gerarCsv(mostrar), `${arquivo}.csv`)} className={SUAVE.chip}>Baixar planilha (Excel)</button>
              </div>
              <div className={`${SUAVE.cartao} overflow-x-auto`}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs">
                      {mostrar.colunas.map((c) => <th key={c.nome} className="whitespace-nowrap px-3 py-2">{c.nome}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {mostrar.linhas.slice(0, 500).map((l, n) => (
                      <tr key={n} className="border-t border-black/5 dark:border-white/5">
                        {l.map((c, i) => (
                          <td key={i} className={`px-3 py-2 ${mostrar.colunas[i].tipo === "texto" ? "" : "whitespace-nowrap"}`}>{formatarCelula(c, mostrar.colunas[i].tipo)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {mostrar.linhas.length > 500 && <p className={`px-3 py-2 text-xs ${SUAVE.textoSuave}`}>Na tela vão as primeiras 500 linhas. O PDF e a planilha levam todas.</p>}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
