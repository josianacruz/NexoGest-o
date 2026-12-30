"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Nav from "../../_components/Nav";
import PageHeader from "../../_components/PageHeader";
import { botaoPrimario, botaoSecundario, botaoTexto, cardStyle, inputStyle } from "../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG, tipoSemResposta } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { iniciarAtualizacao } from "../../../lib/atualizarSozinho";
import { abrirPontoNoMapa, entregaAtrasada, haQuantoTempo, horaCurta, mapaDoMotoboy, mensagemDaEtapaParaOCliente, mostrarTelefone, nomeDaEtapa, quantoLevou, seloDePagamento, type Etapa } from "../../../lib/entregas";
import { criarLinkWhatsApp, criarLinkWhatsAppComTexto } from "../../../lib/whatsapp";
import { separarNomeEslogan } from "../../../lib/modulos";
import EtapasDoPedido from "../../_suave/entregas/EtapasDoPedido";

interface PedidoDeEntrega {
  id: number;
  numero: number;
  nomeCliente: string | null;
  celular?: string | null;
  endereco: string | null;
  observacao?: string | null;
  etapa: Etapa;
  fechada: boolean;
  entregador: string | null;
  codigoEntregador: string | null;
  entregadorId?: number | null;
  telefoneEntregador?: string | null;
  dataAbertura: string;
  preparandoEm?: string | null;
  saiuEm: string | null;
  entregueEm: string | null;
  pagarPorPix: boolean;
  clienteAvisouPix: boolean;
  total: number;
  motoboyAgora?: { latitude: number; longitude: number; em: string } | null;
}

interface Painel {
  naCozinha: PedidoDeEntrega[];
  prontosEsperando?: PedidoDeEntrega[];
  aCaminho: PedidoDeEntrega[];
  entregues: PedidoDeEntrega[];
  motoboys: string[];
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Painel de entregas: os pedidos do site para entregar, separados em "Na cozinha", "A caminho" (quem levou e há
// quanto tempo) e "Entregues hoje". Atualiza sozinho a cada 30 s.
export default function EntregasPage() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [tipoNegocio, setTipoNegocio] = useState<string | null>(null);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [fechando, setFechando] = useState<number | null>(null);
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [aviso, setAviso] = useState<string | null>(null);
  const [aba, setAba] = useState<"andamento" | "falta" | "fechadas">("andamento");
  const [, setAgora] = useState(0); // redesenha o "há quanto tempo"

  const carregar = useCallback(async (id: number) => {
    const t = localStorage.getItem("nexo_token");
    const r = await fetch(`${API_URL}/api/empresas/${id}/entregas`, { headers: { Authorization: `Bearer ${t}` }, cache: "no-store" }).catch(() => null);
    if (!r) return setErro(tipoSemResposta() === "sem-conexao" ? "Sem conexão com a internet. Tentando de novo em instantes." : "Tentando de novo em instantes.");
    if (r.status === 403) return setErro(MODULO_INDISPONIVEL_MSG);
    if (r.ok) {
      setPainel(await r.json());
      setErro(null);
      setAgora(Date.now());
    }
  }, []);

  useEffect(() => {
    (async () => {
      const t = localStorage.getItem("nexo_token");
      if (!t) return router.push("/login");
      const res = await buscarMinhasEmpresas(t);
      if (res.status === 401) return router.push("/login");
      const empresas = await res.json();
      if (!empresas.length) return;
      const e = escolherEmpresa(empresas);
      setEmpresaId(e.id);
      setEmpresaNome(e.nome);
      setComandasHabilitadas(e.comandasHabilitadas ?? true);
      setTipoNegocio(e.tipoNegocio ?? null);
      carregar(e.id);
    })();
  }, [router, carregar]);

  useEffect(() => {
    if (!empresaId) return;
    return iniciarAtualizacao(() => carregar(empresaId), 30_000);
  }, [empresaId, carregar]);

  const recarregar = () => empresaId && carregar(empresaId);

  async function fecharEReceber(p: PedidoDeEntrega) {
    if (!empresaId || fechando) return;
    if (!window.confirm(`Fechar a entrega #${p.numero} e receber ${brl(p.total)} em ${formaPagamento}?`)) return;
    setFechando(p.id);
    setErro(null);
    const r = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas/${p.id}/fechar`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("nexo_token")}` },
      body: JSON.stringify({ formaPagamento, valorRecebido: formaPagamento === "Dinheiro" ? p.total : null }),
    }).catch(() => null);
    setFechando(null);
    if (!r?.ok) return setErro((await r?.json().catch(() => null))?.mensagem ?? "Não foi possível fechar. Tente de novo.");
    setAviso(`Entrega #${p.numero} fechada e recebida.`);
    recarregar();
  }

  function cartao(p: PedidoDeEntrega) {
    const selo = seloDePagamento({ fechada: p.fechada, pagarPorPix: p.pagarPorPix, clienteAvisouPix: p.clienteAvisouPix, total: p.total });
    const atrasado = p.etapa === "Pronto" && entregaAtrasada(p.saiuEm);
    const zapCliente = criarLinkWhatsApp(p.celular);
    const corSelo =
      selo.tipo === "pago"
        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300"
        : selo.tipo === "pix"
          ? "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-300"
          : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300";
    return (
      <div key={p.id} className={`${cardStyle} p-4 space-y-2 ${atrasado ? "!border-red-500 ring-1 ring-red-500" : ""}`}>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-indigo-600 dark:text-indigo-400 font-bold">#{p.numero}</span>
            <span className="text-sm font-semibold">{brl(p.total)}</span>
          </div>
          <p className="text-sm font-medium">{p.nomeCliente ?? "Sem nome"}</p>
          {p.endereco && <p className="text-xs text-black/60 dark:text-white/60">📍 {p.endereco}</p>}
          {p.observacao && <p className="text-xs text-black/60 dark:text-white/60">Obs.: {p.observacao}</p>}
          <p className="text-xs text-black/60 dark:text-white/60">
            Pedido às {horaCurta(p.dataAbertura)} ({haQuantoTempo(p.dataAbertura)})
            {p.etapa === "Pronto" && ` · 🛵 ${p.entregador ?? "motoboy"} · saiu às ${horaCurta(p.saiuEm)} (${haQuantoTempo(p.saiuEm)})`}
            {p.etapa === "AguardandoMotoboy" && " · pronto na bancada, esperando motoboy"}
            {p.etapa === "Entregue" && ` · ✓ ${p.entregador ? `${p.entregador} · ` : ""}saiu ${horaCurta(p.saiuEm)}, chegou ${horaCurta(p.entregueEm)} · ${quantoLevou(p.saiuEm, p.entregueEm) || "entregue"}`}
            {(p.etapa === "Recebido" || p.etapa === "Preparando") && ` · ${nomeDaEtapa(p.etapa, "Entrega")}${p.preparandoEm ? ` ${haQuantoTempo(p.preparandoEm)}` : ""}`}
          </p>
          <p className="flex flex-wrap gap-1.5 pt-1">
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${corSelo}`}>{selo.texto}</span>
            {atrasado && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">⚠️ Atrasado: a caminho {haQuantoTempo(p.saiuEm)}</span>}
            {p.etapa === "Entregue" && !p.fechada && (
              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800 dark:bg-violet-900/40 dark:text-violet-300">Entregue, falta fechar</span>
            )}
          </p>
        </div>
        {p.etapa === "Pronto" &&
          (p.motoboyAgora ? (
            // Onde o motoboy está: o último ponto que o celular dele mandou (só enquanto está a caminho).
            <div className="space-y-1">
              <iframe
                title={`Onde está ${p.entregador ?? "o motoboy"}`}
                src={mapaDoMotoboy(p.motoboyAgora.latitude, p.motoboyAgora.longitude)}
                className="h-44 w-full rounded-lg border border-black/10 dark:border-white/10"
                loading="lazy"
                referrerPolicy="no-referrer"
              />
              <p className="flex flex-wrap items-center gap-2 text-xs text-black/60 dark:text-white/60">
                <span>📍 {p.entregador ?? "Motoboy"} visto {haQuantoTempo(p.motoboyAgora.em)}</span>
                <a href={abrirPontoNoMapa(p.motoboyAgora.latitude, p.motoboyAgora.longitude)} target="_blank" rel="noopener noreferrer" className={botaoTexto}>
                  Abrir no mapa
                </a>
              </p>
            </div>
          ) : (
            <p className="text-xs text-black/50 dark:text-white/50">📍 Sem localização agora. No link da entrega, o motoboy toca em &quot;Mostrar onde estou&quot;.</p>
          ))}
        {p.celular && (
          <p className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-black/60 dark:text-white/60">{mostrarTelefone(p.celular)}</span>
            <a href={`tel:${p.celular.replace(/\D/g, "")}`} className={botaoTexto}>Ligar</a>
            {zapCliente && (
              <a href={zapCliente} target="_blank" rel="noopener noreferrer" className={botaoTexto}>WhatsApp do cliente</a>
            )}
          </p>
        )}
        {zapCliente && !p.fechada && (
          // A cada etapa, a loja avisa o cliente com a mensagem pronta (é só tocar em enviar no WhatsApp).
          <a
            href={criarLinkWhatsAppComTexto(p.celular, mensagemDaEtapaParaOCliente({ numero: p.numero, nomeCliente: p.nomeCliente, loja: separarNomeEslogan(empresaNome).nome, etapa: p.etapa, modo: "Entrega", motoboy: p.entregador, deposito: tipoNegocio === "Comercio" }))!}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white"
          >
            💬 Avisar o cliente: {nomeDaEtapa(p.etapa, "Entrega")}
          </a>
        )}
        {p.etapa === "Entregue" && !p.fechada ? (
          <div className="space-y-2 pt-1">
            <label className="block text-xs font-semibold" htmlFor={`pagamento-${p.id}`}>Como recebeu?</label>
            <select id={`pagamento-${p.id}`} value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} className={`${inputStyle} w-full`}>
              <option value="PIX">PIX</option>
              <option value="Dinheiro">Dinheiro</option>
              <option value="Débito">Débito</option>
              <option value="Crédito">Crédito</option>
            </select>
            <button type="button" disabled={fechando === p.id} onClick={() => fecharEReceber(p)} className={`${botaoPrimario} w-full py-3 text-base`}>
              {fechando === p.id ? "Fechando..." : `Fechar e receber ${brl(p.total)}`}
            </button>
          </div>
        ) : p.etapa !== "Entregue" && empresaId ? (
          <EtapasDoPedido simples empresaId={empresaId} pedido={{ ...p, modo: "Entrega" }} aoMudar={recarregar} />
        ) : null}
      </div>
    );
  }

  function coluna(titulo: string, ajuda: string, lista: PedidoDeEntrega[]) {
    return (
      <section className="space-y-2 min-w-0">
        <h2 className="text-sm font-semibold">
          {titulo} <span className="text-black/50 dark:text-white/50">({lista.length})</span>
        </h2>
        <p className="text-xs text-black/60 dark:text-white/60">{ajuda}</p>
        {lista.length === 0 ? (
          <div className={`${cardStyle} py-4 px-3 text-center text-sm text-black/50 dark:text-white/50`}>Nenhum.</div>
        ) : (
          lista.map(cartao)
        )}
      </section>
    );
  }

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-5xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0">
        <PageHeader
          titulo="Entregas"
          acao={
            // Comandas é do restaurante; no depósito a entrega se resolve aqui mesmo.
            <div className="flex flex-wrap gap-2">
              {tipoNegocio === "Alimentacao" && (
                <Link href="/comandas" className={botaoSecundario}>
                  Voltar para Comandas
                </Link>
              )}
              <Link href="/entregas/relatorio" className={botaoSecundario}>
                📊 Relatório
              </Link>
              <Link href="/pedidos-online" className={botaoSecundario}>
                🌐 Pedidos pelo site
              </Link>
            </div>
          }
        />
        {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}
        {aviso && <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 mb-4">{aviso}</p>}
        {!painel ? (
          <p className="text-sm text-black/60 dark:text-white/60">Carregando...</p>
        ) : (
          <>
            {(() => {
              const faltaFechar = painel.entregues.filter((p) => !p.fechada);
              const fechadasHoje = painel.entregues.filter((p) => p.fechada);
              const emAndamento = painel.naCozinha.length + (painel.prontosEsperando?.length ?? 0) + painel.aCaminho.length;
              const abas = [
                { id: "andamento" as const, rotulo: "Em andamento", total: emAndamento },
                { id: "falta" as const, rotulo: "Falta fechar", total: faltaFechar.length },
                { id: "fechadas" as const, rotulo: "Fechadas hoje", total: fechadasHoje.length },
              ];
              return (
                <>
                  <div className="mb-5 grid grid-cols-3 gap-2" role="tablist" aria-label="Situação das entregas">
                    {abas.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        role="tab"
                        aria-selected={aba === a.id}
                        onClick={() => setAba(a.id)}
                        className={`min-h-12 rounded-2xl px-2 py-2 text-sm font-bold ${aba === a.id ? "bg-violet-600 text-white" : "bg-black/5 text-black/70 dark:bg-white/10 dark:text-white/70"}`}
                      >
                        {a.rotulo} ({a.total})
                      </button>
                    ))}
                  </div>
                  {aba === "andamento" && (
                    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                      {coluna("Na cozinha", "Recebidos e em preparo.", painel.naCozinha)}
                      {coluna("Pronto, esperando motoboy", "Pronto na bancada.", painel.prontosEsperando ?? [])}
                      {coluna("A caminho", "Quem levou e há quanto tempo saiu.", painel.aCaminho)}
                    </div>
                  )}
                  {aba === "falta" &&
                    (faltaFechar.length === 0 ? (
                      <div className={`${cardStyle} py-4 px-3 text-center text-sm text-black/50 dark:text-white/50`}>Nenhuma entrega esperando fechar.</div>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{faltaFechar.map(cartao)}</div>
                    ))}
                  {aba === "fechadas" &&
                    (fechadasHoje.length === 0 ? (
                      <div className={`${cardStyle} py-4 px-3 text-center text-sm text-black/50 dark:text-white/50`}>Nenhuma entrega fechada hoje.</div>
                    ) : (
                      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{fechadasHoje.map(cartao)}</div>
                    ))}
                </>
              );
            })()}
          </>
        )}

      </main>
    </>
  );
}
