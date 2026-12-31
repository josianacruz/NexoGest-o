"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Nav from "../../_components/Nav";
import PageHeader from "../../_components/PageHeader";
import { botaoPrimario, botaoTexto, cardStyle } from "../../_components/ui";
import { API_URL } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { criarLinkWhatsAppComTexto } from "../../../lib/whatsapp";
import { respostaDaDuvida } from "../../../lib/lembreteDoDiaAnterior";
import { separarNomeEslogan } from "../../../lib/modulos";
import { amanhaNaLoja, conferirNovaData, diaDoVencimento, hojeNaLoja, mensagemDeCobranca } from "../../../lib/avisoDeFiado";

interface Notificacao {
  id: number;
  titulo: string;
  clienteNome: string;
  servicoNome: string;
  dataHoraAgendamento: string;
  agendamentoId: number | null;
  lida: boolean;
  dataCriacao: string;
  // "agenda" ou "estoque" (produto acabando, negativo ou parado). Avisos antigos vêm sem tipo = agenda.
  tipo?: string;
  produtoId?: number | null;
  texto?: string | null;
  // Aviso de fiado: a conta como está agora (pode ter sido paga ou prorrogada depois do aviso).
  contaReceberId?: number | null;
  fiado?: { valorPendente: number; dataVencimento: string; pago: boolean; clienteTelefone: string | null } | null;
  // Avisos da agenda: o celular da cliente do horário (dúvida pelo link do lembrete).
  clienteTelefone?: string | null;
}

// Mesmo texto que o servidor grava (LembretePublicoController.TituloDuvida): a cliente mandou uma dúvida pelo link.
const TITULO_DUVIDA = "Cliente tem uma dúvida";

// Mesmo texto que o servidor grava (AvaliacaoPublicoController.TituloNotificacaoNova).
const TITULO_AVALIACAO_NOVA = "Nova avaliação por foto";
// Mesmo texto que o servidor grava (PedidoDoCardapio.TituloNotificacao): a cliente pediu comida ou bebida pelo celular.
const TITULO_PEDIDO_CARDAPIO = "Pedido do cardápio";

export default function NotificacoesPage() {
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  // Aviso de fiado com o campo "Prorrogar para" aberto, a data escolhida e o resultado de cada aviso.
  const [prorrogando, setProrrogando] = useState<number | null>(null);
  const [novaData, setNovaData] = useState("");
  const [erroProrrogar, setErroProrrogar] = useState("");
  const [salvando, setSalvando] = useState(false);
  const router = useRouter();

  function getToken() {
    return typeof window !== "undefined" ? localStorage.getItem("nexo_token") : null;
  }

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.push("/login");
      return;
    }
    (async () => {
      const resEmpresas = await buscarMinhasEmpresas(token);
      if (resEmpresas.status === 401) {
        router.push("/login");
        return;
      }
      const empresas = await resEmpresas.json();
      if (empresas.length === 0) return;
      setEmpresaId(escolherEmpresa(empresas).id);
      setEmpresaNome(escolherEmpresa(empresas).nome);
      setComandasHabilitadas(escolherEmpresa(empresas).comandasHabilitadas ?? true);

      const resNotificacoes = await fetch(`${API_URL}/api/empresas/${escolherEmpresa(empresas).id}/notificacoes`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resNotificacoes.ok) setNotificacoes(await resNotificacoes.json());
      setCarregando(false);
    })();
  }, [router]);

  async function marcarLida(n: Notificacao) {
    if (!empresaId || n.lida) return;
    await fetch(`${API_URL}/api/empresas/${empresaId}/notificacoes/${n.id}/marcar-lida`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    setNotificacoes((atual) => atual.map((x) => (x.id === n.id ? { ...x, lida: true } : x)));
  }

  // Enviar cobrança: abre o WhatsApp da dona com o texto pronto. Quem decide mandar é ela.
  function enviarCobranca(n: Notificacao) {
    if (!n.fiado) return;
    const texto = mensagemDeCobranca(n.clienteNome, n.fiado.valorPendente, n.fiado.dataVencimento, empresaNome);
    const link = criarLinkWhatsAppComTexto(n.fiado.clienteTelefone, texto);
    if (!link) return;
    window.open(link, "_blank", "noopener,noreferrer");
    void marcarLida(n);
  }

  function abrirProrrogar(n: Notificacao) {
    setProrrogando(n.id);
    setNovaData(amanhaNaLoja());
    setErroProrrogar("");
  }

  async function salvarProrrogar(n: Notificacao) {
    if (!empresaId || !n.contaReceberId || salvando) return;
    const conferido = conferirNovaData(novaData);
    if (!conferido.ok) {
      setErroProrrogar(conferido.erro);
      return;
    }
    setSalvando(true);
    setErroProrrogar("");
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/contas-receber/${n.contaReceberId}/prorrogar`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ novaData }),
      });
      if (!res.ok) {
        const corpo = await res.json().catch(() => null);
        setErroProrrogar(corpo?.mensagem ?? "Não deu para prorrogar agora. Tente de novo.");
        return;
      }
      // A API já tira os avisos desta conta do sininho; aqui só mostra a nova data.
      const venc = `${novaData}T00:00:00Z`;
      setNotificacoes((atual) =>
        atual.map((x) =>
          x.contaReceberId === n.contaReceberId && x.fiado ? { ...x, lida: true, fiado: { ...x.fiado, dataVencimento: venc } } : x
        )
      );
      setProrrogando(null);
    } catch {
      setErroProrrogar("Não deu para prorrogar agora. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  async function abrirNotificacao(n: Notificacao) {
    if (!empresaId) return;
    const token = getToken();
    if (!n.lida) {
      await fetch(`${API_URL}/api/empresas/${empresaId}/notificacoes/${n.id}/marcar-lida`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotificacoes((atual) => atual.map((x) => (x.id === n.id ? { ...x, lida: true } : x)));
    }
    // Aviso de estoque: abre Produtos, onde a dona repõe ou acerta a contagem.
    if (n.tipo === "estoque") {
      window.location.href = "/produtos";
      return;
    }
    // Pedido do cardápio: tocar marca como entregue e abre as contas de hoje, onde o pedido já está.
    if (n.titulo === TITULO_PEDIDO_CARDAPIO) {
      window.location.href = "/contas";
      return;
    }
    // Pedido de avaliação por foto: abre a tela onde a dona responde o valor.
    if (n.titulo === TITULO_AVALIACAO_NOVA) {
      window.location.href = "/avaliacoes";
      return;
    }
    const dataDoAgendamento = n.dataHoraAgendamento.slice(0, 10);
    // Navegação completa (não router.push): a Agenda só lê a data da URL na
    // primeira montagem, então uma navegação client-side não pega o novo valor.
    window.location.href = `/agenda?data=${dataDoAgendamento}`;
  }

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-3xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0">
        <PageHeader titulo="Notificações" />

        <div className="flex flex-col gap-2">
          {notificacoes.map((n) => {
            const dt = new Date(n.dataHoraAgendamento);
            const ehPedidoDeAvaliacao = n.titulo === TITULO_AVALIACAO_NOVA;
            const ehPedidoDoCardapio = n.titulo === TITULO_PEDIDO_CARDAPIO;
            if (n.tipo === "fiado") {
              const f = n.fiado;
              const temTelefone = !!criarLinkWhatsAppComTexto(f?.clienteTelefone, "x");
              // Prorrogado depois do aviso: o vencimento agora é depois de hoje.
              const prorrogado = !!f && !f.pago && f.dataVencimento.slice(0, 10) > hojeNaLoja();
              return (
                <div
                  key={n.id}
                  className={`${cardStyle} p-4 text-left flex flex-col gap-2 ${!n.lida ? "border-indigo-400 dark:border-indigo-500" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">💰 {n.titulo}</span>
                    {!n.lida && <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />}
                  </div>
                  {!f ? (
                    <p className="text-sm text-black/70 dark:text-white/70">Esta conta não existe mais.</p>
                  ) : f.pago ? (
                    <p className="text-sm text-emerald-700 dark:text-emerald-400">Já foi pago ✓</p>
                  ) : prorrogado ? (
                    <p className="text-sm text-black/70 dark:text-white/70">
                      Prorrogado para {diaDoVencimento(f.dataVencimento)}. Se não pagar até lá, o sininho avisa de novo nesse dia.
                    </p>
                  ) : (
                    <>
                      {n.texto && <p className="text-sm text-black/70 dark:text-white/70">{n.texto}</p>}
                      {prorrogando === n.id ? (
                        <div className="flex flex-col gap-2">
                          <label className="text-sm flex flex-wrap items-center gap-2">
                            Prorrogar para
                            <input
                              type="date"
                              value={novaData}
                              min={amanhaNaLoja()}
                              onChange={(e) => setNovaData(e.target.value)}
                              className="rounded-lg border border-black/15 dark:border-white/20 bg-transparent px-2 py-1"
                            />
                          </label>
                          {erroProrrogar && <p className="text-sm text-red-600 dark:text-red-400">{erroProrrogar}</p>}
                          <div className="flex flex-wrap gap-2">
                            <button
                              onClick={() => salvarProrrogar(n)}
                              disabled={salvando}
                              className="rounded-lg bg-indigo-600 text-white text-sm px-3 py-2 disabled:opacity-60"
                            >
                              {salvando ? "Salvando…" : "Salvar nova data"}
                            </button>
                            <button onClick={() => setProrrogando(null)} className="rounded-lg text-sm px-3 py-2 hover:bg-black/5 dark:hover:bg-white/10">
                              Voltar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {temTelefone ? (
                            <button onClick={() => enviarCobranca(n)} className="rounded-lg bg-emerald-600 text-white text-sm px-3 py-2">
                              Enviar cobrança
                            </button>
                          ) : (
                            <span className="text-xs text-black/60 dark:text-white/60 self-center">Sem telefone no cadastro da cliente.</span>
                          )}
                          <button
                            onClick={() => abrirProrrogar(n)}
                            className="rounded-lg border border-black/15 dark:border-white/20 text-sm px-3 py-2 hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            Prorrogar
                          </button>
                          <button
                            onClick={() => {
                              void marcarLida(n);
                              router.push("/cobrancas");
                            }}
                            className="rounded-lg text-sm px-3 py-2 hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            Já recebi
                          </button>
                        </div>
                      )}
                    </>
                  )}
                  <p className="text-xs text-black/60 dark:text-white/60">
                    Fiado · aviso de {new Date(n.dataCriacao).toLocaleDateString("pt-BR")}
                  </p>
                </div>
              );
            }
            if (n.titulo === TITULO_DUVIDA) {
              const quando = new Date(n.dataHoraAgendamento);
              const zap = criarLinkWhatsAppComTexto(n.clienteTelefone, respostaDaDuvida(n, separarNomeEslogan(empresaNome).nome || empresaNome));
              return (
                <div key={n.id} className={`${cardStyle} p-4 flex flex-col gap-2 ${!n.lida ? "border-indigo-400 dark:border-indigo-500" : ""}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">💬 {n.clienteNome} tem uma dúvida</span>
                    {!n.lida && <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />}
                  </div>
                  {n.texto && <p className="whitespace-pre-wrap break-words rounded-xl bg-black/5 p-3 text-sm dark:bg-white/10">“{n.texto}”</p>}
                  <p className="text-xs text-black/60 dark:text-white/60">
                    {n.servicoNome} · {quando.toLocaleDateString("pt-BR", { timeZone: "UTC" })} às {quando.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {zap ? (
                      <a href={zap} target="_blank" rel="noopener noreferrer" onClick={() => void marcarLida(n)} className={botaoPrimario}>
                        Responder no WhatsApp
                      </a>
                    ) : (
                      <p className="text-xs text-amber-800 dark:text-amber-200">Ela está sem celular no cadastro. Ponha o número em Clientes para responder.</p>
                    )}
                    {!n.lida && (
                      <button onClick={() => void marcarLida(n)} className={botaoTexto}>
                        Já respondi
                      </button>
                    )}
                  </div>
                </div>
              );
            }
            if (n.tipo === "estoque") {
              const criado = new Date(n.dataCriacao);
              return (
                <button
                  key={n.id}
                  onClick={() => abrirNotificacao(n)}
                  className={`${cardStyle} p-4 text-left flex flex-col gap-1 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors ${
                    !n.lida ? "border-indigo-400 dark:border-indigo-500" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">📦 {n.titulo}</span>
                    {!n.lida && <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />}
                  </div>
                  {n.texto && <p className="text-sm text-black/70 dark:text-white/70">{n.texto}</p>}
                  <p className="text-xs text-black/60 dark:text-white/60">
                    Estoque · {criado.toLocaleDateString("pt-BR")} às {criado.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} · Toque para abrir Produtos
                  </p>
                </button>
              );
            }
            return (
              <button
                key={n.id}
                onClick={() => abrirNotificacao(n)}
                className={`${cardStyle} p-4 text-left flex flex-col gap-1 hover:border-indigo-400 dark:hover:border-indigo-500 transition-colors ${
                  !n.lida ? "border-indigo-400 dark:border-indigo-500" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{n.titulo}</span>
                  {!n.lida && <span className="w-2 h-2 rounded-full bg-indigo-500 shrink-0" />}
                </div>
                <p className="text-sm text-black/70 dark:text-white/70">
                  {ehPedidoDoCardapio
                    ? `${n.clienteNome} pediu ${n.servicoNome}`
                    : ehPedidoDeAvaliacao
                      ? `${n.clienteNome} mandou fotos para ${n.servicoNome}`
                      : `${n.clienteNome} agendou ${n.servicoNome}`}
                </p>
                <p className="text-xs text-black/60 dark:text-white/60">
                  {ehPedidoDoCardapio ? (
                    <>
                      Pedido às {dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} ·{" "}
                      {n.lida ? "Entregue ✓ · na conta dela" : "Toque quando entregar · já está na conta dela"}
                    </>
                  ) : ehPedidoDeAvaliacao ? (
                    <>Toque para ver as fotos e responder o valor</>
                  ) : (
                    <>
                      {dt.toLocaleDateString("pt-BR", { timeZone: "UTC" })} às{" "}
                      {dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} · Origem: {n.titulo === "Avaliação virou agendamento" ? "Avaliação por foto" : "Horário vago"}
                    </>
                  )}
                </p>
              </button>
            );
          })}
          {!carregando && notificacoes.length === 0 && (
            <p className="text-sm text-black/60 dark:text-white/55 text-center py-8">Nenhuma notificação ainda.</p>
          )}
        </div>
      </main>
    </>
  );
}
