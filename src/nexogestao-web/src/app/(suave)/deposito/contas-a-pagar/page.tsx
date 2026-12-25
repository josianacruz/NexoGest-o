"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Modal from "../../../_components/Modal";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { reais } from "../../../../lib/dinheiro";

interface Conta {
  id: number;
  descricao: string;
  fornecedor?: string | null;
  categoria: string;
  documento?: string | null;
  valor: number;
  vencimento: string; // "2027-01-31"
  paga: boolean;
  pagaEm?: string | null;
  formaPagamento?: string | null;
  parcela: number;
  totalParcelas: number;
  observacao?: string | null;
  atrasada: boolean;
  venceHoje: boolean;
}
interface Resumo { aPagarNoMes: number; pagoNoMes: number; atrasado: number; quantasAtrasadas: number; venceEm7Dias: number; entrouNoMes: number; sobraNoMes: number }
interface Resposta { ano: number; mes: number; contas: Conta[]; resumo: Resumo; fornecedores: string[] }

const CATEGORIAS: [string, string][] = [["fornecedor", "Fornecedor"], ["aluguel", "Aluguel"], ["contas", "Luz, água, internet"], ["funcionarios", "Funcionários"], ["impostos", "Impostos"], ["outros", "Outros"]];
const NOME_CATEGORIA = Object.fromEntries(CATEGORIAS);
const FORMAS: [string, string][] = [["pix", "Pix"], ["dinheiro", "Dinheiro"], ["boleto", "Boleto"], ["cartao", "Cartão"], ["transferencia", "Transferência"]];
const NOME_FORMA = Object.fromEntries(FORMAS);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const campo = "min-h-11 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5";
const dataDe = (iso: string) => { const [a, m, d] = iso.split("-"); return `${d}/${m}${a !== String(new Date().getFullYear()) ? `/${a}` : ""}`; };
const hojeIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const numero = (t: string) => Number(t.replace(/\./g, "").replace(",", ".")) || 0;

// Contas a pagar: boletos de fornecedor e despesas, o que vence, o que atrasou e o que sobra no mês.
export default function ContasAPagarPage() {
  const { empresa, api } = useEmpresa();
  const hoje = new Date();
  const [mes, setMes] = useState({ ano: hoje.getFullYear(), mes: hoje.getMonth() + 1 });
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recarregar, setRecarregar] = useState(0);
  const [editando, setEditando] = useState<Conta | "nova" | null>(null);
  const [pagando, setPagando] = useState<Conta | null>(null);

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    api(`/deposito/contas-a-pagar?ano=${mes.ano}&mes=${mes.mes}`)
      .then((r) => (r.status === 403 ? Promise.reject("sem") : r.ok ? r.json() : Promise.reject()))
      .then((d: Resposta) => { if (vivo) { setErro(null); setDados(d); } })
      .catch((e) => vivo && setErro(e === "sem" ? "Só a dona e a gerente veem as contas a pagar." : "Não consegui carregar as contas. Tente de novo daqui a pouco."));
    return () => { vivo = false; };
  }, [empresa?.id, recarregar, mes.ano, mes.mes]);

  if (!empresa) return null;
  const mudarMes = (n: number) => setMes((m) => { const d = new Date(m.ano, m.mes - 1 + n, 1); return { ano: d.getFullYear(), mes: d.getMonth() + 1 }; });
  const pendentes = (dados?.contas ?? []).filter((c) => !c.paga);
  const pagas = (dados?.contas ?? []).filter((c) => c.paga);

  async function desfazer(c: Conta) {
    if (!window.confirm(`Desfazer o pagamento de ${c.descricao}? Se o dinheiro saiu da gaveta, ponha de volta pelo Caixa.`)) return;
    const r = await api(`/deposito/contas-a-pagar/${c.id}/desfazer-pagamento`, { method: "POST" }).catch(() => null);
    if (r?.ok) setRecarregar((n) => n + 1);
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <header>
        <Link href="/deposito" className={`text-sm ${SUAVE.textoSuave} underline`}>← Depósito</Link>
        <h1 className="mt-1 font-serif text-2xl font-semibold tracking-wide">Contas a pagar</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
        <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>Boletos de fornecedor, aluguel, luz e outras despesas. As atrasadas aparecem primeiro.</p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setEditando("nova")} className="min-h-11 rounded-2xl bg-violet-700 px-4 text-sm font-semibold text-white">+ Nova conta</button>
        <span className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Mês anterior" onClick={() => mudarMes(-1)} className={SUAVE.chip}>‹</button>
          <span className="min-w-32 text-center text-sm font-semibold capitalize">{MESES[mes.mes - 1]} {mes.ano}</span>
          <button type="button" aria-label="Próximo mês" onClick={() => mudarMes(1)} className={SUAVE.chip}>›</button>
        </span>
      </div>

      {dados && (
        <section className={`${SUAVE.cartao} grid grid-cols-2 gap-3 p-4 text-sm sm:grid-cols-4`}>
          <p><span className="block text-xl font-semibold">{reais(dados.resumo.aPagarNoMes)}</span>falta pagar no mês</p>
          <p><span className="block text-xl font-semibold">{reais(dados.resumo.pagoNoMes)}</span>já pago no mês</p>
          <p className={dados.resumo.atrasado > 0 ? "text-rose-700 dark:text-rose-300" : ""}><span className="block text-xl font-semibold">{reais(dados.resumo.atrasado)}</span>atrasado{dados.resumo.quantasAtrasadas > 0 ? ` (${dados.resumo.quantasAtrasadas})` : ""}</p>
          <p className={dados.resumo.sobraNoMes < 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}><span className="block text-xl font-semibold">{reais(dados.resumo.sobraNoMes)}</span>sobra no mês</p>
          <p className={`col-span-full text-xs ${SUAVE.textoSuave}`}>Sobra = o que entrou de vendas e fiado no mês ({reais(dados.resumo.entrouNoMes)}) menos as contas do mês.{dados.resumo.venceEm7Dias > 0 ? ` Vence nos próximos 7 dias: ${reais(dados.resumo.venceEm7Dias)}.` : ""}</p>
        </section>
      )}

      {erro ? (
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>
      ) : dados === null ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Carregando…</p>
      ) : dados.contas.length === 0 ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Nenhuma conta neste mês.</p>
      ) : (
        <>
          {pendentes.length > 0 && (
            <ul className={`${SUAVE.cartao} divide-y divide-black/5 dark:divide-white/5`}>
              {pendentes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <button type="button" onClick={() => setEditando(c)} className="min-w-0 flex-1 text-left">
                    <span className="font-semibold">{c.descricao}</span>
                    {c.totalParcelas > 1 && <span className={`ml-1 text-xs ${SUAVE.textoSuave}`}>{c.parcela} de {c.totalParcelas}</span>}
                    <span className={`block text-xs ${SUAVE.textoSuave}`}>{[`vence ${dataDe(c.vencimento)}`, NOME_CATEGORIA[c.categoria], c.fornecedor, c.documento].filter(Boolean).join(" · ")}</span>
                  </button>
                  <span className="font-semibold">{reais(c.valor)}</span>
                  {(c.atrasada || c.venceHoje) && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.atrasada ? SUAVE.seloErro : "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100"}`}>{c.atrasada ? "atrasada" : "vence hoje"}</span>
                  )}
                  <button type="button" onClick={() => setPagando(c)} className="min-h-10 rounded-2xl bg-emerald-600 px-3 text-sm font-semibold text-white">Paguei</button>
                </li>
              ))}
            </ul>
          )}
          {pagas.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-semibold">Pagas</h2>
              <ul className={`${SUAVE.cartao} divide-y divide-black/5 text-sm dark:divide-white/5`}>
                {pagas.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      {c.descricao}
                      <span className={`block text-xs ${SUAVE.textoSuave}`}>{[c.pagaEm && `paga ${new Date(c.pagaEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`, c.formaPagamento && NOME_FORMA[c.formaPagamento]].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span>{reais(c.valor)}</span>
                    <button type="button" onClick={() => desfazer(c)} className={`text-xs underline ${SUAVE.textoSuave}`}>Desfazer</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {editando && (
        <EditarConta conta={editando === "nova" ? null : editando} fornecedores={dados?.fornecedores ?? []} api={api}
          onFechar={() => setEditando(null)} onSalvo={() => { setEditando(null); setRecarregar((n) => n + 1); }} />
      )}
      {pagando && (
        <PagarConta conta={pagando} api={api} onFechar={() => setPagando(null)} onPago={() => { setPagando(null); setRecarregar((n) => n + 1); }} />
      )}
    </main>
  );
}

function EditarConta({ conta, fornecedores, api, onFechar, onSalvo }: {
  conta: Conta | null;
  fornecedores: string[];
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [descricao, setDescricao] = useState(conta?.descricao ?? "");
  const [valor, setValor] = useState(conta ? String(conta.valor).replace(".", ",") : "");
  const [vencimento, setVencimento] = useState(conta?.vencimento ?? hojeIso());
  const [categoria, setCategoria] = useState(conta?.categoria ?? "fornecedor");
  const [fornecedor, setFornecedor] = useState(conta?.fornecedor ?? "");
  const [documento, setDocumento] = useState(conta?.documento ?? "");
  const [observacao, setObservacao] = useState(conta?.observacao ?? "");
  const [repetir, setRepetir] = useState<"uma" | "mensal" | "parcelas">("uma");
  const [vezes, setVezes] = useState("2");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (descricao.trim().length < 2) return setErro("Escreva o que é a conta.");
    if (numero(valor) <= 0) return setErro("Informe o valor.");
    setErro(null);
    setEnviando(true);
    const n = repetir === "uma" ? 1 : Math.max(2, Math.trunc(Number(vezes) || 2));
    const corpo = { descricao, valor: numero(valor), vencimento, categoria, fornecedor, documento, observacao, repetir: n, parcelado: repetir === "parcelas" };
    try {
      const r = await api(conta ? `/deposito/contas-a-pagar/${conta.id}` : "/deposito/contas-a-pagar", { method: conta ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setErro(d?.mensagem ?? "Não foi possível salvar.");
      onSalvo();
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  async function cancelar() {
    if (!conta || !window.confirm(`Tirar a conta ${conta.descricao} da lista?`)) return;
    const r = await api(`/deposito/contas-a-pagar/${conta.id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) onSalvo();
    else setErro("Não foi possível tirar a conta.");
  }

  return (
    <Modal titulo={conta ? "Mudar conta" : "Nova conta a pagar"} onFechar={onFechar}>
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          O que é
          <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={120} placeholder="Ex.: Boleto da Ambev, Aluguel" className={campo} />
        </label>
        <div className="flex gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {repetir === "parcelas" ? "Valor total (R$)" : "Valor (R$)"}
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" className={campo} />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            {repetir === "uma" ? "Vencimento" : "Primeiro vencimento"}
            <input type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className={campo} />
          </label>
        </div>
        <span className="text-sm font-semibold">Tipo</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORIAS.map(([v, r]) => (
            <button key={v} type="button" aria-pressed={categoria === v} onClick={() => setCategoria(v)} className={categoria === v ? SUAVE.chipAtivo : SUAVE.chip}>{r}</button>
          ))}
        </div>
        {categoria === "fornecedor" && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Fornecedor (opcional)
            <input list="fornecedores-contas" value={fornecedor} onChange={(e) => setFornecedor(e.target.value)} maxLength={120} className={campo} />
            <datalist id="fornecedores-contas">{fornecedores.map((f) => <option key={f} value={f} />)}</datalist>
          </label>
        )}
        {!conta && (
          <>
            <span className="text-sm font-semibold">Repetir</span>
            <div className="flex flex-wrap gap-2">
              {([["uma", "Só esta"], ["mensal", "Todo mês"], ["parcelas", "Em parcelas"]] as const).map(([v, r]) => (
                <button key={v} type="button" aria-pressed={repetir === v} onClick={() => setRepetir(v)} className={repetir === v ? SUAVE.chipAtivo : SUAVE.chip}>{r}</button>
              ))}
            </div>
            {repetir !== "uma" && (
              <label className="flex flex-col gap-1 text-sm font-semibold">
                {repetir === "mensal" ? "Por quantos meses" : "Quantas parcelas"}
                <input type="number" min={2} max={24} inputMode="numeric" value={vezes} onChange={(e) => setVezes(e.target.value)} className={campo} />
              </label>
            )}
          </>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Número do boleto ou da nota (opcional)
          <input value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={60} className={campo} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Observação (opcional)
          <input value={observacao} onChange={(e) => setObservacao(e.target.value)} maxLength={200} className={campo} />
        </label>
        {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
        <button type="submit" disabled={enviando} className="min-h-12 rounded-2xl bg-violet-700 px-4 font-semibold text-white disabled:opacity-60">{enviando ? "Salvando…" : "Salvar"}</button>
        {conta && <button type="button" onClick={cancelar} className="text-sm font-semibold text-rose-700 underline dark:text-rose-300">Tirar da lista</button>}
      </form>
    </Modal>
  );
}

function PagarConta({ conta, api, onFechar, onPago }: { conta: Conta; api: (caminho: string, init?: RequestInit) => Promise<Response>; onFechar: () => void; onPago: () => void }) {
  const [forma, setForma] = useState("pix");
  const [doCaixa, setDoCaixa] = useState(true);
  const [data, setData] = useState(hojeIso());
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function pagar() {
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const r = await api(`/deposito/contas-a-pagar/${conta.id}/pagar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forma, tirarDoCaixa: forma === "dinheiro" && doCaixa, data }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok) return setErro(d?.mensagem ?? "Não foi possível marcar como paga.");
      onPago();
    } catch {
      setErro("Sem conexão com o servidor. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal titulo={`Paguei: ${conta.descricao}`} onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        <p className="text-2xl font-semibold">{reais(conta.valor)}</p>
        <span className="text-sm font-semibold">Como pagou</span>
        <div className="flex flex-wrap gap-2">
          {FORMAS.map(([v, r]) => (
            <button key={v} type="button" aria-pressed={forma === v} onClick={() => setForma(v)} className={forma === v ? SUAVE.chipAtivo : SUAVE.chip}>{r}</button>
          ))}
        </div>
        {forma === "dinheiro" && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={doCaixa} onChange={(e) => setDoCaixa(e.target.checked)} className="h-5 w-5" />
            Tirei o dinheiro da gaveta do caixa
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Dia do pagamento
          <input type="date" value={data} max={hojeIso()} onChange={(e) => setData(e.target.value)} className={campo} />
        </label>
        {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
        <button type="button" onClick={pagar} disabled={enviando} className="min-h-12 rounded-2xl bg-emerald-600 px-4 font-semibold text-white disabled:opacity-60">{enviando ? "Marcando…" : "Marcar como paga"}</button>
      </div>
    </Modal>
  );
}
