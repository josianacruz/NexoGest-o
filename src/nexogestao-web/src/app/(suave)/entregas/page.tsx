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
import { entregaAtrasada, haQuantoTempo, horaCurta, mostrarTelefone, nomeDaEtapa, quantoLevou, seloDePagamento, type Entregador, type Etapa } from "../../../lib/entregas";
import { criarLinkWhatsApp } from "../../../lib/whatsapp";
import EtapasDoPedido from "../../_suave/entregas/EtapasDoPedido";
import { mascaraTelefone } from "../../../lib/campos";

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
}

interface Painel {
  naCozinha: PedidoDeEntrega[];
  prontosEsperando?: PedidoDeEntrega[];
  aCaminho: PedidoDeEntrega[];
  entregues: PedidoDeEntrega[];
  motoboys: string[];
  entregadores?: Entregador[];
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

// Painel de entregas: os pedidos do site para entregar, separados em "Na cozinha", "A caminho" (quem levou e há
// quanto tempo) e "Entregues hoje". Atualiza sozinho a cada 30 s.
export default function EntregasPage() {
  const router = useRouter();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [painel, setPainel] = useState<Painel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<number | null>(null);
  const [, setAgora] = useState(0); // redesenha o "há quanto tempo"

  const carregar = useCallback(async (id: number) => {
    const t = localStorage.getItem("nexo_token");
    const r = await fetch(`${API_URL}/api/empresas/${id}/entregas`, { headers: { Authorization: `Bearer ${t}` }, cache: "no-store" }).catch(() => null);
    if (!r) return setErro(tipoSemResposta() === "sem-conexao" ? "Sem conexão com a internet. Tentando de novo em instantes." : "O sistema está acordando. Tentando de novo em instantes.");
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
      carregar(e.id);
    })();
  }, [router, carregar]);

  useEffect(() => {
    if (!empresaId) return;
    return iniciarAtualizacao(() => carregar(empresaId), 30_000);
  }, [empresaId, carregar]);

  const recarregar = () => empresaId && carregar(empresaId);

  const [editando, setEditando] = useState<number | null>(null);
  const [nomeEdit, setNomeEdit] = useState("");
  const [telEdit, setTelEdit] = useState("");
  const [erroEntregador, setErroEntregador] = useState<string | null>(null);

  async function salvarEntregador(id: number) {
    if (!empresaId) return;
    const r = await fetch(`${API_URL}/api/empresas/${empresaId}/entregas/entregadores/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("nexo_token")}` },
      body: JSON.stringify({ nome: nomeEdit, telefone: telEdit }),
    }).catch(() => null);
    if (!r) return setErroEntregador("Não foi possível salvar. Tente de novo.");
    if (!r.ok) return setErroEntregador((await r.json().catch(() => null))?.mensagem ?? "Não foi possível salvar.");
    setEditando(null);
    setErroEntregador(null);
    recarregar();
  }

  async function removerEntregador(m: Entregador) {
    if (!empresaId || !window.confirm(`Tirar ${m.nome} da lista de entregadores? Os pedidos antigos continuam com o nome.`)) return;
    const r = await fetch(`${API_URL}/api/empresas/${empresaId}/entregas/entregadores/${m.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${localStorage.getItem("nexo_token")}` },
    }).catch(() => null);
    if (!r?.ok) return setErroEntregador("Não foi possível remover. Tente de novo.");
    setErroEntregador(null);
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
        <button type="button" className="w-full text-left" onClick={() => setAberto(aberto === p.id ? null : p.id)} aria-expanded={aberto === p.id}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-indigo-600 dark:text-indigo-400 font-bold">#{p.numero}</span>
            <span className="text-sm font-semibold">{brl(p.total)}</span>
          </div>
          <p className="text-sm font-medium">{p.nomeCliente ?? "Sem nome"}</p>
          {p.endereco && <p className="text-xs text-black/60 dark:text-white/60">📍 {p.endereco}</p>}
          {p.observacao && <p className="text-xs text-black/60 dark:text-white/60">Obs.: {p.observacao}</p>}
          <p className="text-xs text-black/60 dark:text-white/60">
            Pedido às {horaCurta(p.dataAbertura)} ({haQuantoTempo(p.dataAbertura)})
            {p.etapa === "Pronto" && ` · 🛵 ${p.entregador ?? "motoboy"} · saiu ${haQuantoTempo(p.saiuEm)}`}
            {p.etapa === "AguardandoMotoboy" && " · pronto na bancada, esperando motoboy"}
            {p.etapa === "Entregue" && ` · ✓ ${p.entregador ? `${p.entregador} · ` : ""}${quantoLevou(p.saiuEm, p.entregueEm) || "entregue"}`}
            {(p.etapa === "Recebido" || p.etapa === "Preparando") && ` · ${nomeDaEtapa(p.etapa, "Entrega")}${p.preparandoEm ? ` ${haQuantoTempo(p.preparandoEm)}` : ""}`}
          </p>
          <p className="flex flex-wrap gap-1.5 pt-1">
            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${corSelo}`}>{selo.texto}</span>
            {atrasado && <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-bold text-white">⚠️ Atrasado: a caminho {haQuantoTempo(p.saiuEm)}</span>}
            {p.etapa === "Entregue" && !p.fechada && (
              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800 dark:bg-violet-900/40 dark:text-violet-300">Entregue, falta fechar</span>
            )}
          </p>
        </button>
        {p.celular && (
          <p className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-black/60 dark:text-white/60">{mostrarTelefone(p.celular)}</span>
            <a href={`tel:${p.celular.replace(/\D/g, "")}`} className={botaoTexto}>Ligar</a>
            {zapCliente && (
              <a href={zapCliente} target="_blank" rel="noopener noreferrer" className={botaoTexto}>WhatsApp do cliente</a>
            )}
          </p>
        )}
        {aberto === p.id && empresaId && (
          <EtapasDoPedido empresaId={empresaId} pedido={{ ...p, modo: "Entrega" }} aoMudar={recarregar} aoEntregar={() => router.push("/comandas")} />
        )}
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
            <Link href="/comandas" className={botaoSecundario}>
              Voltar para Comandas
            </Link>
          }
        />
        <div className={`${cardStyle} p-4 mb-5 text-sm space-y-1`}>
          <p className="font-medium">Como funciona</p>
          <p>1. O pedido do site para entregar aparece em &quot;Na cozinha&quot;. Toque nele para marcar &quot;Preparando&quot; e depois &quot;Pronto, esperando motoboy&quot;.</p>
          <p>2. Quando o motoboy chegar, toque em &quot;Saiu para entrega&quot;, diga quem vai levar e toque em &quot;Enviar link ao motoboy&quot;. A caminho há mais de 35 min fica vermelho.</p>
          <p>3. O motoboy abre o link, vê o endereço e o valor, e toca em &quot;Entreguei&quot;. O pedido vai para &quot;Entregues hoje&quot;.</p>
          <p className="text-black/60 dark:text-white/60">Regra de ouro: entregou, fechou. O selo no cartão diz PAGO ou COBRAR quanto. Para receber o dinheiro e baixar o estoque, feche a comanda em Comandas.</p>
        </div>

        {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}
        {!painel ? (
          <p className="text-sm text-black/60 dark:text-white/60">Carregando...</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {coluna("Na cozinha", "Recebidos e em preparo.", painel.naCozinha)}
            {coluna("Pronto, esperando motoboy", "Pronto na bancada. Quando ele chegar, marque que saiu.", painel.prontosEsperando ?? [])}
            {coluna("A caminho", "Quem levou e há quanto tempo saiu. Vermelho = atrasado.", painel.aCaminho)}
            {coluna("Entregues hoje", "Quem levou e quanto tempo levou. Falta fechar fica roxo.", painel.entregues)}
          </div>
        )}

        {painel && (
          <section className={`${cardStyle} p-4 mt-6 space-y-3`}>
            <h2 className="text-sm font-semibold">Entregadores cadastrados</h2>
            <p className="text-xs text-black/60 dark:text-white/60">
              Para cadastrar, toque num pedido, depois em &quot;Saiu para entrega&quot; e em &quot;+ Cadastrar entregador&quot;. Aqui você corrige o
              WhatsApp ou tira quem não trabalha mais com você.
            </p>
            {(painel.entregadores ?? []).length === 0 ? (
              <p className="text-sm text-black/50 dark:text-white/50">Nenhum ainda.</p>
            ) : (
              <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                {(painel.entregadores ?? []).map((m) => (
                  <li key={m.id} className="py-2">
                    {editando === m.id ? (
                      <div className="flex flex-wrap items-end gap-2">
                        <input value={nomeEdit} onChange={(e) => setNomeEdit(e.target.value.slice(0, 60))} className={`${inputStyle} w-40`} aria-label="Nome" />
                        <input
                          value={telEdit}
                          onChange={(e) => setTelEdit(mascaraTelefone(e.target.value))}
                          inputMode="tel"
                          type="tel"
                          className={`${inputStyle} w-44`}
                          aria-label="WhatsApp com DDD"
                        />
                        <button type="button" onClick={() => salvarEntregador(m.id)} className={botaoPrimario}>
                          Salvar
                        </button>
                        <button type="button" onClick={() => setEditando(null)} className={botaoTexto}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm">
                          🛵 <strong>{m.nome}</strong> <span className="text-black/50 dark:text-white/50">· {mostrarTelefone(m.telefone)}</span>
                        </span>
                        <span className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditando(m.id);
                              setNomeEdit(m.nome);
                              setTelEdit(mostrarTelefone(m.telefone));
                            }}
                            className={botaoTexto}
                          >
                            Editar
                          </button>
                          <button type="button" onClick={() => removerEntregador(m)} className={botaoTexto}>
                            Remover
                          </button>
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {erroEntregador && <p className="text-xs text-red-600">{erroEntregador}</p>}
          </section>
        )}
      </main>
    </>
  );
}
