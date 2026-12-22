"use client";

import { useEffect, useState } from "react";
import Modal from "./Modal";
import { inputStyle, labelStyle, botaoPrimario, botaoTexto } from "./ui";
import { API_URL, textoDoErro } from "../../lib/api";
import { buscarSugestaoDeNome } from "../../lib/codigoBarras";
import { filtrarNomeDeItem } from "../../lib/campos";

export interface ProdutoCriado {
  id: number;
  nome: string;
  preco: number;
  codigoBarras: string;
}

// Código lido que ainda não existe: abre já com o código preenchido, a pessoa só completa nome e preço.
// Quando o código é de mercado, tenta sugerir o nome pela base pública Open Food Facts (só sugestão, ela confirma).
export default function CadastroRapidoPorCodigo({
  empresaId,
  codigo,
  textoDoBotao = "Cadastrar",
  onFechar,
  onCriado,
}: {
  empresaId: number;
  codigo: string;
  textoDoBotao?: string;
  onFechar: () => void;
  onCriado: (p: ProdutoCriado) => void;
}) {
  const [nome, setNome] = useState("");
  const [preco, setPreco] = useState("");
  const [categoria, setCategoria] = useState("");
  const [estoque, setEstoque] = useState("");
  const [sugestao, setSugestao] = useState<string | null>(null);
  const [buscandoSugestao, setBuscandoSugestao] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let vivo = true;
    buscarSugestaoDeNome(codigo).then((s) => {
      if (!vivo) return;
      setSugestao(s);
      setBuscandoSugestao(false);
    });
    return () => {
      vivo = false;
    };
  }, [codigo]);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando) return;
    const token = localStorage.getItem("nexo_token");
    if (!token) return;
    const valor = Number(preco.replace(",", "."));
    if (!nome.trim()) return setErro("Escreva o nome do produto.");
    if (!preco.trim() || !Number.isFinite(valor) || valor < 0) return setErro("Escreva o preço de venda.");
    setErro(null);
    setSalvando(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/produtos`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          nome: nome.trim(),
          categoria: categoria.trim() || null,
          preco: valor,
          custo: 0,
          estoque: Math.max(0, Math.trunc(Number(estoque || "0")) || 0),
          estoqueMinimo: 0,
          codigoBarras: codigo,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErro(
          res.status === 403
            ? "Para cadastrar produto aqui, o módulo Produtos precisa estar ligado na empresa."
            : data?.mensagem ?? "Não foi possível cadastrar o produto.",
        );
        return;
      }
      onCriado({ id: data.id, nome: data.nome, preco: Number(data.preco ?? valor), codigoBarras: data.codigoBarras ?? codigo });
    } catch (ex) {
      setErro(textoDoErro(ex, "Sem conexão com o servidor. O que você digitou continua aqui; tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal titulo="Produto novo" onFechar={onFechar}>
      <form onSubmit={salvar} className="flex flex-col gap-3">
        <div className="rounded-2xl bg-slate-100 px-4 py-3 text-sm dark:bg-slate-700/60">
          <span className="text-slate-600 dark:text-slate-300">Código lido: </span>
          <span className="font-mono font-semibold tracking-wide">{codigo}</span>
        </div>

        <div className="flex flex-col gap-1">
          <label className={labelStyle} htmlFor="cad-rapido-nome">Nome do produto</label>
          <input id="cad-rapido-nome" value={nome} onChange={(e) => setNome(filtrarNomeDeItem(e.target.value))} maxLength={120} autoFocus className={inputStyle} />
          {buscandoSugestao ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">Procurando o nome desse código…</p>
          ) : (
            sugestao &&
            nome !== sugestao && (
              <button type="button" onClick={() => setNome(sugestao)} className={`${botaoTexto} justify-start text-left`}>
                Usar &ldquo;{sugestao}&rdquo;
              </button>
            )
          )}
        </div>

        <div className="flex gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label className={labelStyle} htmlFor="cad-rapido-preco">Preço de venda (R$)</label>
            <input
              id="cad-rapido-preco"
              type="text"
              inputMode="decimal"
              value={preco}
              onChange={(e) => setPreco(e.target.value)}
              placeholder="0,00"
              className={`${inputStyle} w-full`}
            />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label className={labelStyle} htmlFor="cad-rapido-estoque">Quantos tem</label>
            <input
              id="cad-rapido-estoque"
              type="number"
              inputMode="numeric"
              min="0"
              value={estoque}
              onChange={(e) => setEstoque(e.target.value)}
              className={`${inputStyle} w-full`}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className={labelStyle} htmlFor="cad-rapido-categoria">Categoria (opcional)</label>
          <input id="cad-rapido-categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Ex.: Bebidas" className={inputStyle} />
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400">Custo, foto e o resto você completa depois em Produtos.</p>
        {erro && <p className="text-sm text-red-600">{erro}</p>}
        <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onFechar} className="h-11 rounded-2xl px-4 text-sm hover:bg-black/5 dark:hover:bg-white/10">
            Cancelar
          </button>
          <button type="submit" disabled={salvando} className={`${botaoPrimario} w-full sm:w-auto`}>
            {salvando ? "Salvando..." : textoDoBotao}
          </button>
        </div>
      </form>
    </Modal>
  );
}
