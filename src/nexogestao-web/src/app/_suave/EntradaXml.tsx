"use client";

import { useState } from "react";
import { API_URL } from "../../lib/api";
import { botaoPrimario, botaoSecundario, cardStyle, inputStyle } from "../_components/ui";

type Item = {
  nome: string; codigoBarras?: string | null; ncm?: string | null;
  quantidade: number; custoUnitario: number; novo: boolean;
  estoqueAtual?: number | null; precoAtual?: number | null;
};
type Conferencia = {
  chave: string; fornecedor?: string | null; numero?: string | null;
  valorTotal: number; jaImportada: boolean; itens: Item[];
};

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Entrada pelo XML da nota do fornecedor: escolhe o arquivo, confere item a item
// (preço de venda editável nos produtos novos) e só então confirma a entrada.
export default function EntradaXml({ empresaId, aoImportar }: { empresaId: number | null; aoImportar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [xml, setXml] = useState("");
  const [conf, setConf] = useState<Conferencia | null>(null);
  const [precos, setPrecos] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function chamar(rota: string, corpo: object) {
    const token = localStorage.getItem("nexo_token");
    const res = await fetch(`${API_URL}/api/empresas/${empresaId}/produtos/entrada-xml/${rota}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(corpo),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.mensagem ?? "Não consegui falar com o sistema. Tente de novo.");
    return data;
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setErro(null); setAviso(null); setConf(null); setOcupado(true);
    try {
      const texto = await arquivo.text();
      setXml(texto);
      const data = (await chamar("conferir", { xml: texto })) as Conferencia;
      setConf(data);
      setPrecos(data.itens.map((i) => String(i.precoAtual ?? i.custoUnitario).replace(".", ",")));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui ler esse arquivo.");
    } finally { setOcupado(false); }
  }

  async function confirmar() {
    setErro(null); setOcupado(true);
    try {
      const data = await chamar("confirmar", {
        xml,
        precosVenda: precos.map((p) => Number(p.replace(",", ".")) || null),
      });
      setAviso(data.mensagem);
      setConf(null); setXml("");
      aoImportar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui dar a entrada.");
    } finally { setOcupado(false); }
  }

  if (!aberto) {
    return (
      <button onClick={() => setAberto(true)} className={botaoSecundario}>
        📄 Entrada pela nota (XML)
      </button>
    );
  }

  return (
    <div className={`${cardStyle} w-full p-4 mb-4`}>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <strong>Entrada pela nota do fornecedor</strong>
        <button onClick={() => setAberto(false)} className={botaoSecundario}>Fechar</button>
      </div>
      <p className="text-sm mt-1">Escolha o arquivo XML que o fornecedor mandou. Você confere tudo antes de confirmar.</p>
      <input type="file" accept=".xml,text/xml" disabled={ocupado || !empresaId}
        onChange={(e) => escolherArquivo(e.target.files?.[0])} className="mt-3 block w-full text-sm" />
      {erro && <p className="text-sm mt-3 text-rose-700 dark:text-rose-300">{erro}</p>}
      {aviso && <p className="text-sm mt-3 text-emerald-700 dark:text-emerald-300">{aviso}</p>}
      {conf && (
        <div className="mt-4">
          <p className="text-sm">
            {conf.fornecedor ?? "Fornecedor"} {conf.numero ? `· nota ${conf.numero}` : ""} · {reais(conf.valorTotal)}
          </p>
          {conf.jaImportada && (
            <p className="text-sm mt-2 text-amber-700 dark:text-amber-300">
              Essa nota já foi dada entrada. Confirmar de novo não vai dobrar o estoque.
            </p>
          )}
          <div className="mt-3 space-y-2">
            {conf.itens.map((item, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm border-b border-slate-100 dark:border-slate-700 pb-2">
                <span className="flex-1 min-w-40">
                  {item.nome}
                  <span className="block text-xs opacity-70">
                    {item.novo ? "Produto novo" : `Já existe · estoque ${item.estoqueAtual ?? 0}`}
                    {item.codigoBarras ? ` · código ${item.codigoBarras}` : ""}
                    {item.ncm ? ` · NCM ${item.ncm}` : ""}
                  </span>
                </span>
                <span>{item.quantidade} × {reais(item.custoUnitario)}</span>
                {item.novo && (
                  <label className="flex items-center gap-1">
                    Vender por
                    <input value={precos[i] ?? ""} inputMode="decimal" aria-label={`Preço de venda de ${item.nome}`}
                      onChange={(e) => setPrecos(precos.map((p, j) => (j === i ? e.target.value : p)))}
                      className={`${inputStyle} w-24`} />
                  </label>
                )}
              </div>
            ))}
          </div>
          <button onClick={confirmar} disabled={ocupado || conf.jaImportada} className={`${botaoPrimario} mt-4 w-full sm:w-auto`}>
            {ocupado ? "Dando entrada..." : "Confirmar entrada no estoque"}
          </button>
        </div>
      )}
    </div>
  );
}
