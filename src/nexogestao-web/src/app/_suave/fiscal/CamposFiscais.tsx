"use client";

import { useEffect, useState } from "react";
import { botaoTexto, inputStyle } from "../../_components/ui";
import { buscarClassTrib, buscarNcm, formatarNcm, lerNcm, textoDaReducao, type ClassTribItem, type NcmAchado, type NcmDetalhe } from "../../../lib/reformaTributaria";

// Embaixo do campo NCM: mostra o que o código é na tabela oficial (ou que não existe / venceu) e deixa buscar pelo
// nome do produto. Quem escolhe é a dona ou o contador; o sistema só sugere.
export function AjudaDoNcm({ ncm, nomeDoProduto, aoEscolher }: { ncm: string; nomeDoProduto: string; aoEscolher: (codigo: string) => void }) {
  const [detalhe, setDetalhe] = useState<NcmDetalhe | null>(null);
  const [busca, setBusca] = useState("");
  const [achados, setAchados] = useState<NcmAchado[] | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [tabelaCarregada, setTabelaCarregada] = useState(true);

  useEffect(() => {
    const d = ncm.replace(/\D/g, "");
    if (d.length !== 8) {
      setDetalhe(null);
      return;
    }
    let vivo = true;
    lerNcm(d)
      .then((r) => vivo && setDetalhe(r))
      .catch(() => vivo && setDetalhe(null));
    return () => {
      vivo = false;
    };
  }, [ncm]);

  async function procurar(texto: string) {
    if (texto.trim().length < 2) return;
    setCarregando(true);
    try {
      const r = await buscarNcm(texto);
      setTabelaCarregada(r.carregada);
      setAchados(r.itens);
    } catch {
      setAchados([]);
    } finally {
      setCarregando(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      {detalhe && detalhe.carregada && (
        detalhe.existe ? (
          <span className={`text-xs ${detalhe.vigente ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
            {detalhe.vigente ? "Tabela oficial: " : "Esse NCM não vale mais. Era: "}
            {detalhe.descricaoItem}
          </span>
        ) : (
          <span className="text-xs text-rose-700 dark:text-rose-300">Esse NCM não existe na tabela oficial. Confira ou busque pelo nome.</span>
        )
      )}
      <div className="flex gap-2">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void procurar(busca || nomeDoProduto);
            }
          }}
          placeholder="Buscar NCM pelo nome (ex.: cerveja)"
          aria-label="Buscar NCM pelo nome"
          className={`${inputStyle} flex-1`}
        />
        <button type="button" className={botaoTexto} onClick={() => void procurar(busca || nomeDoProduto)} disabled={carregando}>
          {carregando ? "Buscando..." : "Buscar"}
        </button>
      </div>
      {achados && (
        achados.length === 0 ? (
          <span className="text-xs text-slate-600 dark:text-slate-300">
            {tabelaCarregada ? "Não achei pelo nome. Tente outra palavra ou copie da nota de compra." : "A tabela oficial do NCM ainda está sendo carregada. Tente de novo mais tarde."}
          </span>
        ) : (
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
            {achados.map((n) => (
              <li key={n.codigo}>
                <button
                  type="button"
                  onClick={() => {
                    aoEscolher(n.codigo);
                    setAchados(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:border-violet-400 dark:border-slate-600"
                >
                  <span className="font-mono font-semibold">{n.formatado}</span> {n.descricaoItem}
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">{n.descricao}</span>
                </button>
              </li>
            ))}
            <li className="text-[11px] text-slate-500 dark:text-slate-400">É uma sugestão pela tabela oficial. O contador confirma.</li>
          </ul>
        )
      )}
    </div>
  );
}

// Busca na tabela oficial de cClassTrib. Ao escolher, o CST vem junto (são os 3 primeiros números).
export function EscolherClassTrib({ valor, aoEscolher, rotulo = "Escolher na lista oficial" }: { valor: string; aoEscolher: (c: ClassTribItem | null) => void; rotulo?: string }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [itens, setItens] = useState<ClassTribItem[]>([]);
  const [escolhido, setEscolhido] = useState<ClassTribItem | null>(null);

  useEffect(() => {
    if (!aberto) return;
    let vivo = true;
    const t = setTimeout(() => {
      buscarClassTrib(busca)
        .then((r) => vivo && setItens(r))
        .catch(() => vivo && setItens([]));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [busca, aberto]);

  useEffect(() => {
    const d = valor.replace(/\D/g, "");
    if (d.length !== 6) {
      setEscolhido(null);
      return;
    }
    let vivo = true;
    buscarClassTrib(d)
      .then((r) => vivo && setEscolhido(r.find((c) => c.codigo === d) ?? null))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [valor]);

  return (
    <div className="flex flex-col gap-1.5">
      {escolhido && (
        <span className="text-xs text-slate-700 dark:text-slate-200">
          {escolhido.codigo}: {escolhido.nome} (CST {escolhido.cst}, {textoDaReducao(escolhido)})
        </span>
      )}
      {valor.replace(/\D/g, "").length === 6 && !escolhido && (
        <span className="text-xs text-rose-700 dark:text-rose-300">Esse cClassTrib não está na tabela oficial.</span>
      )}
      <button type="button" className={`${botaoTexto} self-start`} onClick={() => setAberto((a) => !a)}>
        {aberto ? "Fechar a lista" : rotulo}
      </button>
      {aberto && (
        <div className="flex flex-col gap-1.5">
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Procure: integral, cesta básica, restaurante..."
            aria-label="Procurar classificação tributária"
            className={inputStyle}
          />
          <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
            {itens.map((c) => (
              <li key={c.codigo}>
                <button
                  type="button"
                  onClick={() => {
                    aoEscolher(c);
                    setAberto(false);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:border-violet-400 dark:border-slate-600"
                >
                  <span className="font-mono font-semibold">{c.codigo}</span> {c.nome}
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    CST {c.cst} ({c.cstNome}), {textoDaReducao(c)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Loja comum que revende com imposto normal costuma usar 000001. O contador da loja confirma.
          </span>
        </div>
      )}
    </div>
  );
}

export { formatarNcm };
