"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import Folha from "../../../_suave/Folha";
import { SUAVE, brl } from "../../../_suave/tokens";
import ResumoDoCaixa, { ListasDoCaixa, SeloDiferenca, periodo } from "../../../_suave/caixa/ResumoDoCaixa";
import type { DetalheDoCaixa, LinhaDoHistorico } from "../../../../lib/caixa";

// Histórico de caixas: cada abertura e fechamento, com o total vendido e se o dinheiro bateu.
export default function HistoricoDoCaixaPage() {
  const { empresa, api } = useEmpresa();
  const [lista, setLista] = useState<LinhaDoHistorico[] | null>(null);
  const [aberto, setAberto] = useState<DetalheDoCaixa | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!empresa) return;
    api("/caixa/historico")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setLista)
      .catch(() => setErro("Não consegui carregar o histórico. Tente de novo em alguns segundos."));
  }, [empresa?.id]);

  async function ver(id: number) {
    try {
      const r = await api(`/caixa/${id}`);
      if (r.ok) setAberto(await r.json());
    } catch {
      setErro("Não consegui abrir esse caixa.");
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Histórico de caixas</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>Os últimos 60 caixas abertos.</p>
        </div>
        <Link href="/caixa" className={`${SUAVE.botaoSecundario} !py-2`}>
          ← Caixa
        </Link>
      </div>
      {erro && (
        <p className={`${SUAVE.selo} ${SUAVE.seloErro} mb-3`} role="alert">
          {erro}
        </p>
      )}
      {lista === null && !erro && <p className={SUAVE.textoSuave}>Carregando…</p>}
      {lista?.length === 0 && <p className={`py-8 text-center text-sm ${SUAVE.textoSuave}`}>Nenhum caixa aberto ainda.</p>}
      <ul data-ajuda="historico-lista" className="grid gap-3">
        {lista?.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => ver(c.id)} className={`${SUAVE.cartaoClicavel} w-full p-4 text-left`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold">{periodo(c.abertoEm, c.fechadoEm)}</p>
                  <p className={`text-xs ${SUAVE.textoFraco}`}>
                    {c.quantidadeVendas} {c.quantidadeVendas === 1 ? "venda" : "vendas"} · recebido {brl(c.totalRecebido)}
                  </p>
                </div>
                <p className="shrink-0 text-lg font-bold tabular-nums">{brl(c.totalVendas)}</p>
              </div>
              <p className="mt-2">{c.aberto ? <span className={`${SUAVE.selo} ${SUAVE.seloOk}`}>Aberto agora</span> : <SeloDiferenca diferenca={c.diferenca} />}</p>
            </button>
          </li>
        ))}
      </ul>
      {aberto && (
        <Folha titulo={aberto.aberto ? "Caixa aberto" : "Caixa fechado"} subtitulo={periodo(aberto.abertoEm, aberto.fechadoEm)} aoFechar={() => setAberto(null)}>
          <div className="grid gap-3">
            {(aberto.observacaoAbertura || aberto.observacaoFechamento) && (
              <p className={`text-sm ${SUAVE.textoSuave}`}>
                {aberto.observacaoAbertura && <>Na abertura: “{aberto.observacaoAbertura}”. </>}
                {aberto.observacaoFechamento && <>No fechamento: “{aberto.observacaoFechamento}”.</>}
              </p>
            )}
            <ResumoDoCaixa caixa={aberto} />
            <ListasDoCaixa caixa={aberto} />
          </div>
        </Folha>
      )}
    </main>
  );
}
