"use client";

import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";
import { iniciarAtualizacao } from "../../../lib/atualizarSozinho";
import { haQuantoTempo } from "../../../lib/entregas";

interface PedidoDaCozinha {
  id: number;
  numero: number;
  dataAbertura: string;
  modo: string | number | null;
  mesa: string | null;
  observacao: string | null;
  itens: { nome: string; quantidade: number }[];
}

// Tela da cozinha: só os pedidos pra preparar — número, hora, itens e observação, com um botão
// grande "Pronto". Sem preço, sem cliente, sem endereço e sem caixa. Atualiza sozinha a cada 15 s,
// pra ficar aberta num tablet ou tela grande na parede.
export default function CozinhaPage() {
  const { empresa, api } = useEmpresa();
  const [pedidos, setPedidos] = useState<PedidoDaCozinha[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [marcando, setMarcando] = useState<number | null>(null);
  const [, setAgora] = useState(0);

  const carregar = useCallback(async () => {
    try {
      const r = await api("/entregas/cozinha");
      if (!r.ok) {
        setErro("Não consegui carregar os pedidos. Tente de novo em alguns segundos.");
        return;
      }
      setPedidos(await r.json());
      setErro(null);
    } catch {
      setErro("Não consegui carregar os pedidos. Tente de novo em alguns segundos.");
    }
  }, [api]);

  useEffect(() => {
    if (!empresa) return;
    carregar();
    return iniciarAtualizacao(() => {
      carregar();
      setAgora((n) => n + 1); // redesenha o "há quanto tempo"
    }, 15_000);
  }, [empresa?.id, carregar]);

  async function pronto(id: number) {
    setMarcando(id);
    try {
      const r = await api(`/entregas/cozinha/${id}/pronto`, { method: "PUT" });
      if (!r.ok) setErro("Não consegui marcar como pronto. Tente de novo.");
      await carregar();
    } catch {
      setErro("Não consegui marcar como pronto. Tente de novo.");
    } finally {
      setMarcando(null);
    }
  }

  const destino = (p: PedidoDaCozinha) =>
    p.modo === "Entrega" || p.modo === 2 ? "🛵 Entrega" : p.mesa ? `Mesa ${p.mesa}` : "Retirada";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">🍳 Cozinha</h1>
      <p className={`mt-1 ${SUAVE.textoSuave}`}>Pedidos pra preparar, do mais antigo pro mais novo.</p>
      {erro && <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">{erro}</p>}
      {pedidos === null && !erro && <p className={`mt-6 ${SUAVE.textoSuave}`}>Carregando...</p>}
      {pedidos !== null && pedidos.length === 0 && (
        <p className="mt-6 rounded-3xl border border-dashed p-8 text-center text-lg">Nenhum pedido pra preparar agora. 🎉</p>
      )}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {(pedidos ?? []).map((p) => (
          <section key={p.id} className={`rounded-3xl border p-5 ${SUAVE.cartao}`}>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-extrabold">#{p.numero}</span>
              <span className="font-bold text-amber-600">{haQuantoTempo(p.dataAbertura)}</span>
            </div>
            <p className={`mt-1 font-semibold ${SUAVE.textoSuave}`}>{destino(p)}</p>
            <ul className="mt-3 space-y-1 text-lg">
              {p.itens.map((i, indice) => (
                <li key={indice}>
                  <strong>{i.quantidade}×</strong> {i.nome}
                </li>
              ))}
            </ul>
            {p.observacao && <p className="mt-3 font-bold text-red-600">Obs.: {p.observacao}</p>}
            <button
              type="button"
              disabled={marcando === p.id}
              onClick={() => pronto(p.id)}
              className="mt-4 w-full rounded-2xl bg-green-600 px-4 py-4 text-xl font-extrabold text-white disabled:opacity-50"
            >
              {marcando === p.id ? "Marcando..." : "Pronto"}
            </button>
          </section>
        ))}
      </div>
    </main>
  );
}
