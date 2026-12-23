"use client";

import { useEffect, useState } from "react";
import { API_URL, textoSemResposta } from "../../../lib/api";
import { copiarTexto } from "../../../lib/copiar";
import { ORDEM_DAS_ETAPAS, linkDoMotoboy, mensagemParaOMotoboy, nomeDaEtapa, proximaEtapa, type Etapa } from "../../../lib/entregas";
import type { Modo } from "../../../lib/pedidoOnline";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, botaoTexto } from "../../_components/ui";

export interface PedidoComEtapa {
  id: number;
  numero: number;
  modo?: Modo | null;
  etapa?: Etapa | null;
  entregador?: string | null;
  codigoEntregador?: string | null;
}

// Mostra em que etapa está o pedido do site e muda com um toque. O cliente vê a mesma etapa na página do pedido.
// Na entrega, "Saiu para entrega" pede quem vai levar e gera o link do motoboy (endereço, valor e botão Entreguei).
export default function EtapasDoPedido({
  empresaId,
  pedido,
  motoboys: motoboysRecebidos,
  aoMudar,
}: {
  empresaId: number;
  pedido: PedidoComEtapa;
  motoboys?: string[];
  aoMudar: () => void;
}) {
  const etapa: Etapa = pedido.etapa ?? "Recebido";
  const entrega = pedido.modo === "Entrega";
  const [escolhendoMotoboy, setEscolhendoMotoboy] = useState(false);
  const [nome, setNome] = useState(pedido.entregador ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [motoboysLidos, setMotoboysLidos] = useState<string[]>([]);
  const motoboys = motoboysRecebidos ?? motoboysLidos;

  // Em Comandas a lista de motoboys não vem junto: busca os nomes já usados quando abre a escolha.
  useEffect(() => {
    if (!escolhendoMotoboy || motoboysRecebidos) return;
    const token = localStorage.getItem("nexo_token");
    fetch(`${API_URL}/api/empresas/${empresaId}/entregas`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.motoboys && setMotoboysLidos(d.motoboys))
      .catch(() => {});
  }, [escolhendoMotoboy, motoboysRecebidos, empresaId]);
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const link = pedido.codigoEntregador ? linkDoMotoboy(origem, pedido.codigoEntregador) : null;
  const mensagem = link ? mensagemParaOMotoboy(pedido.entregador ?? "", pedido.numero, link) : "";

  async function mudar(nova: Etapa, entregador?: string) {
    if (nova === "Pronto" && entrega && entregador === undefined) {
      setEscolhendoMotoboy(true);
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const token = localStorage.getItem("nexo_token");
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/entregas/${pedido.id}/etapa`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ etapa: nova, entregador: entregador ?? null }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setErro(d?.mensagem ?? "Não foi possível mudar a etapa. Tente de novo.");
        return;
      }
      setEscolhendoMotoboy(false);
      if (nova === "Pronto" && entrega) setAviso("Pronto! Agora mande o link para o motoboy.");
      aoMudar();
    } catch {
      setErro(textoSemResposta());
    } finally {
      setSalvando(false);
    }
  }

  async function enviarLink() {
    if (!link) return;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `Entrega do pedido nº ${pedido.numero}`, text: mensagem });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem)}`, "_blank", "noopener,noreferrer");
  }

  async function copiar() {
    if (!link) return;
    setAviso((await copiarTexto(link)) ? "Link copiado. Cole na conversa com o motoboy." : `Não deu para copiar. Toque e segure no link: ${link}`);
  }

  const proxima = proximaEtapa(etapa);

  return (
    <div className="space-y-2">
      <p className={labelStyle}>Etapa que o cliente vê</p>
      <div className="flex flex-wrap gap-1.5">
        {ORDEM_DAS_ETAPAS.map((e) => (
          <button
            key={e}
            type="button"
            disabled={salvando}
            onClick={() => e !== etapa && mudar(e)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              e === etapa
                ? "bg-emerald-600 text-white"
                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600"
            }`}
            aria-pressed={e === etapa}
          >
            {nomeDaEtapa(e, pedido.modo)}
          </button>
        ))}
      </div>
      {proxima && !escolhendoMotoboy && (
        <button type="button" disabled={salvando} onClick={() => mudar(proxima)} className={botaoPrimario}>
          {salvando ? "Salvando..." : `Marcar "${nomeDaEtapa(proxima, pedido.modo)}"`}
        </button>
      )}

      {escolhendoMotoboy && (
        <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-600 p-3">
          <label className={labelStyle} htmlFor={`motoboy-${pedido.id}`}>
            Quem vai levar?
          </label>
          <input
            id={`motoboy-${pedido.id}`}
            value={nome}
            onChange={(e) => setNome(e.target.value.slice(0, 60))}
            placeholder="Nome do motoboy"
            className={`${inputStyle} w-full`}
            list={`motoboys-${pedido.id}`}
            autoFocus
          />
          {motoboys.length > 0 && (
            <>
              <datalist id={`motoboys-${pedido.id}`}>
                {motoboys.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <div className="flex flex-wrap gap-1.5">
                {motoboys.map((m) => (
                  <button key={m} type="button" onClick={() => setNome(m)} className="rounded-full border border-slate-200 dark:border-slate-600 px-3 py-1 text-xs">
                    {m}
                  </button>
                ))}
              </div>
            </>
          )}
          <p className="text-xs text-black/60 dark:text-white/60">
            O motoboy recebe um link com o endereço, o valor e o botão Entreguei. Não precisa de senha.
          </p>
          <div className="flex gap-2">
            <button type="button" disabled={salvando || !nome.trim()} onClick={() => mudar("Pronto", nome)} className={botaoPrimario}>
              {salvando ? "Salvando..." : "Saiu para entrega"}
            </button>
            <button type="button" onClick={() => setEscolhendoMotoboy(false)} className={botaoTexto}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {entrega && etapa === "Pronto" && link && (
        <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-600 p-3">
          <p className="text-sm">
            🛵 Com <strong>{pedido.entregador}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={enviarLink} className={botaoPrimario}>
              Enviar link ao motoboy
            </button>
            <button type="button" onClick={copiar} className={botaoSecundario}>
              Copiar link
            </button>
            <button type="button" onClick={() => setEscolhendoMotoboy(true)} className={botaoTexto}>
              Trocar motoboy
            </button>
          </div>
          <p className="text-xs text-black/60 dark:text-white/60">Quando ele tocar em Entreguei, o pedido muda para Entregue sozinho.</p>
        </div>
      )}

      {aviso && <p className="text-xs text-emerald-700 dark:text-emerald-400 break-all">{aviso}</p>}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  );
}
