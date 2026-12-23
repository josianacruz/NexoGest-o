"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Nav from "../../_components/Nav";
import PageHeader from "../../_components/PageHeader";
import { botaoSecundario, cardStyle } from "../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG, tipoSemResposta } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { iniciarAtualizacao } from "../../../lib/atualizarSozinho";
import { haQuantoTempo, nomeDaEtapa, quantoLevou, type Etapa } from "../../../lib/entregas";
import EtapasDoPedido from "../../_suave/entregas/EtapasDoPedido";

interface PedidoDeEntrega {
  id: number;
  numero: number;
  nomeCliente: string | null;
  endereco: string | null;
  etapa: Etapa;
  fechada: boolean;
  entregador: string | null;
  codigoEntregador: string | null;
  dataAbertura: string;
  saiuEm: string | null;
  entregueEm: string | null;
  pagarPorPix: boolean;
  clienteAvisouPix: boolean;
  total: number;
}

interface Painel {
  naCozinha: PedidoDeEntrega[];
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

  function cartao(p: PedidoDeEntrega) {
    const pagamento = p.fechada ? "pago" : p.pagarPorPix ? (p.clienteAvisouPix ? "Pix: cliente diz que pagou" : "Pix pendente") : "cobrar na entrega";
    return (
      <div key={p.id} className={`${cardStyle} p-4 space-y-2`}>
        <button type="button" className="w-full text-left" onClick={() => setAberto(aberto === p.id ? null : p.id)} aria-expanded={aberto === p.id}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-indigo-600 dark:text-indigo-400 font-bold">#{p.numero}</span>
            <span className="text-sm font-semibold">{brl(p.total)}</span>
          </div>
          <p className="text-sm">{p.nomeCliente ?? "Sem nome"}</p>
          {p.endereco && <p className="text-xs text-black/60 dark:text-white/60">{p.endereco}</p>}
          <p className="text-xs text-black/60 dark:text-white/60">
            {p.etapa === "Pronto" && `🛵 ${p.entregador ?? "motoboy"} · saiu ${haQuantoTempo(p.saiuEm)}`}
            {p.etapa === "Entregue" && `✓ ${p.entregador ? `${p.entregador} · ` : ""}${quantoLevou(p.saiuEm, p.entregueEm) || "entregue"}`}
            {(p.etapa === "Recebido" || p.etapa === "Preparando") && `${nomeDaEtapa(p.etapa, "Entrega")} · pedido ${haQuantoTempo(p.dataAbertura)}`}
            {` · ${pagamento}`}
          </p>
        </button>
        {aberto === p.id && empresaId && (
          <EtapasDoPedido empresaId={empresaId} pedido={{ ...p, modo: "Entrega" }} motoboys={painel?.motoboys ?? []} aoMudar={recarregar} />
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
          <p>1. O pedido do site para entregar aparece em &quot;Na cozinha&quot;. Toque nele para marcar &quot;Preparando&quot;.</p>
          <p>2. Quando sair, toque em &quot;Saiu para entrega&quot; e diga quem vai levar. Depois toque em &quot;Enviar link ao motoboy&quot;.</p>
          <p>3. O motoboy abre o link, vê o endereço e o valor, e toca em &quot;Entreguei&quot;. O pedido vai para &quot;Entregues hoje&quot;.</p>
          <p className="text-black/60 dark:text-white/60">O cliente acompanha cada etapa pelo link do pedido dele. Para receber o dinheiro e baixar o estoque, feche a comanda em Comandas, como sempre.</p>
        </div>

        {erro && <p className="text-sm text-red-600 mb-4">{erro}</p>}
        {!painel ? (
          <p className="text-sm text-black/60 dark:text-white/60">Carregando...</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-3">
            {coluna("Na cozinha", "Recebidos e em preparo.", painel.naCozinha)}
            {coluna("A caminho", "Quem levou e há quanto tempo saiu.", painel.aCaminho)}
            {coluna("Entregues hoje", "Quem levou e quanto tempo levou.", painel.entregues)}
          </div>
        )}
      </main>
    </>
  );
}
