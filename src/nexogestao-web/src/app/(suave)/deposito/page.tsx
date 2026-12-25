"use client";

import { useEffect, useState } from "react";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";

interface ItemDoEstoque {
  id: number;
  nome: string;
  codigo?: string | null;
  categoria?: string | null;
  unidade: "un" | "ml" | "g";
  conteudoMl: number;
  estoque: number;
  estoqueMl: number;
  saldo: number;
  estoqueMinimo: number;
  ativo: boolean;
  estoqueBaixo: boolean;
  negativo: boolean;
}

// Litro e kg só na tela: o banco guarda em ml e g (1 L = 1000 ml).
function textoDoSaldo(i: ItemDoEstoque): string {
  const n = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR");
  if (i.unidade === "un") return `${n(i.saldo)} un`;
  const grande = i.unidade === "ml" ? "L" : "kg";
  const total = Math.abs(i.saldo) >= 1000 ? `${n(i.saldo / 1000)} ${grande}` : `${n(i.saldo)} ${i.unidade}`;
  const fechadas = i.conteudoMl > 0 ? ` (${i.estoque} fechad${i.unidade === "ml" ? "as" : "os"}${i.estoqueMl > 0 ? ` + ${n(i.estoqueMl)} ${i.unidade} na aberta` : ""})` : "";
  return total + fechadas;
}

// Depósito: o estoque atual de cada produto, na unidade dele, com o que está no mínimo em destaque.
export default function DepositoPage() {
  const { empresa, api } = useEmpresa();
  const [itens, setItens] = useState<ItemDoEstoque[] | null>(null);
  const [erro, setErro] = useState(false);
  const [busca, setBusca] = useState("");
  const [soBaixo, setSoBaixo] = useState(false);

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    setItens(null);
    setErro(false);
    api("/deposito/estoque")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: ItemDoEstoque[]) => vivo && setItens(d))
      .catch(() => vivo && setErro(true));
    return () => {
      vivo = false;
    };
  }, [empresa?.id]);

  if (!empresa) return null;
  const termo = busca.trim().toLowerCase();
  const visiveis = (itens ?? []).filter(
    (i) => (!soBaixo || i.estoqueBaixo || i.negativo) && (!termo || i.nome.toLowerCase().includes(termo) || (i.codigo ?? "").includes(termo))
  );
  const baixos = (itens ?? []).filter((i) => i.estoqueBaixo || i.negativo).length;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-wide">Depósito</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
        <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>O que tem agora de cada produto. Copão e combo não aparecem aqui: o estoque deles é o dos insumos.</p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar produto ou código"
          aria-label="Buscar produto ou código"
          className="min-h-11 min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-white/5"
        />
        <button type="button" aria-pressed={soBaixo} onClick={() => setSoBaixo((v) => !v)} className={soBaixo ? SUAVE.chipAtivo : SUAVE.chip}>
          Só estoque baixo{itens ? ` (${baixos})` : ""}
        </button>
      </div>

      {erro ? (
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>Não consegui carregar o estoque. Tente de novo daqui a pouco.</p>
      ) : itens === null ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>Carregando…</p>
      ) : visiveis.length === 0 ? (
        <p className={`text-sm ${SUAVE.textoSuave}`}>{soBaixo ? "Nenhum produto no estoque mínimo." : "Nenhum produto encontrado."}</p>
      ) : (
        <ul className={`${SUAVE.cartao} divide-y divide-black/5 dark:divide-white/5`}>
          {visiveis.map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{i.nome}</span>
                {!i.ativo && <span className={`ml-2 text-xs ${SUAVE.textoSuave}`}>inativo</span>}
                <span className={`block text-xs ${SUAVE.textoSuave}`}>{[i.categoria, i.codigo, `unidade: ${i.unidade}`].filter(Boolean).join(" · ")}</span>
              </span>
              <span className={`text-sm font-semibold ${i.negativo ? "text-rose-700 dark:text-rose-300" : i.estoqueBaixo ? "text-amber-700 dark:text-amber-300" : ""}`}>
                {textoDoSaldo(i)}
              </span>
              {(i.estoqueBaixo || i.negativo) && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${i.negativo ? SUAVE.seloErro : "bg-amber-100 text-amber-900 dark:bg-amber-400/20 dark:text-amber-100"}`}>
                  {i.negativo ? "negativo" : `no mínimo (${i.estoqueMinimo})`}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
