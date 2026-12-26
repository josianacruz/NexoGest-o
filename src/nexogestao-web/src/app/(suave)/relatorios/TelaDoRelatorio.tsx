"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";
import { separarNomeEslogan } from "../../../lib/modulos";
import { baixarBlob } from "../../../lib/pdfCardapio";
import { formatarCelula, gerarCsv, gerarPdfDoRelatorio, type Relatorio } from "../../../lib/relatorioDeposito";
import { relatorioDoTipo, relatoriosDaLoja } from "../../../lib/relatoriosDoEstoque";
import KardexLista from "./KardexLista";

const hojeEmBrasilia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
// Situações que pedem atenção ganham cor no resultado.
const ALERTA = new Set(["não bate", "negativo", "atrasada", "atrasado", "passou do prazo", "acima do limite", "no mínimo", "vence hoje"]);

// Tela de um relatório do estoque. Primeiro os filtros (produto na Ficha Kardex, De e Até nos que têm período),
// depois Buscar traz o resultado: no celular cada linha vira um cartão; no computador, tabela. Dá para baixar PDF e planilha.
// voltar: para onde a seta leva (Relatórios ou Depósito).
export default function TelaDoRelatorio({ tipo, voltar }: { tipo: string; voltar: { href: string; nome: string } }) {
  const { empresa, api } = useEmpresa();
  const def = relatorioDoTipo(tipo);
  const [texto, setTexto] = useState("");
  const [de, setDe] = useState(() => hojeEmBrasilia().slice(0, 8) + "01");
  const [ate, setAte] = useState(hojeEmBrasilia);
  const temFiltro = !!def && (def.usaPeriodo || !!def.pedeProduto);
  // Cada toque em Buscar (ou num produto da lista) vira um pedido novo. Relatório sem filtro (posição de agora) já abre buscando.
  const [pedido, setPedido] = useState<{ n: number; produto?: string; produtoId?: number; de: string; ate: string } | null>(() =>
    def && !temFiltro ? { n: 1, de: "", ate: "" } : null,
  );
  const [resposta, setResposta] = useState<{ n: number; relatorio: Relatorio | null; erro: string | null } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Ficha Kardex: lista dos produtos para sugerir enquanto ela digita ("/" mostra todos).
  const [produtos, setProdutos] = useState<{ id: number; nome: string; codigoBarras?: string | null; ehCombo?: boolean }[]>([]);
  const [sugerir, setSugerir] = useState(false);
  const carregando = !!pedido && resposta?.n !== pedido.n;
  const relatorio = resposta?.relatorio ?? null;
  const erro = aviso ?? resposta?.erro ?? null;
  const empresaId = empresa?.id;

  useEffect(() => {
    if (!empresaId || !def || !pedido) return;
    let vivo = true;
    const filtros = new URLSearchParams();
    if (def.usaPeriodo) {
      filtros.set("de", pedido.de);
      filtros.set("ate", pedido.ate);
    }
    if (pedido.produtoId) filtros.set("produtoId", String(pedido.produtoId));
    else if (pedido.produto) filtros.set("produto", pedido.produto);
    api(`/deposito/relatorios/${def.tipo}${filtros.size > 0 ? `?${filtros}` : ""}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!vivo) return;
        if (!r.ok) setResposta({ n: pedido.n, relatorio: null, erro: d?.mensagem ?? "Não consegui gerar esse relatório." });
        else setResposta({ n: pedido.n, relatorio: d, erro: null });
      })
      .catch(() => vivo && setResposta({ n: pedido.n, relatorio: null, erro: "Sem conexão com o servidor. Tente de novo." }));
    return () => {
      vivo = false;
    };
  }, [empresaId, def, pedido, api]);

  useEffect(() => {
    if (!empresaId || !def?.pedeProduto) return;
    let vivo = true;
    api("/produtos")
      .then(async (r) => (r.ok ? r.json() : []))
      .then((lista) => vivo && Array.isArray(lista) && setProdutos(lista.filter((p) => !p.ehCombo)))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [empresaId, def, api]);

  if (!empresa) return null;
  const pode = !!def && relatoriosDaLoja(empresa.modulos, empresa.papel).some((r) => r.tipo === tipo);
  const seta = <Link href={voltar.href} className={`text-sm ${SUAVE.textoSuave}`}>← {voltar.nome}</Link>;
  if (!def || !pode)
    return (
      <main className="mx-auto w-full min-w-0 max-w-3xl space-y-4 px-4 py-6">
        {seta}
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {!def ? "Esse relatório não existe." : "Esse relatório é só da dona e da gerente, e alguns pedem o Depósito ligado."}
        </p>
      </main>
    );

  const loja = separarNomeEslogan(empresa.nome).nome;
  const nomeArquivo = relatorio?.produto?.nome ?? (tipo === "kardex" ? "todos" : tipo);
  const arquivo = `${tipo === "kardex" ? "kardex-" : ""}${nomeArquivo.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-")}-${def.usaPeriodo && pedido ? `${pedido.de}-a-${pedido.ate}` : hojeEmBrasilia()}`;
  const campo = "block w-full min-w-0 min-h-11 appearance-none rounded-2xl border border-slate-200 bg-white px-3 text-base dark:border-slate-700 dark:bg-white/5";
  const termo = texto.trim().toLowerCase();
  const sugestoes = !sugerir || termo === "" ? [] : termo === "/"
    ? produtos
    : produtos.filter((p) => p.nome.toLowerCase().includes(termo) || (p.codigoBarras ?? "").toLowerCase().includes(termo)).slice(0, 8);
  const buscar = (extra?: { produtoId?: number }) => {
    setAviso(null);
    setSugerir(false);
    setPedido((p) => ({ n: (p?.n ?? 0) + 1, de, ate, produto: def.pedeProduto && texto.trim() !== "/" ? texto.trim() : undefined, produtoId: extra?.produtoId }));
  };

  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-4 overflow-x-hidden px-4 py-6 sm:px-6">
      {seta}
      <header className="min-w-0">
        <h1 className="font-serif text-2xl font-semibold tracking-wide break-words">{def.icone} {def.nome}</h1>
        <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>{def.descricao}</p>
      </header>

      {temFiltro ? (
        <form
          className={`${SUAVE.cartao} space-y-3 p-4`}
          onSubmit={(e) => {
            e.preventDefault();
            buscar();
          }}
        >
          {def.pedeProduto && (
            <label className="block text-sm font-medium">
              Código ou nome do produto <span className={`font-normal ${SUAVE.textoSuave}`}>(em branco traz todos)</span>
              <input
                value={texto}
                onChange={(e) => {
                  setTexto(e.target.value);
                  setSugerir(true);
                }}
                placeholder="Ex.: 789..., cerveja ou / para ver todos"
                enterKeyHint="search"
                autoComplete="off"
                className={`${campo} mt-1`}
              />
            </label>
          )}
          {def.pedeProduto && sugestoes.length > 0 && (
            <ul className="max-h-64 overflow-y-auto rounded-2xl border border-slate-200 bg-white text-sm dark:border-slate-700 dark:bg-slate-800" aria-label="Produtos">
              {sugestoes.map((p) => (
                <li key={p.id} className="border-t border-black/5 first:border-0 dark:border-white/5">
                  <button
                    type="button"
                    onClick={() => {
                      setTexto(p.nome);
                      buscar({ produtoId: p.id });
                    }}
                    className="block min-h-11 w-full px-4 py-2 text-left break-words"
                  >
                    {p.nome}
                    {p.codigoBarras ? <span className={SUAVE.textoSuave}> · {p.codigoBarras}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {def.usaPeriodo && (
            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0 text-sm font-medium">
                De
                <input type="date" value={de} max={ate} onChange={(e) => e.target.value && setDe(e.target.value)} className={`${campo} mt-1`} />
              </label>
              <label className="block min-w-0 text-sm font-medium">
                Até
                <input type="date" value={ate} min={de} onChange={(e) => e.target.value && setAte(e.target.value)} className={`${campo} mt-1`} />
              </label>
            </div>
          )}
          <button type="submit" disabled={carregando} className={`${SUAVE.botaoPrimario} w-full sm:w-auto`}>
            {carregando ? "Buscando..." : "Buscar"}
          </button>
        </form>
      ) : (
        <button type="button" disabled={carregando} onClick={() => setPedido((p) => ({ n: (p?.n ?? 0) + 1, de, ate }))} className={`${SUAVE.botaoSecundario} w-full sm:w-auto`}>
          {carregando ? "Atualizando..." : "Atualizar"}
        </button>
      )}

      {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}

      {relatorio && pedido && (
        <section className="min-w-0 space-y-3" aria-live="polite">
          <div className="min-w-0">
            <h2 className="font-semibold break-words">{relatorio.titulo}</h2>
            <p className={`text-sm break-words ${SUAVE.textoSuave}`}>{relatorio.periodo}</p>
            <p className="mt-1 text-sm break-words">{relatorio.resumo}</p>
          </div>

          {relatorio.opcoes && relatorio.opcoes.length > 0 && (
            <div className="flex flex-col gap-2">
              {relatorio.opcoes.map((o) => (
                <button key={o.id} type="button" onClick={() => buscar({ produtoId: o.id })} className={`${SUAVE.cartao} min-h-11 px-4 py-3 text-left text-sm font-medium break-words`}>
                  {o.nome}{o.codigo ? ` (código ${o.codigo})` : ""}
                </button>
              ))}
            </div>
          )}

          {relatorio.linhas.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-2 sm:flex">
                <button type="button" onClick={async () => baixarBlob(await gerarPdfDoRelatorio(loja, relatorio), `${arquivo}.pdf`)} className={SUAVE.chip + " justify-center"}>Baixar PDF</button>
                <button type="button" onClick={() => baixarBlob(gerarCsv(relatorio), `${arquivo}.csv`)} className={SUAVE.chip + " justify-center"}>Baixar planilha</button>
              </div>
              {tipo === "kardex" ? (
                <KardexLista relatorio={relatorio} umDia={pedido.de === pedido.ate} />
              ) : (
              <div className="min-w-0 sm:overflow-x-auto sm:rounded-2xl sm:border sm:border-slate-200 sm:bg-white sm:shadow-sm sm:dark:border-slate-700 sm:dark:bg-slate-800">
                <table className="tabela-cartoes w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs">
                      {relatorio.colunas.map((c) => <th key={c.nome} className="whitespace-nowrap px-3 py-2">{c.nome}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {relatorio.linhas.slice(0, 500).map((l, n) => (
                      <tr key={n} className="border-t border-black/5 dark:border-white/5">
                        {l.map((c, i) => {
                          const col = relatorio.colunas[i];
                          const vazio = c === null || c === undefined || c === "";
                          return (
                            <td
                              key={i}
                              data-rotulo={col.nome}
                              className={`px-3 py-2 ${col.tipo === "texto" ? "" : "sm:whitespace-nowrap"} ${vazio ? "max-sm:hidden!" : ""} ${typeof c === "string" && ALERTA.has(c) ? "font-semibold text-rose-700 dark:text-rose-300" : ""}`}
                            >
                              {formatarCelula(c, col.tipo)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {relatorio.linhas.length > 500 && <p className={`px-3 py-2 text-xs ${SUAVE.textoSuave}`}>Na tela vão as primeiras 500 linhas. O PDF e a planilha levam todas.</p>}
              </div>
              )}
            </>
          )}
          {relatorio.linhas.length === 0 && !relatorio.opcoes && tipo !== "kardex" && <p className={`text-sm ${SUAVE.textoSuave}`}>Nada para mostrar aqui.</p>}
        </section>
      )}
    </main>
  );
}
