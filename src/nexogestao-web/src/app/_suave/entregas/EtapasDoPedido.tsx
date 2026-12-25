"use client";

import { useEffect, useState } from "react";
import { API_URL, textoSemResposta } from "../../../lib/api";
import { copiarTexto } from "../../../lib/copiar";
import { etapasDoModo, linkDoMotoboy, mensagemParaOMotoboy, mostrarTelefone, nomeDaEtapa, proximaEtapa, type Entregador, type Etapa } from "../../../lib/entregas";
import { criarLinkWhatsAppComTexto, normalizarTelefone } from "../../../lib/whatsapp";
import { mascaraTelefone } from "../../../lib/campos";
import type { Modo } from "../../../lib/pedidoOnline";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, botaoTexto } from "../../_components/ui";

export interface PedidoComEtapa {
  id: number;
  numero: number;
  modo?: Modo | null;
  etapa?: Etapa | null;
  entregador?: string | null;
  entregadorId?: number | null;
  telefoneEntregador?: string | null;
  codigoEntregador?: string | null;
}

// Mostra em que etapa está o pedido do site e muda com um toque. O cliente vê a mesma etapa na página do pedido.
// Na entrega, "Saiu para entrega" pede quem vai levar: escolhe um entregador cadastrado (nome e WhatsApp) ou cadastra
// um ali mesmo. O link do motoboy (endereço, valor e botão Entreguei) vai direto para o WhatsApp dele.
export default function EtapasDoPedido({
  empresaId,
  pedido,
  aoMudar,
  aoEntregar,
  simples = false,
}: {
  empresaId: number;
  pedido: PedidoComEtapa;
  aoMudar: () => void;
  simples?: boolean;
  // Chamado quando a loja confirma que recebeu e quer fechar a comanda na hora.
  aoEntregar?: () => void;
}) {
  const etapa: Etapa = pedido.etapa ?? "Recebido";
  const entrega = pedido.modo === "Entrega";
  const [escolhendoMotoboy, setEscolhendoMotoboy] = useState(false);
  const [cadastrando, setCadastrando] = useState(false);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [entregadores, setEntregadores] = useState<Entregador[]>([]);

  const token = () => localStorage.getItem("nexo_token");

  // Ao abrir a escolha, busca a lista atualizada dos entregadores desta loja.
  useEffect(() => {
    if (!escolhendoMotoboy) return;
    fetch(`${API_URL}/api/empresas/${empresaId}/entregas/entregadores`, { headers: { Authorization: `Bearer ${token()}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Entregador[] | null) => {
        if (!d) return;
        setEntregadores(d);
        if (d.length === 0) setCadastrando(true);
      })
      .catch(() => {});
  }, [escolhendoMotoboy, empresaId]);

  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const link = pedido.codigoEntregador ? linkDoMotoboy(origem, pedido.codigoEntregador) : null;
  const mensagem = link ? mensagemParaOMotoboy(pedido.entregador ?? "", pedido.numero, link) : "";
  const whatsappDoMotoboy = link ? criarLinkWhatsAppComTexto(pedido.telefoneEntregador, mensagem) : null;

  async function mudar(nova: Etapa, quem?: { entregadorId: number }) {
    if (nova === "Pronto" && entrega && !quem) {
      setEscolhendoMotoboy(true);
      return;
    }
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/entregas/${pedido.id}/etapa`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ etapa: nova, entregadorId: quem?.entregadorId ?? null }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        setErro(d?.mensagem ?? "Não foi possível mudar a etapa. Tente de novo.");
        return;
      }
      setEscolhendoMotoboy(false);
      setCadastrando(false);
      if (nova === "Pronto" && entrega) setAviso("Pronto! Agora toque em Enviar no WhatsApp.");
      if (nova === "AguardandoMotoboy") setAviso("Pronto na bancada. Quando o motoboy chegar, toque em Saiu para entrega.");
      aoMudar();
      // Entregou não é o mesmo que pagou: pergunta na hora para não acumular comanda aberta.
      if (nova === "Entregue" && entrega) {
        const fecharAgora = window.confirm(
          "Pedido entregue. Recebeu o pagamento?\n\nOK = fechar a comanda agora.\nCancelar = deixar aberta e fechar depois."
        );
        if (fecharAgora) aoEntregar?.();
        else setAviso("Entregue e ainda aberto. Feche a comanda quando receber o pagamento.");
      }
    } catch {
      setErro(textoSemResposta());
    } finally {
      setSalvando(false);
    }
  }

  async function cadastrarESair() {
    if (!nome.trim()) return setErro("Diga o nome do entregador.");
    if (!normalizarTelefone(telefone)) return setErro("Coloque o WhatsApp com DDD, por exemplo (16) 99999-9999.");
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/entregas/entregadores`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ nome, telefone }),
      });
      const d = await res.json().catch(() => null);
      setSalvando(false);
      if (!res.ok) return setErro(d?.mensagem ?? "Não foi possível cadastrar. Tente de novo.");
      setNome("");
      setTelefone("");
      await mudar("Pronto", { entregadorId: d.id });
    } catch {
      setErro(textoSemResposta());
      setSalvando(false);
    }
  }

  async function enviarLink() {
    if (!link) return;
    // Entregador cadastrado: abre a conversa com ele já com a mensagem escrita.
    if (whatsappDoMotoboy) {
      window.open(whatsappDoMotoboy, "_blank", "noopener,noreferrer");
      return;
    }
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

  const proxima = proximaEtapa(etapa, pedido.modo);
  const primeiroNome = (pedido.entregador ?? "").trim().split(/\s+/)[0] || "motoboy";

  return (
    <div className="space-y-2">
      {!simples && <p className={labelStyle}>Etapa que o cliente vê</p>}
      {!simples && <div className="flex flex-wrap gap-1.5">
        {etapasDoModo(pedido.modo).map((e) => (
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
      </div>}
      {proxima && !escolhendoMotoboy && (
        <button type="button" disabled={salvando} onClick={() => mudar(proxima)} className={`${botaoPrimario} ${simples ? "w-full py-3 text-base" : ""}`}>
          {salvando ? "Salvando..." : `Marcar "${nomeDaEtapa(proxima, pedido.modo)}"`}
        </button>
      )}

      {escolhendoMotoboy && (
        <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-600 p-3">
          <p className={labelStyle}>Quem vai levar?</p>
          {entregadores.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {entregadores.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={salvando}
                  onClick={() => mudar("Pronto", { entregadorId: m.id })}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-600 px-3 py-2.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <span className="font-semibold">🛵 {m.nome}</span>
                  <span className="text-xs text-black/50 dark:text-white/50">{mostrarTelefone(m.telefone)}</span>
                </button>
              ))}
            </div>
          )}

          {cadastrando ? (
            <div className="space-y-2 rounded-lg bg-slate-50 dark:bg-slate-900/50 p-3">
              <p className="text-sm font-medium">Cadastrar entregador</p>
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor={`nome-entregador-${pedido.id}`}>
                  Nome
                </label>
                <input
                  id={`nome-entregador-${pedido.id}`}
                  value={nome}
                  onChange={(e) => setNome(e.target.value.slice(0, 60))}
                  placeholder="Ex: Mariana"
                  className={`${inputStyle} w-full`}
                  autoComplete="off"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor={`tel-entregador-${pedido.id}`}>
                  WhatsApp com DDD
                </label>
                <input
                  id={`tel-entregador-${pedido.id}`}
                  value={telefone}
                  onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                  placeholder="(16) 99999-9999"
                  inputMode="tel"
                  type="tel"
                  className={`${inputStyle} w-full`}
                  autoComplete="off"
                />
              </div>
              <p className="text-xs text-black/60 dark:text-white/60">Fica guardado só na sua loja. Da próxima vez é só tocar no nome.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={salvando} onClick={cadastrarESair} className={botaoPrimario}>
                  {salvando ? "Salvando..." : "Salvar e sair para entrega"}
                </button>
                {entregadores.length > 0 && (
                  <button type="button" onClick={() => setCadastrando(false)} className={botaoTexto}>
                    Voltar
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setCadastrando(true)} className={botaoSecundario}>
              + Cadastrar entregador
            </button>
          )}

          <p className="text-xs text-black/60 dark:text-white/60">
            O motoboy recebe no WhatsApp um link com o endereço, o valor e o botão Entreguei. Não precisa de senha.
          </p>
          <button
            type="button"
            onClick={() => {
              setEscolhendoMotoboy(false);
              setCadastrando(false);
            }}
            className={botaoTexto}
          >
            Cancelar
          </button>
        </div>
      )}

      {entrega && etapa === "Pronto" && link && !escolhendoMotoboy && (
        <div className="space-y-2 rounded-lg border border-slate-200 dark:border-slate-600 p-3">
          <p className="text-sm">
            🛵 Com <strong>{pedido.entregador}</strong>
            {pedido.telefoneEntregador && <span className="text-black/50 dark:text-white/50"> · {mostrarTelefone(pedido.telefoneEntregador)}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={enviarLink} className={botaoPrimario}>
              {whatsappDoMotoboy ? `Enviar no WhatsApp de ${primeiroNome}` : "Enviar link ao motoboy"}
            </button>
            <button type="button" onClick={copiar} className={botaoSecundario}>
              Copiar link
            </button>
            <button type="button" onClick={() => setEscolhendoMotoboy(true)} className={botaoTexto}>
              Trocar motoboy
            </button>
          </div>
          {!pedido.telefoneEntregador && (
            <p className="text-xs text-black/60 dark:text-white/60">
              Toque em Trocar motoboy e cadastre o WhatsApp dele para o link ir direto para a conversa.
            </p>
          )}
          <p className="text-xs text-black/60 dark:text-white/60">Quando ele tocar em Entreguei, o pedido muda para Entregue sozinho.</p>
        </div>
      )}

      {aviso && <p className="text-xs text-emerald-700 dark:text-emerald-400 break-all">{aviso}</p>}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  );
}
