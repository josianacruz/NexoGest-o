"use client";

import { useState } from "react";
import Modal from "../../_components/Modal";
import { SUAVE } from "../../_suave/tokens";
import { reais } from "../../../lib/dinheiro";

interface ItemDaNota {
  indice: number;
  nome: string;
  codigoBarras?: string | null;
  unidade?: string | null;
  quantidade: number;
  custoUnitario: number;
  valorTotal: number;
  produtoId?: number | null;
  produtoNome?: string | null;
  textoSaldo?: string | null;
  emEmbalagem: boolean;
}
interface Conferencia {
  chave: string;
  fornecedor?: string | null;
  numero?: string | null;
  valorTotal: number;
  jaImportada: boolean;
  itens: ItemDaNota[];
  duplicatas: { numero?: string | null; vencimento: string; valor: number }[];
  podeLancarBoletos: boolean;
  produtos: { id: number; nome: string }[];
}
interface Escolha { produtoId: number | null; ignorar: boolean; porEmbalagem: string; preco: string }

const campo = "min-h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5";
const numero = (t: string) => Number(t.replace(/\./g, "").replace(",", ".")) || 0;
const n = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR");
const dataBr = (iso: string) => iso.split("-").reverse().join("/");

// Entrada pela nota do fornecedor: escolhe o arquivo XML, confere item a item (liga ao produto da loja,
// diz quantas unidades vêm na caixa, põe o preço dos novos) e só então dá entrada no estoque.
export default function EntradaPelaNota({ api, onFechar, onLancado }: {
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
  onFechar: () => void;
  onLancado: (mensagem: string) => void;
}) {
  const [xml, setXml] = useState("");
  const [conf, setConf] = useState<Conferencia | null>(null);
  const [escolhas, setEscolhas] = useState<Escolha[]>([]);
  const [boletos, setBoletos] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function chamar(rota: string, corpo: object) {
    const r = await api(`/deposito/entrada-xml/${rota}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Error(d?.mensagem ?? "Não consegui falar com o sistema. Tente de novo.");
    return d;
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null);
    setConf(null);
    if (arquivo.size > 2_000_000) return setErro("Esse arquivo é grande demais para ser o XML de uma nota.");
    setOcupado(true);
    try {
      const texto = await arquivo.text();
      const d = (await chamar("conferir", { xml: texto })) as Conferencia;
      setXml(texto);
      setConf(d);
      setEscolhas(d.itens.map((i) => ({ produtoId: i.produtoId ?? null, ignorar: false, porEmbalagem: "1", preco: "" })));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui ler esse arquivo.");
    } finally {
      setOcupado(false);
    }
  }

  const mudar = (i: number, parte: Partial<Escolha>) => setEscolhas((l) => l.map((e, j) => (j === i ? { ...e, ...parte } : e)));

  async function confirmar() {
    if (!conf || ocupado) return;
    setErro(null);
    setOcupado(true);
    try {
      const d = await chamar("confirmar", {
        xml,
        lancarBoletos: conf.podeLancarBoletos && boletos,
        itens: escolhas.map((e, i) => ({
          indice: i,
          produtoId: e.produtoId,
          ignorar: e.ignorar,
          unidadesPorEmbalagem: Math.max(1, Math.trunc(Number(e.porEmbalagem) || 1)),
          precoVenda: e.produtoId ? null : numero(e.preco) || null,
        })),
      });
      onLancado(d.mensagem);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui dar a entrada.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal titulo="Entrada pela nota do fornecedor" onFechar={onFechar}>
      <div className="flex flex-col gap-3">
        {!conf && (
          <>
            <p className="text-sm">Escolha o arquivo XML que o fornecedor mandou (vem por e-mail junto com a nota). Você confere tudo antes de dar entrada.</p>
            <input type="file" accept=".xml,text/xml,application/xml" disabled={ocupado} onChange={(e) => escolherArquivo(e.target.files?.[0])} className="block w-full text-sm" />
            {ocupado && <p className={`text-sm ${SUAVE.textoSuave}`}>Lendo a nota…</p>}
          </>
        )}
        {conf && (
          <>
            <p className="text-sm font-semibold">
              {conf.fornecedor ?? "Fornecedor"}{conf.numero ? ` · nota ${conf.numero}` : ""} · {reais(conf.valorTotal)}
            </p>
            {conf.jaImportada && <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>Essa nota já entrou no estoque. Não dá para lançar de novo.</p>}
            <ul className="divide-y divide-black/5 dark:divide-white/5">
              {conf.itens.map((item, i) => {
                const e = escolhas[i];
                if (!e) return null;
                const unidades = item.quantidade * Math.max(1, Math.trunc(Number(e.porEmbalagem) || 1));
                return (
                  <li key={i} className={`space-y-2 py-3 text-sm ${e.ignorar ? "opacity-50" : ""}`}>
                    <p>
                      <span className="font-semibold">{item.nome}</span>
                      <span className={`block text-xs ${SUAVE.textoSuave}`}>
                        {n(item.quantidade)} {item.unidade ?? "un"} × {reais(item.custoUnitario)}{item.codigoBarras ? ` · código ${item.codigoBarras}` : ""}
                      </span>
                    </p>
                    {!e.ignorar && (
                      <>
                        <label className="flex flex-col gap-1 text-xs font-semibold">
                          Produto da loja
                          <select value={e.produtoId ?? ""} onChange={(ev) => mudar(i, { produtoId: ev.target.value ? Number(ev.target.value) : null })} className={campo}>
                            <option value="">Cadastrar como produto novo</option>
                            {conf.produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                          </select>
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {(item.emEmbalagem || e.porEmbalagem !== "1") && (
                            <label className="flex w-40 flex-col gap-1 text-xs font-semibold">
                              Unidades em cada {item.unidade ?? "embalagem"}
                              <input type="number" min={1} max={1000} inputMode="numeric" value={e.porEmbalagem} onChange={(ev) => mudar(i, { porEmbalagem: ev.target.value })} className={campo} />
                            </label>
                          )}
                          {!e.produtoId && (
                            <label className="flex w-32 flex-col gap-1 text-xs font-semibold">
                              Vender por (R$)
                              <input value={e.preco} inputMode="decimal" placeholder="0,00" onChange={(ev) => mudar(i, { preco: ev.target.value })} className={campo} />
                            </label>
                          )}
                        </div>
                        <p className={`text-xs ${SUAVE.textoSuave}`}>
                          Entram {n(unidades)} unidade{unidades === 1 ? "" : "s"}, custo {reais(item.valorTotal / (unidades || 1))} cada.
                          {item.produtoId && e.produtoId === item.produtoId && item.textoSaldo ? ` Hoje tem ${item.textoSaldo}.` : ""}
                          {!item.emEmbalagem && e.porEmbalagem === "1" && (
                            <button type="button" onClick={() => mudar(i, { porEmbalagem: "12" })} className="ml-1 underline">Veio em caixa?</button>
                          )}
                        </p>
                      </>
                    )}
                    <button type="button" onClick={() => mudar(i, { ignorar: !e.ignorar })} className={`text-xs underline ${SUAVE.textoSuave}`}>
                      {e.ignorar ? "Dar entrada neste item" : "Não dar entrada neste item"}
                    </button>
                  </li>
                );
              })}
            </ul>
            {conf.podeLancarBoletos && conf.duplicatas.length > 0 && (
              <label className="flex items-start gap-2 text-sm font-semibold">
                <input type="checkbox" checked={boletos} onChange={(e) => setBoletos(e.target.checked)} className="mt-0.5 h-5 w-5" />
                <span>
                  Lançar {conf.duplicatas.length === 1 ? "o boleto" : `os ${conf.duplicatas.length} boletos`} da nota em Contas a pagar
                  <span className={`block text-xs font-normal ${SUAVE.textoSuave}`}>{conf.duplicatas.map((d) => `${reais(d.valor)} em ${dataBr(d.vencimento)}`).join(" · ")}</span>
                </span>
              </label>
            )}
            <button type="button" onClick={confirmar} disabled={ocupado || conf.jaImportada} className="min-h-12 rounded-2xl bg-emerald-600 px-4 font-semibold text-white disabled:opacity-60">
              {ocupado ? "Dando entrada…" : "Dar entrada no estoque"}
            </button>
            <button type="button" onClick={() => { setConf(null); setXml(""); }} className={`text-sm underline ${SUAVE.textoSuave}`}>Escolher outro arquivo</button>
          </>
        )}
        {erro && <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>{erro}</p>}
      </div>
    </Modal>
  );
}
