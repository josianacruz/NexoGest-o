"use client";

import { useEffect, useState } from "react";
import { botaoPrimario, botaoSecundario, cardStyle, inputStyle, labelStyle } from "../../_components/ui";
import { useEmpresa } from "../EmpresaContext";
import { textoSemResposta } from "../../../lib/api";
import { EscolherClassTrib } from "./CamposFiscais";

interface Aviso {
  nivel: "erro" | "atencao";
  campo: string;
  texto: string;
  comoResolver: string;
}

interface ProdutoConferido {
  produtoId: number;
  nome: string;
  ncmFormatado?: string | null;
  ncmDescricao?: string | null;
  cest?: string | null;
  cst?: string | null;
  cClassTrib?: string | null;
  cClassTribNome?: string | null;
  usaPadraoDaLoja: boolean;
  pronto: boolean;
  avisos: Aviso[];
}

interface Painel {
  prazo: { regime: string; precisaCodigos: boolean; desde?: string | null; jaValendo: boolean; texto: string };
  aliquotas: { ano: number; cbs: number; ibsUf: number; ibsMun: number; ibs: number; confirmada: boolean; fonte: string };
  loja: {
    cstIbsCbsPadrao?: string | null;
    cClassTribPadrao?: string | null;
    cClassTribPadraoNome?: string | null;
    cAtivSN?: string | null;
    regimeRegularIbsCbs: boolean;
    aliquotaIbsSimples?: number | null;
    aliquotaCbsSimples?: number | null;
    avisos: Aviso[];
  };
  atividadesSimples: { codigo: string; nome: string }[];
  tabelaNcm: { carregada: boolean; vigencia?: string | null; quantidade: number };
  resumo: { total: number; prontos: number; comErro: number; paraConferir: number; semNcm: number; semClassTrib: number };
  produtos: ProdutoConferido[];
}

const numero = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

function CorDoAviso({ a }: { a: Aviso }) {
  return (
    <li className={`text-xs ${a.nivel === "erro" ? "text-rose-700 dark:text-rose-300" : "text-amber-700 dark:text-amber-300"}`}>
      {a.texto} <span className="text-slate-600 dark:text-slate-300">{a.comoResolver}</span>
    </li>
  );
}

// Reforma tributária (IBS/CBS) e NCM da loja: o que já vale, o que falta em cada produto, o padrão da loja,
// classificar vários de uma vez e a planilha para o contador conferir tudo de uma vez.
export default function ReformaTributariaPainel() {
  const { empresa, api } = useEmpresa();
  const ehDono = !!empresa?.podeAdministrar;
  const [p, setP] = useState<Painel | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [verTodos, setVerTodos] = useState(false);
  const [padrao, setPadrao] = useState({ cClassTrib: "", cAtivSN: "", regimeRegular: false, ibsSn: "", cbsSn: "" });
  const [lote, setLote] = useState("");
  const [trabalhando, setTrabalhando] = useState(false);

  async function carregar() {
    try {
      const r = await api("/fiscal/reforma");
      if (!r.ok) return;
      const d = (await r.json()) as Painel;
      setP(d);
      setPadrao({
        cClassTrib: d.loja.cClassTribPadrao ?? "",
        cAtivSN: d.loja.cAtivSN ?? "",
        regimeRegular: d.loja.regimeRegularIbsCbs,
        ibsSn: d.loja.aliquotaIbsSimples != null ? String(d.loja.aliquotaIbsSimples).replace(".", ",") : "",
        cbsSn: d.loja.aliquotaCbsSimples != null ? String(d.loja.aliquotaCbsSimples).replace(".", ",") : "",
      });
    } catch {
      setAviso({ tipo: "erro", texto: textoSemResposta() });
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    if (!empresa || !ehDono) {
      setCarregando(false);
      return;
    }
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa?.id, ehDono]);

  if (!ehDono || (!carregando && !p)) return null; // loja sem o módulo de produtos não tem o que conferir

  const paraNumero = (t: string) => (t.trim() === "" ? null : Number(t.replace(",", ".")));

  async function salvarPadrao() {
    setTrabalhando(true);
    setAviso(null);
    try {
      const r = await api("/fiscal/reforma/padrao", {
        method: "PUT",
        body: JSON.stringify({
          cClassTribPadrao: padrao.cClassTrib,
          cAtivSN: padrao.cAtivSN,
          regimeRegularIbsCbs: padrao.regimeRegular,
          aliquotaIbsSimples: paraNumero(padrao.ibsSn),
          aliquotaCbsSimples: paraNumero(padrao.cbsSn),
        }),
      });
      const d = (await r.json().catch(() => ({}))) as { mensagem?: string };
      setAviso({ tipo: r.ok ? "ok" : "erro", texto: d.mensagem ?? (r.ok ? "Salvo." : "Não consegui salvar.") });
      if (r.ok) await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: textoSemResposta() });
    } finally {
      setTrabalhando(false);
    }
  }

  async function aplicarEmLote() {
    if (lote.length !== 6) return;
    setTrabalhando(true);
    setAviso(null);
    try {
      const r = await api("/fiscal/reforma/lote", { method: "POST", body: JSON.stringify({ cst: lote.slice(0, 3), cClassTrib: lote, semCodigo: true }) });
      const d = (await r.json().catch(() => ({}))) as { mensagem?: string };
      setAviso({ tipo: r.ok ? "ok" : "erro", texto: d.mensagem ?? "Pronto." });
      if (r.ok) await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: textoSemResposta() });
    } finally {
      setTrabalhando(false);
    }
  }

  async function baixarPlanilha() {
    setTrabalhando(true);
    try {
      const r = await api("/fiscal/reforma/planilha");
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: "Não consegui gerar a planilha." });
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `produtos-fiscal-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setAviso({ tipo: "erro", texto: textoSemResposta() });
    } finally {
      setTrabalhando(false);
    }
  }

  async function enviarPlanilha(arquivo: File) {
    setTrabalhando(true);
    setAviso(null);
    try {
      const conteudo = await arquivo.text();
      const r = await api("/fiscal/reforma/planilha", { method: "POST", body: JSON.stringify({ conteudo }) });
      const d = (await r.json().catch(() => ({}))) as { mensagem?: string; erros?: string[] };
      setAviso({ tipo: r.ok && !(d.erros?.length) ? "ok" : "erro", texto: [d.mensagem, ...(d.erros ?? []).slice(0, 5)].filter(Boolean).join(" ") });
      if (r.ok) await carregar();
    } catch {
      setAviso({ tipo: "erro", texto: textoSemResposta() });
    } finally {
      setTrabalhando(false);
    }
  }

  const comProblema = p?.produtos.filter((x) => x.avisos.length > 0) ?? [];
  const lista = verTodos ? comProblema : comProblema.slice(0, 8);
  const ehSimples = p?.prazo.regime === "SimplesNacional";

  return (
    <section id="reforma" className={`${cardStyle} flex flex-col gap-4 p-4`}>
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Reforma tributária e NCM</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Confere o cadastro fiscal de cada produto antes da nota sair, para a Sefaz não recusar. O sistema sugere; quem confirma os códigos é o contador da loja.
        </p>
      </div>

      {carregando && <p className="text-sm text-slate-500">Carregando...</p>}

      {p && (
        <>
          <div className="rounded-2xl bg-violet-50 p-3 text-sm text-violet-950 dark:bg-violet-400/10 dark:text-violet-100">
            <p>{p.prazo.texto}</p>
            <p className="mt-1 text-xs">
              Em {p.aliquotas.ano}: CBS {numero(p.aliquotas.cbs)}% e IBS {numero(p.aliquotas.ibs)}% ({numero(p.aliquotas.ibsUf)}% estado + {numero(p.aliquotas.ibsMun)}% município).
              {!p.aliquotas.confirmada && " Alíquota ainda sem confirmação oficial: confira com o contador."}
              {ehSimples && !padrao.regimeRegular && " No Simples, o IBS e a CBS continuam dentro do DAS."}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl border border-emerald-200 p-2 dark:border-emerald-700">
              <p className="text-xl font-bold text-emerald-700 dark:text-emerald-300">{p.resumo.prontos}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">prontos</p>
            </div>
            <div className="rounded-2xl border border-amber-200 p-2 dark:border-amber-700">
              <p className="text-xl font-bold text-amber-700 dark:text-amber-300">{p.resumo.paraConferir}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">para conferir</p>
            </div>
            <div className="rounded-2xl border border-rose-200 p-2 dark:border-rose-700">
              <p className="text-xl font-bold text-rose-700 dark:text-rose-300">{p.resumo.comErro}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">falta arrumar</p>
            </div>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {p.resumo.total} produtos que vão na nota. {p.resumo.semNcm} sem NCM, {p.resumo.semClassTrib} sem cClassTrib.{" "}
            {p.tabelaNcm.carregada ? `Tabela oficial do NCM: ${p.tabelaNcm.vigencia ?? "carregada"}.` : "A tabela oficial do NCM ainda está sendo carregada; por enquanto confiro só os 8 números."}
          </p>

          {p.loja.avisos.length > 0 && <ul className="flex flex-col gap-1">{p.loja.avisos.map((a) => <CorDoAviso key={a.campo} a={a} />)}</ul>}

          {lista.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className={labelStyle}>O que falta por produto</h3>
              <ul className="flex flex-col gap-2">
                {lista.map((x) => (
                  <li key={x.produtoId} className="rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{x.nome}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      NCM {x.ncmFormatado || "vazio"}{x.cClassTrib ? ` · cClassTrib ${x.cClassTrib}${x.usaPadraoDaLoja ? " (padrão da loja)" : ""}` : ""}
                    </p>
                    <ul className="mt-1 flex flex-col gap-1">{x.avisos.map((a, i) => <CorDoAviso key={i} a={a} />)}</ul>
                  </li>
                ))}
              </ul>
              {comProblema.length > 8 && (
                <button type="button" className={`${botaoSecundario} self-start`} onClick={() => setVerTodos((v) => !v)}>
                  {verTodos ? "Mostrar menos" : `Ver todos (${comProblema.length})`}
                </button>
              )}
              <p className="text-xs text-slate-500 dark:text-slate-400">Para arrumar um produto, abra ele em Produtos. O NCM dá para buscar pelo nome lá.</p>
            </div>
          )}

          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
            <h3 className={labelStyle}>Padrão da loja</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Vale para os produtos que não têm código próprio. Padrão atual: {p.loja.cClassTribPadrao ? `${p.loja.cClassTribPadrao} (${p.loja.cClassTribPadraoNome})` : "nenhum"}.
            </p>
            <input
              value={padrao.cClassTrib}
              onChange={(e) => setPadrao({ ...padrao, cClassTrib: e.target.value.replace(/\D/g, "").slice(0, 6) })}
              inputMode="numeric"
              placeholder="cClassTrib (6 números)"
              aria-label="cClassTrib padrão da loja"
              className={`${inputStyle} font-mono`}
            />
            <EscolherClassTrib valor={padrao.cClassTrib} aoEscolher={(c) => setPadrao({ ...padrao, cClassTrib: c?.codigo ?? "" })} />
            {ehSimples && (
              <>
                <label className={labelStyle} htmlFor="reforma-cativsn">Atividade no Simples (cAtivSN)</label>
                <select id="reforma-cativsn" value={padrao.cAtivSN} onChange={(e) => setPadrao({ ...padrao, cAtivSN: e.target.value })} className={inputStyle}>
                  <option value="">Escolha</option>
                  {p.atividadesSimples.map((a) => (
                    <option key={a.codigo} value={a.codigo}>
                      {a.codigo}: {a.nome}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input type="checkbox" checked={padrao.regimeRegular} onChange={(e) => setPadrao({ ...padrao, regimeRegular: e.target.checked })} />
                  A loja escolheu pagar o IBS e a CBS por fora do DAS (regime regular)
                </label>
                {!padrao.regimeRegular && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <label className={labelStyle} htmlFor="reforma-ibs-sn">IBS dentro do DAS (%)</label>
                      <input id="reforma-ibs-sn" value={padrao.ibsSn} onChange={(e) => setPadrao({ ...padrao, ibsSn: e.target.value })} inputMode="decimal" placeholder="ex.: 0,5" className={inputStyle} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={labelStyle} htmlFor="reforma-cbs-sn">CBS dentro do DAS (%)</label>
                      <input id="reforma-cbs-sn" value={padrao.cbsSn} onChange={(e) => setPadrao({ ...padrao, cbsSn: e.target.value })} inputMode="decimal" placeholder="ex.: 1,2" className={inputStyle} />
                    </div>
                  </div>
                )}
                <p className="text-xs text-slate-500 dark:text-slate-400">Essas alíquotas o contador calcula pela faixa de faturamento da loja.</p>
              </>
            )}
            <button type="button" className={`${botaoPrimario} self-start`} onClick={() => void salvarPadrao()} disabled={trabalhando}>
              Salvar padrão
            </button>
          </div>

          {p.resumo.semClassTrib > 0 && (
            <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
              <h3 className={labelStyle}>Classificar de uma vez</h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">Põe o mesmo cClassTrib em todos os {p.resumo.semClassTrib} produtos que estão sem. Quem já tem código não muda.</p>
              <input
                value={lote}
                onChange={(e) => setLote(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                placeholder="cClassTrib (6 números)"
                aria-label="cClassTrib para os produtos sem código"
                className={`${inputStyle} font-mono`}
              />
              <EscolherClassTrib valor={lote} aoEscolher={(c) => setLote(c?.codigo ?? "")} />
              <button type="button" className={`${botaoSecundario} self-start`} onClick={() => void aplicarEmLote()} disabled={trabalhando || lote.length !== 6}>
                Aplicar nos produtos sem código
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
            <h3 className={labelStyle}>Planilha para o contador</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Baixe a lista de produtos com NCM, CEST, CST e cClassTrib, o que falta em cada um e uma sugestão de NCM pelo nome. O contador corrige na planilha e você envia de volta aqui.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={botaoSecundario} onClick={() => void baixarPlanilha()} disabled={trabalhando}>
                Baixar planilha
              </button>
              <label className={`${botaoSecundario} cursor-pointer`}>
                Enviar planilha corrigida
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void enviarPlanilha(f);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Na volta, use arquivo CSV (no Excel: Salvar como, CSV separado por ponto e vírgula).</p>
          </div>
        </>
      )}

      {aviso && (
        <p role="status" className={`text-sm ${aviso.tipo === "ok" ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
