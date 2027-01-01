"use client";
import PorQueDesligado from "../../_components/PorQueDesligado";
import { motivoDeFechar } from "../../../lib/motivoDesligado";

import { reais } from "../../../lib/dinheiro";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Nav from "../../_components/Nav";
import Drawer from "../../_components/Drawer";
import PageHeader from "../../_components/PageHeader";
import AvisoCaixaFechado from "../../_suave/caixa/AvisoCaixaFechado";
import { useCaixa } from "../../_suave/caixa/useCaixa";
import SearchInput from "../../_components/SearchInput";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, botaoTexto, botaoPerigo, cardStyle } from "../../_components/ui";
import { avisarPagamento } from "../../../lib/pagamentoOk";
import { API_URL, MODULO_INDISPONIVEL_MSG, moduloIndisponivel } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import { iniciarAtualizacao } from "../../../lib/atualizarSozinho";
import { NOMES_DOS_MODOS, type Modo } from "../../../lib/pedidoOnline";
import { entregaAtrasada, haQuantoTempo, horaCurta, mensagemDaEtapaParaOCliente, mostrarTelefone, nomeDaEtapa, seloDePagamento, type Etapa } from "../../../lib/entregas";
import { criarLinkWhatsApp, criarLinkWhatsAppComTexto } from "../../../lib/whatsapp";
import { separarNomeEslogan } from "../../../lib/modulos";
import { imprimirPedido } from "../../../lib/imprimirPedido";
import EtapasDoPedido from "../../_suave/entregas/EtapasDoPedido";
import Link from "next/link";
import CampoCodigoBarras, { type CampoCodigoBarrasRef } from "../../_components/CampoCodigoBarras";
import CadastroRapidoPorCodigo from "../../_components/CadastroRapidoPorCodigo";
import type { AvisoDaLeitura } from "../../_components/LeitorDeCodigo";
import { acharPorCodigo, buscarPorCodigoOuNome, type ResultadoDaBusca } from "../../../lib/codigoBarras";
import { combina, linhasDeProduto } from "../../../lib/buscaRapida";
import type { ItemDoCombo } from "../../../lib/combos";
import { filtrarNomeDeItem } from "../../../lib/campos";
import PixNaHora from "../../_suave/pix/PixNaHora";
import PixPeloWhatsApp from "../../_suave/pix/PixPeloWhatsApp";
import CampoDesconto from "../../_components/CampoDesconto";
import { calcularDescontoNoTotal, type TipoDesconto } from "../../../lib/desconto";
import DividirConta, { esquecerDivisao } from "../../_suave/comandas/DividirConta";

interface Produto {
  id: number;
  nome: string;
  preco: number;
  codigoBarras?: string | null;
  ehCombo?: boolean;
  itensCombo?: ItemDoCombo[] | null;
}

interface Cliente {
  id: number;
  nome: string;
  telefone?: string | null;
}

interface ItemComanda {
  id: number;
  produtoId: number;
  nome: string;
  quantidade: number;
  preco: number;
  // Já com o preço por quantidade ("2 por R$ 25"); versão antiga da API não manda.
  subtotal?: number;
}

const subtotalDoItem = (i: ItemComanda) => i.subtotal ?? i.preco * i.quantidade;

interface Comanda {
  id: number;
  numero: number;
  nomeCliente?: string | null;
  dataAbertura: string;
  itens: ItemComanda[];
  taxaEntrega?: number; // pedido do site com entrega: entra no total
  descontoFidelidade?: number; // fidelidade do pedido pelo site: o fechamento já abre com este desconto
  bairro?: string | null;
  // Pedido feito pelo cliente no site (Origem "Site"). Na comanda do balcão vêm vazios.
  origem?: "Balcao" | "Site";
  celular?: string | null;
  modo?: Modo | null;
  mesa?: string | null;
  endereco?: string | null;
  observacao?: string | null;
  pagarPorPix?: boolean;
  clienteAvisouPix?: boolean;
  etapa?: Etapa | null;
  preparandoEm?: string | null;
  saiuEm?: string | null;
  entregueEm?: string | null;
  entregador?: string | null;
  entregadorId?: number | null;
  telefoneEntregador?: string | null;
  codigoEntregador?: string | null;
  // Mesa pelo QR Code (versão antiga da API não manda).
  pedidosNaMesa?: number;
  aguardandoAceite?: boolean; // primeiro pedido da mesa: a equipe confere e aceita
  chamado?: "Garcom" | "Conta" | null; // a mesa chamou o garçom ou pediu a conta pelo celular
  chamadoEm?: string | null;
}

// O que a mesa pede agora, em palavras para o cartão e a gaveta da comanda.
function avisoDaMesa(c: Comanda): string | null {
  if (c.chamado === "Conta") return `🔔 Mesa ${c.mesa ?? ""} pediu a conta`;
  if (c.chamado === "Garcom") return `🔔 Mesa ${c.mesa ?? ""} chamou o garçom`;
  if (c.aguardandoAceite) return `⏳ Pedido novo da mesa ${c.mesa ?? ""}: confira e aceite`;
  return null;
}

// Um "plim" curto quando uma mesa chama ou chega pedido novo para aceitar (o navegador só toca depois de um toque na tela).
function tocarAviso() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const vol = ctx.createGain();
      osc.frequency.value = freq;
      vol.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.18);
      vol.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.35);
      osc.connect(vol).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.4);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch {
    /* sem som neste aparelho */
  }
}

// Marca de cada aviso aberto (comanda + tipo + hora): se aparecer uma nova, toca o som.
const marcasDosAvisos = (lista: Comanda[]) =>
  lista.filter((c) => c.chamado || c.aguardandoAceite).map((c) => `${c.id}:${c.chamado ?? "aceite"}:${c.chamadoEm ?? ""}`);

// Uma linha curta sobre o pedido do site: como recebe, mesa e pagamento.
function resumoDoSite(c: Comanda): string {
  const partes: string[] = [];
  if (c.modo) partes.push(NOMES_DOS_MODOS[c.modo] + (c.mesa ? ` · mesa ${c.mesa}` : ""));
  if (c.etapa && c.etapa !== "Recebido") partes.push(nomeDaEtapa(c.etapa, c.modo));
  if (c.pagarPorPix) partes.push(c.clienteAvisouPix ? "Pix: cliente diz que pagou" : "Pix pendente");
  return partes.join(" · ");
}

type FiltroComanda = "Todas" | "Entregas" | "Retirada" | "Mesa" | "PixPendente";
const FILTROS: { chave: FiltroComanda; rotulo: string }[] = [
  { chave: "Todas", rotulo: "Todas" },
  { chave: "Entregas", rotulo: "🛵 Entregas" },
  { chave: "Retirada", rotulo: "Retirada" },
  { chave: "Mesa", rotulo: "Mesa" },
  { chave: "PixPendente", rotulo: "Pix pendente" },
];
function passaNoFiltro(c: Comanda, f: FiltroComanda): boolean {
  if (f === "Entregas") return c.modo === "Entrega";
  if (f === "Retirada") return c.modo === "Retirar";
  if (f === "Mesa") return c.modo === "NoLocal" || !!c.mesa;
  if (f === "PixPendente") return !!c.pagarPorPix && !c.clienteAvisouPix;
  return true;
}
// Cor da borda do cartão pela situação: amarelo preparando, azul a caminho, vermelho atrasado,
// roxo entregue e ainda aberto, verde pronto esperando motoboy.
function corDaSituacao(c: Comanda): string {
  if (c.chamado || c.aguardandoAceite) return "!border-rose-500 ring-2 ring-rose-400";
  if (c.modo === "Entrega" && c.etapa === "Pronto" && entregaAtrasada(c.saiuEm)) return "!border-red-500 ring-1 ring-red-500";
  if (c.etapa === "Entregue") return "!border-violet-500 ring-1 ring-violet-400";
  if (c.etapa === "AguardandoMotoboy") return "!border-emerald-500 ring-1 ring-emerald-400";
  if (c.modo === "Entrega" && c.etapa === "Pronto") return "!border-sky-500 ring-1 ring-sky-400";
  if (c.etapa === "Preparando") return "!border-amber-400 ring-1 ring-amber-300";
  return "";
}

async function mensagemDeErro(res: Response, padrao: string) {
  const data = await res.json().catch(() => null);
  return data?.mensagem ?? padrao;
}

export default function ComandasPage() {
  const { liberado: caixaLiberado } = useCaixa();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [comandas, setComandas] = useState<Comanda[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // Trava sem esperar a tela redesenhar: a câmera pode mandar a próxima leitura antes disso.
  const salvandoRef = useRef(false);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<FiltroComanda>("Todas");
  const [avisoEntrega, setAvisoEntrega] = useState<string | null>(null);
  const [nomeNovaComanda, setNomeNovaComanda] = useState("");
  const [selecionadas, setSelecionadas] = useState<number[]>([]);

  const [comandaAbertaId, setComandaAbertaId] = useState<number | null>(null);
  const [produtoSelecionado, setProdutoSelecionado] = useState("");
  // Código lido que ainda não é de nenhum produto: abre o cadastro rápido e, salvo, já põe na comanda.
  const [codigoNovo, setCodigoNovo] = useState<string | null>(null);
  const campoCodigo = useRef<CampoCodigoBarrasRef>(null);
  const [quantidade, setQuantidade] = useState("1");
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [valorRecebido, setValorRecebido] = useState("");
  const [parcelas, setParcelas] = useState("1");
  const [dataVencimento, setDataVencimento] = useState("");
  const [clienteSelecionado, setClienteSelecionado] = useState("");
  const [formaPagamentoRecebimento, setFormaPagamentoRecebimento] = useState("Pix");
  // Desconto ao fechar: em R$, em % ou o valor final que vai cobrar.
  const [descontoTexto, setDescontoTexto] = useState("");
  const [tipoDesconto, setTipoDesconto] = useState<TipoDesconto>("R$");

  const router = useRouter();

  function getToken() {
    return typeof window !== "undefined" ? localStorage.getItem("nexo_token") : null;
  }

  async function carregarTudo() {
    const token = getToken();
    if (!token) {
      router.push("/login");
      return;
    }

    try {
      const resEmpresas = await buscarMinhasEmpresas(token);
      if (resEmpresas.status === 401) {
        router.push("/login");
        return;
      }
      const empresas = await resEmpresas.json();
      if (empresas.length === 0) return;

      const empresa = escolherEmpresa(empresas);
      setEmpresaId(empresa.id);
      setEmpresaNome(empresa.nome);
      setComandasHabilitadas(empresa.comandasHabilitadas ?? true);

      const [resProdutos, resComandas, resClientes] = await Promise.all([
        fetch(`${API_URL}/api/empresas/${empresa.id}/produtos`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/empresas/${empresa.id}/comandas`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/empresas/${empresa.id}/clientes`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (moduloIndisponivel(resComandas)) {
        setErro(MODULO_INDISPONIVEL_MSG);
        return;
      }

      setProdutos(await resProdutos.json());
      setComandas(await resComandas.json());
      setClientes(await resClientes.json());
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarTudo();
  }, []);

  // Avisos das mesas já vistos: só toca o som quando aparece um novo (o primeiro carregamento não toca).
  const avisosVistos = useRef<Set<string> | null>(null);
  useEffect(() => {
    const marcas = marcasDosAvisos(comandas);
    if (avisosVistos.current && marcas.some((m) => !avisosVistos.current!.has(m))) tocarAviso();
    if (!carregando) avisosVistos.current = new Set(marcas);
  }, [comandas, carregando]);

  // Pedidos do site e chamados das mesas chegam sozinhos: a lista de comandas atualiza a cada 15 s com a tela à vista.
  useEffect(() => {
    if (!empresaId) return;
    return iniciarAtualizacao(async () => {
      const token = getToken();
      if (!token) return;
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).catch(() => null);
      if (res?.ok) setComandas(await res.json());
    }, 15_000);
  }, [empresaId]);

  // "Aceitar" o primeiro pedido da mesa, ou "Já atendi" o chamado da mesa.
  async function acaoDaMesa(comanda: Comanda, acao: "aceitar" | "atendido") {
    if (!empresaId) return;
    const token = getToken();
    if (!token) return;
    setErro(null);
    const res = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas/${comanda.id}/${acao}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null);
    if (!res?.ok) {
      setErro(res ? await mensagemDeErro(res, "Não foi possível salvar. Tente de novo.") : "Sem conexão. Tente de novo.");
      return;
    }
    await carregarTudo();
  }

  // "Recusar" o primeiro pedido da mesa (era brincadeira ou engano): cancela a comanda.
  async function recusarPedidoDaMesa(comanda: Comanda) {
    if (!empresaId || !window.confirm(`Recusar o pedido da mesa ${comanda.mesa ?? ""}? A comanda #${comanda.numero} é cancelada.`)) return;
    const token = getToken();
    if (!token) return;
    const res = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas/${comanda.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null);
    if (!res?.ok) {
      setErro(res ? await mensagemDeErro(res, "Não foi possível recusar. Tente de novo.") : "Sem conexão. Tente de novo.");
      return;
    }
    setComandaAbertaId(null);
    await carregarTudo();
  }

  async function abrirComanda() {
    if (salvando) return;
    setErro(null);
    const token = getToken();
    if (!token || !empresaId) return;

    setSalvando(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nomeCliente: nomeNovaComanda.trim() || null }),
      });

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível abrir a comanda."));
        return;
      }

      const novaComanda = await res.json();
      setNomeNovaComanda("");
      await carregarTudo();
      setComandaAbertaId(novaComanda.id);
      setProdutoSelecionado("");
      setQuantidade("1");
      setFormaPagamento("PIX");
      setValorRecebido("");
      setParcelas("1");
      setDataVencimento("");
      setClienteSelecionado("");
      setDescontoTexto("");
      setTipoDesconto("R$");
    } finally {
      setSalvando(false);
    }
  }

  function abrirDrawer(comanda: Comanda) {
    setErro(null);
    setComandaAbertaId(comanda.id);
    setProdutoSelecionado("");
    setQuantidade("1");
    setFormaPagamento("PIX");
    setValorRecebido("");
    setParcelas("1");
    setClienteSelecionado("");
    // Pedido pelo site que ganhou a fidelidade: o desconto já vem preenchido (a loja pode mudar).
    setDescontoTexto(comanda.descontoFidelidade && comanda.descontoFidelidade > 0 ? comanda.descontoFidelidade.toFixed(2).replace(".", ",") : "");
    setTipoDesconto("R$");
  }

  function fecharDrawer() {
    setComandaAbertaId(null);
  }

  async function adicionarItem() {
    if (!produtoSelecionado) return;
    if (await lancarNaComanda(Number(produtoSelecionado), Number(quantidade || "1"))) {
      setProdutoSelecionado("");
      setQuantidade("1");
    }
  }

  // Leitura do código (câmera, leitor USB ou digitado, que também aceita o nome): a API soma na mesma linha quando repete.
  async function lerCodigo(codigo: string, digitado?: string): Promise<AvisoDaLeitura> {
    const busca: ResultadoDaBusca<Produto> =
      digitado === undefined
        ? (() => {
            const p = acharPorCodigo(produtos, codigo);
            return p ? { tipo: "produto", produto: p, porNome: false } : { tipo: "codigoNovo", codigo };
          })()
        : buscarPorCodigoOuNome(produtos, digitado);
    if (busca.tipo === "varios") {
      const nomes = busca.produtos.slice(0, 3).map((p) => p.nome).join(", ");
      return { texto: `Achei ${busca.produtos.length} produtos com "${digitado}": ${nomes}. Toque no produto na lista.`, tipo: "erro" };
    }
    if (busca.tipo === "nada") return { texto: `Não achei produto com "${digitado}". Confira o nome ou o código.`, tipo: "erro" };
    if (busca.tipo === "codigoNovo") {
      campoCodigo.current?.fecharCamera();
      setCodigoNovo(busca.codigo);
      return { texto: `Código ${busca.codigo} ainda não está cadastrado.`, tipo: "erro" };
    }
    const produto = busca.produto;
    // Pela câmera, entra direto na comanda (dá para bipar vários seguidos).
    // Digitando, só fica escolhido: confere a quantidade e toca em + Adicionar, igual à Nova venda.
    if (digitado !== undefined) {
      setProdutoSelecionado(String(produto.id));
      return { texto: `Escolhido: ${produto.nome}. Confira a quantidade e toque em + Adicionar.`, tipo: "ok" };
    }
    const ok = await lancarNaComanda(produto.id, 1);
    return ok
      ? { texto: `✓ ${produto.nome} na comanda`, tipo: "ok" }
      : { texto: `Não consegui pôr ${produto.nome} na comanda. Tente de novo.`, tipo: "erro" };
  }

  // Toque numa sugestão da lista: só escolhe, quem lança na comanda é o + Adicionar (com a quantidade).
  function escolherSugestao(produtoId: number): AvisoDaLeitura {
    const produto = produtos.find((p) => p.id === produtoId);
    if (!produto) return { texto: "Esse produto não está mais na lista. Atualize a tela.", tipo: "erro" };
    setProdutoSelecionado(String(produto.id));
    return { texto: `Escolhido: ${produto.nome}. Confira a quantidade e toque em + Adicionar.`, tipo: "ok" };
  }

  async function lancarNaComanda(produtoId: number, qtd: number): Promise<boolean> {
    if (salvandoRef.current || !comandaAbertaId || !empresaId) return false;
    setErro(null);
    const token = getToken();
    if (!token) return false;

    salvandoRef.current = true;
    setSalvando(true);
    try {
      const res = await fetch(
        `${API_URL}/api/empresas/${empresaId}/comandas/${comandaAbertaId}/itens`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            produtoId,
            quantidade: Math.max(1, Math.trunc(qtd) || 1),
          }),
        }
      );

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível adicionar o item."));
        return false;
      }

      await carregarTudo();
      return true;
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  async function alterarQuantidade(itemId: number, novaQuantidade: number) {
    if (salvando || !comandaAbertaId || !empresaId) return;
    setErro(null);
    const token = getToken();
    if (!token) return;

    setSalvando(true);
    try {
      const res = await fetch(
        `${API_URL}/api/empresas/${empresaId}/comandas/${comandaAbertaId}/itens/${itemId}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ quantidade: novaQuantidade }),
        }
      );

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível atualizar o item."));
        return;
      }

      await carregarTudo();
    } finally {
      setSalvando(false);
    }
  }

  async function removerItem(itemId: number) {
    if (salvando || !comandaAbertaId || !empresaId) return;
    setErro(null);
    const token = getToken();
    if (!token) return;

    setSalvando(true);
    try {
      const res = await fetch(
        `${API_URL}/api/empresas/${empresaId}/comandas/${comandaAbertaId}/itens/${itemId}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }
      );

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível remover o item."));
        return;
      }

      await carregarTudo();
    } finally {
      setSalvando(false);
    }
  }

  const comandaAberta = comandas.find((c) => c.id === comandaAbertaId) ?? null;
  const subtotalAberta = comandaAberta
    ? comandaAberta.itens.reduce((soma, i) => soma + subtotalDoItem(i), 0) + (comandaAberta.taxaEntrega ?? 0)
    : 0;
  const descontoDaComanda = calcularDescontoNoTotal(subtotalAberta, descontoTexto, tipoDesconto);
  // Total que a pessoa paga: já com o desconto (é o que vai para o Pix, o troco e o fiado).
  const totalAberta = Math.round((subtotalAberta - descontoDaComanda.desconto) * 100) / 100;
  const valorPago = Number(valorRecebido || "0");
  const faltante =
    formaPagamento === "Dinheiro" || formaPagamento === "Fiado" ? totalAberta - valorPago : 0;
  const trocoCalculado =
    formaPagamento === "Dinheiro" && valorRecebido && faltante <= 0 ? valorPago - totalAberta : null;
  const precisaDeCliente =
    formaPagamento === "Fiado" || (faltante > 0 && formaPagamento === "Dinheiro");
  const clienteFiadoSelecionado = clientes.find((c) => c.id === Number(clienteSelecionado));
  const fiadoSemTelefone =
    formaPagamento === "Fiado" && !!clienteFiadoSelecionado && !clienteFiadoSelecionado.telefone;

  async function fecharComanda() {
    if (salvando || !comandaAbertaId || !empresaId) return;
    setErro(null);
    const token = getToken();
    if (!token) return;

    if (precisaDeCliente && !clienteSelecionado) {
      setErro(
        formaPagamento === "Fiado"
          ? "Selecione o cliente que está comprando fiado."
          : "Selecione um cliente para registrar o valor que ficou faltando como fiado."
      );
      return;
    }

    if (formaPagamento === "Fiado" && !dataVencimento) {
      setErro("Informe a data de vencimento da venda fiado.");
      return;
    }

    setSalvando(true);
    try {
      const fecharNoServidor = (extra: Record<string, unknown> = {}) => fetch(
        `${API_URL}/api/empresas/${empresaId}/comandas/${comandaAbertaId}/fechar`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            formaPagamento,
            clienteId: clienteSelecionado ? Number(clienteSelecionado) : null,
            valorRecebido:
              formaPagamento === "Dinheiro" || formaPagamento === "Fiado" ? valorPago : null,
            parcelas: formaPagamento === "Crédito" ? Number(parcelas || "1") : null,
            dataVencimento: formaPagamento === "Fiado" ? dataVencimento : null,
            formaPagamentoRecebimento: formaPagamento === "Fiado" && valorPago > 0 ? formaPagamentoRecebimento : null,
            desconto: descontoDaComanda.desconto > 0 ? descontoDaComanda.desconto : null,
            ...extra,
          }),
        }
      );
      let res = await fecharNoServidor();
      // Cliente com limite de fiado: a dona ou a gerente pode fechar passando do limite.
      if (res.status === 409) {
        const limite = await res.clone().json().catch(() => null);
        if (limite?.acimaDoLimite && limite.podeAutorizar && window.confirm(`${limite.mensagem}\n\nFechar mesmo assim?`)) {
          res = await fecharNoServidor({ autorizarAcimaDoLimite: true });
        }
      }

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível fechar a comanda."));
        return;
      }

      const data = await res.json().catch(() => null);
      const totalComanda = Number(data?.total ?? 0);
      const recebido = totalComanda - Number(data?.saldoDevedor ?? 0);
      // Insumo da ficha no estoque mínimo (ex.: whisky acabando): vai junto no aviso para repor.
      const estoqueBaixo = Array.isArray(data?.estoqueBaixo) && data.estoqueBaixo.length > 0 ? `Estoque baixo: ${data.estoqueBaixo.join(", ")}.` : undefined;
      if (formaPagamento === "Fiado" && recebido <= 0) avisarPagamento({ titulo: "Comanda no fiado registrada", valor: totalComanda, detalhe: ["Fica em Quem me deve até receber.", estoqueBaixo].filter(Boolean).join(" ") });
      else avisarPagamento({ valor: recebido > 0 ? recebido : totalComanda || undefined, forma: formaPagamento, detalhe: estoqueBaixo });

      esquecerDivisao(empresaId, comandaAbertaId);
      fecharDrawer();
      await carregarTudo();
    } finally {
      setSalvando(false);
    }
  }

  async function cancelarComanda() {
    if (salvando || !comandaAbertaId || !empresaId) return;
    if (!window.confirm("Cancelar esta comanda? Essa ação não pode ser desfeita.")) return;
    setErro(null);
    const token = getToken();
    if (!token) return;

    setSalvando(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas/${comandaAbertaId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível cancelar a comanda."));
        return;
      }

      esquecerDivisao(empresaId, comandaAbertaId);
      fecharDrawer();
      await carregarTudo();
    } finally {
      setSalvando(false);
    }
  }

  function alternarSelecao(id: number) {
    setSelecionadas((atual) =>
      atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]
    );
  }

  async function excluirSelecionadas() {
    if (salvando || !empresaId || selecionadas.length === 0) return;
    if (
      !window.confirm(
        `Cancelar ${selecionadas.length} ${selecionadas.length === 1 ? "comanda" : "comandas"}? Essa ação não pode ser desfeita.`
      )
    )
      return;
    setErro(null);
    const token = getToken();
    if (!token) return;

    setSalvando(true);
    try {
      await Promise.all(
        selecionadas.map((id) =>
          fetch(`${API_URL}/api/empresas/${empresaId}/comandas/${id}`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          })
        )
      );
      setSelecionadas([]);
      await carregarTudo();
    } finally {
      setSalvando(false);
    }
  }

  const comandasFiltradas = comandas.filter((c) => passaNoFiltro(c, filtro) && combina(busca, [String(c.numero), c.nomeCliente, c.endereco]));

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-5xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0">
        <PageHeader
          titulo="Comandas"
          acao={
            <div className="flex flex-wrap gap-2">
              <Link href="/entregas" className={botaoSecundario}>
                🛵 Entregas
              </Link>
              <Link href="/pedidos-online" className={botaoSecundario}>
                🌐 Pedidos pelo site
              </Link>
            </div>
          }
        />
        <AvisoCaixaFechado mostrar={!caixaLiberado} oQue="fechar comandas" />

        <div className={`${cardStyle} p-4 mb-4 flex flex-wrap gap-3 items-end`}>
          <div className="flex flex-col gap-1">
            <label className={labelStyle}>Nome do cliente (opcional)</label>
            <input
              value={nomeNovaComanda}
              onChange={(e) => setNomeNovaComanda(filtrarNomeDeItem(e.target.value))}
              placeholder="Ex: João"
              className={`${inputStyle} w-48`}
            />
          </div>
          <button data-ajuda="comanda-abrir" onClick={abrirComanda} disabled={salvando} className={botaoPrimario}>
            {salvando ? "Abrindo..." : "+ Abrir comanda"}
          </button>
        </div>

        {comandas.length > 0 && (
          <SearchInput
            value={busca}
            onChange={setBusca}
            placeholder="Buscar comanda (/ mostra todas)"
            className="mb-4 max-w-xs"
          />
        )}

        {comandas.length > 0 && (
          <div data-ajuda="comanda-filtro" className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar comandas">
            {FILTROS.map((f) => {
              const qtd = comandas.filter((c) => passaNoFiltro(c, f.chave)).length;
              return (
                <button
                  key={f.chave}
                  type="button"
                  onClick={() => setFiltro(f.chave)}
                  aria-pressed={filtro === f.chave}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    filtro === f.chave
                      ? "bg-indigo-600 text-white"
                      : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600"
                  }`}
                >
                  {f.rotulo} ({qtd})
                </button>
              );
            })}
          </div>
        )}

        {erro && !comandaAbertaId && <p className="text-sm text-red-600 mb-4">{erro}</p>}

        {selecionadas.length > 0 && (
          <div className={`${cardStyle} p-3 mb-4 flex items-center justify-between gap-3`}>
            <span className="text-sm">
              {selecionadas.length} {selecionadas.length === 1 ? "comanda selecionada" : "comandas selecionadas"}
            </span>
            <div className="flex gap-2">
              <button onClick={() => setSelecionadas([])} className={botaoTexto}>
                Limpar seleção
              </button>
              <button onClick={excluirSelecionadas} disabled={salvando} className={botaoPerigo}>
                Excluir selecionadas
              </button>
            </div>
          </div>
        )}

        {comandasFiltradas.length > 0 && selecionadas.length === 0 && (
          <p className="mb-2 text-xs text-black/60 dark:text-white/60">Toque na comanda para abrir. A caixinha no canto serve para marcar várias e apagar de uma vez.</p>
        )}

        {comandasFiltradas.length === 0 ? (
          <div className={`${cardStyle} py-6 px-4 text-center text-black/60 dark:text-white/55 text-sm`}>
            {carregando
              ? "Carregando..."
              : comandas.length === 0
              ? "Nenhuma comanda aberta."
              : "Nenhuma comanda encontrada pra essa busca."}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {comandasFiltradas.map((c) => {
              const total = c.itens.reduce((soma, i) => soma + subtotalDoItem(i), 0) + (c.taxaEntrega ?? 0);
              const qtdItens = c.itens.reduce((soma, i) => soma + i.quantidade, 0);
              const selecionada = selecionadas.includes(c.id);
              return (
                <div
                  key={c.id}
                  onClick={() => abrirDrawer(c)}
                  className={`${cardStyle} relative flex flex-col gap-1 p-4 pl-9 text-left cursor-pointer hover:shadow-md transition-all ${corDaSituacao(c)} ${
                    selecionada ? "border-indigo-500 ring-1 ring-indigo-500" : ""
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selecionada}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => alternarSelecao(c.id)}
                    className="absolute top-4 left-3 w-4 h-4 accent-indigo-600 cursor-pointer"
                    aria-label={`Selecionar comanda #${c.numero}`}
                  />
                  <span className="text-indigo-600 dark:text-indigo-400 font-bold text-lg">
                    #{c.numero}
                    {c.pedidosNaMesa && c.mesa ? ` · Mesa ${c.mesa}` : ""}
                  </span>
                  {avisoDaMesa(c) && <span className="text-xs font-bold text-rose-600 dark:text-rose-400">{avisoDaMesa(c)}</span>}
                  <span className="text-sm truncate">{c.nomeCliente ?? "Sem nome"}</span>
                  {c.origem === "Site" && (
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">🌐 Pelo site{resumoDoSite(c) ? ` · ${resumoDoSite(c)}` : ""}</span>
                  )}
                  <span className="text-xs text-black/60 dark:text-white/60">
                    {qtdItens} {qtdItens === 1 ? "item" : "itens"} · pedido às {horaCurta(c.dataAbertura)} ({haQuantoTempo(c.dataAbertura)})
                  </span>
                  {c.modo === "Entrega" && c.endereco && <span className="text-xs text-black/60 dark:text-white/60">📍 {c.endereco}</span>}
                  {c.modo === "Entrega" && c.etapa === "Pronto" && (
                    <span className={`text-xs font-semibold ${entregaAtrasada(c.saiuEm) ? "text-red-600" : "text-sky-700 dark:text-sky-400"}`}>
                      🛵 {c.entregador ?? "motoboy"} · saiu {haQuantoTempo(c.saiuEm)}
                      {entregaAtrasada(c.saiuEm) ? " · ⚠️ atrasado" : ""}
                    </span>
                  )}
                  {c.etapa === "Entregue" && <span className="text-xs font-semibold text-violet-700 dark:text-violet-400">Entregue, falta fechar</span>}
                  {c.origem === "Site" && (
                    <span className="text-xs font-bold">{seloDePagamento({ pagarPorPix: c.pagarPorPix, clienteAvisouPix: c.clienteAvisouPix, total }).texto}</span>
                  )}
                  <span className="font-semibold mt-1">{reais(total)}</span>
                  {c.pagarPorPix && !c.clienteAvisouPix && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        abrirDrawer(c);
                      }}
                      className="mt-1 inline-flex min-h-9 items-center justify-center rounded-xl bg-amber-100 px-3 text-xs font-semibold text-amber-950 hover:bg-amber-200 dark:bg-amber-400/20 dark:text-amber-50"
                    >
                      Pix pendente · Cobrar agora
                    </button>
                  )}
                  <span aria-hidden="true" className="mt-1 inline-flex min-h-9 items-center justify-center rounded-xl bg-indigo-50 px-3 text-xs font-semibold text-indigo-800 dark:bg-indigo-400/15 dark:text-indigo-100">
                    Abrir
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {comandaAberta && (
        <Drawer
          titulo={`Comanda #${comandaAberta.numero}`}
          subtitulo={`${comandaAberta.nomeCliente ?? "Sem nome"} · aberta às ${new Date(
            comandaAberta.dataAbertura
          ).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`}
          onFechar={fecharDrawer}
        >
          <div className="flex flex-col gap-4">
            {avisoDaMesa(comandaAberta) && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 p-3 text-sm space-y-2">
                <p className="font-bold text-rose-700 dark:text-rose-300">{avisoDaMesa(comandaAberta)}</p>
                {comandaAberta.chamadoEm && comandaAberta.chamado && <p>Chamou {haQuantoTempo(comandaAberta.chamadoEm)}.</p>}
                <div className="flex flex-wrap gap-2">
                  {comandaAberta.aguardandoAceite && (
                    <>
                      <button type="button" onClick={() => acaoDaMesa(comandaAberta, "aceitar")} className={botaoPrimario}>
                        Aceitar o pedido
                      </button>
                      <button type="button" onClick={() => recusarPedidoDaMesa(comandaAberta)} className={botaoTexto}>
                        Recusar
                      </button>
                    </>
                  )}
                  {comandaAberta.chamado && (
                    <button type="button" onClick={() => acaoDaMesa(comandaAberta, "atendido")} className={botaoSecundario}>
                      Já atendi
                    </button>
                  )}
                </div>
                {comandaAberta.aguardandoAceite && (
                  <p className="text-black/70 dark:text-white/70">Confira se tem alguém na mesa. Aceitar é só confirmar que o pedido é de verdade.</p>
                )}
              </div>
            )}
            {comandaAberta.origem === "Site" && (
              <div className="rounded-lg border border-emerald-600/30 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-sm space-y-1">
                <p className="font-medium">🌐 Pedido feito pelo cliente no site</p>
                {resumoDoSite(comandaAberta) && <p>{resumoDoSite(comandaAberta)}</p>}
                {comandaAberta.endereco && <p>Entregar em: {comandaAberta.endereco}</p>}
                <p className="font-bold">{seloDePagamento({ pagarPorPix: comandaAberta.pagarPorPix, clienteAvisouPix: comandaAberta.clienteAvisouPix, total: totalAberta }).texto}</p>
                {comandaAberta.celular && (
                  <p className="flex flex-wrap items-center gap-2">
                    <span>Cliente: {mostrarTelefone(comandaAberta.celular)}</span>
                    <a href={`tel:${comandaAberta.celular.replace(/\D/g, "")}`} className={botaoTexto}>Ligar</a>
                    {criarLinkWhatsApp(comandaAberta.celular) && (
                      <a href={criarLinkWhatsApp(comandaAberta.celular)!} target="_blank" rel="noopener noreferrer" className={botaoTexto}>
                        WhatsApp do cliente
                      </a>
                    )}
                  </p>
                )}
                {comandaAberta.celular && criarLinkWhatsApp(comandaAberta.celular) && (
                  // Como os apps de delivery: a cada etapa, a loja avisa o cliente com a mensagem pronta (é só tocar em enviar).
                  <a
                    href={criarLinkWhatsAppComTexto(comandaAberta.celular, mensagemDaEtapaParaOCliente({ numero: comandaAberta.numero, nomeCliente: comandaAberta.nomeCliente, loja: separarNomeEslogan(empresaNome).nome, etapa: comandaAberta.etapa ?? "Recebido", modo: comandaAberta.modo, motoboy: comandaAberta.entregador }))!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-3 text-sm font-semibold text-white"
                  >
                    💬 Avisar o cliente: {nomeDaEtapa(comandaAberta.etapa ?? "Recebido", comandaAberta.modo)}
                  </a>
                )}
                {avisoEntrega && <p className="font-medium text-violet-700 dark:text-violet-400">{avisoEntrega}</p>}
                {comandaAberta.observacao && <p>Obs.: {comandaAberta.observacao}</p>}
                {(comandaAberta.descontoFidelidade ?? 0) > 0 && (
                  <p className="font-medium">🎁 Fidelidade: o cliente ganhou {reais(comandaAberta.descontoFidelidade!)} de desconto (já está no fechamento).</p>
                )}
                {comandaAberta.pagarPorPix && (
                  <p className="text-black/70 dark:text-white/70">Confira no app do banco se o Pix caiu antes de fechar a comanda como Pix.</p>
                )}
                {empresaId && (
                  <div className="pt-2">
                    <EtapasDoPedido
                      empresaId={empresaId}
                      pedido={comandaAberta}
                      aoMudar={carregarTudo}
                      aoEntregar={() => setAvisoEntrega("Entregue e pagamento recebido: escolha a forma abaixo e toque em Fechar comanda.")}
                    />
                  </div>
                )}
              </div>
            )}
            {comandaAberta.itens.length > 0 && (
              // Imprimir o pedido (cozinha, balcão ou para o motoboy levar): folha da impressora térmica ou comum.
              <button
                type="button"
                className={`${botaoSecundario} w-full`}
                onClick={() => {
                  const c = comandaAberta;
                  const ok = imprimirPedido({
                    loja: separarNomeEslogan(empresaNome).nome,
                    numero: c.numero,
                    quando: c.dataAbertura,
                    nomeCliente: c.nomeCliente,
                    celular: c.celular ? mostrarTelefone(c.celular) : null,
                    comoRecebe: c.modo ? NOMES_DOS_MODOS[c.modo] + (c.mesa ? ` · mesa ${c.mesa}` : "") : c.mesa ? `Mesa ${c.mesa}` : null,
                    endereco: c.endereco,
                    itens: c.itens.map((i) => ({ nome: i.nome, quantidade: i.quantidade, subtotal: subtotalDoItem(i) })),
                    taxaEntrega: c.taxaEntrega,
                    desconto: descontoDaComanda.desconto,
                    total: totalAberta,
                    pagamento: c.origem === "Site" ? seloDePagamento({ pagarPorPix: c.pagarPorPix, clienteAvisouPix: c.clienteAvisouPix, total: totalAberta }).texto : null,
                    observacao: c.observacao,
                  });
                  if (!ok) setErro("O navegador bloqueou a janela de imprimir. Libere as janelas deste site e tente de novo.");
                }}
              >
                🖨️ Imprimir pedido
              </button>
            )}
            {comandaAberta.itens.length > 0 && (
              <div className="rounded-lg border border-black/10 dark:border-white/10 overflow-hidden">
                <table className="w-full text-sm">
                  <tbody>
                    {comandaAberta.itens.map((item) => (
                      <tr key={item.id} className="border-b border-black/5 dark:border-white/5 last:border-0">
                        <td className="py-2 px-3">{item.nome}</td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => alterarQuantidade(item.id, item.quantidade - 1)}
                              disabled={salvando}
                              className="w-6 h-6 flex items-center justify-center rounded bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 disabled:opacity-40"
                            >
                              −
                            </button>
                            <span className="w-5 text-center">{item.quantidade}</span>
                            <button
                              onClick={() => alterarQuantidade(item.id, item.quantidade + 1)}
                              disabled={salvando}
                              className="w-6 h-6 flex items-center justify-center rounded bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 disabled:opacity-40"
                            >
                              +
                            </button>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-medium">
                          {reais(subtotalDoItem(item))}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            onClick={() => removerItem(item.id)}
                            disabled={salvando}
                            className="text-red-600 hover:underline text-xs font-medium disabled:opacity-40"
                          >
                            remover
                          </button>
                        </td>
                      </tr>
                    ))}
                    {!!comandaAberta.taxaEntrega && comandaAberta.taxaEntrega > 0 && (
                      <tr className="border-t border-black/5 dark:border-white/10">
                        <td className="py-2 px-3">Taxa de entrega{comandaAberta.bairro ? ` (${comandaAberta.bairro})` : ""}</td>
                        <td />
                        <td className="py-2 px-3 text-right font-medium">{reais(comandaAberta.taxaEntrega)}</td>
                        <td />
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div data-ajuda="comanda-codigo" className="flex flex-col gap-1">
              <label className={labelStyle}>Produto</label>
              <CampoCodigoBarras
                ref={campoCodigo}
                aoLer={lerCodigo}
                cameraContinua
                placeholder="Procure pelo nome ou código (/ mostra todos)"
                tituloDaCamera="Passe os produtos da comanda"
                sugestoes={(t) => linhasDeProduto(produtos, t)}
                aoEscolher={escolherSugestao}
              />
              {produtoSelecionado && (
                <p className="mt-1 text-sm font-medium">
                  Escolhido: {produtos.find((p) => p.id === Number(produtoSelecionado))?.nome}
                </p>
              )}
              <div className="mt-2 flex flex-wrap gap-3 items-end">
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Qtd.</label>
                  <input
                    type="number"
                    min="1"
                    value={quantidade}
                    onChange={(e) => setQuantidade(e.target.value)}
                    className={`${inputStyle} w-20`}
                  />
                </div>
                <button onClick={adicionarItem} disabled={salvando || !produtoSelecionado} className={botaoSecundario}>
                  + Adicionar
                </button>
                {!produtoSelecionado && (
                  <p className="text-xs text-black/55 dark:text-white/50">Procure e toque no produto para poder adicionar. Digite / para ver todos.</p>
                )}
              </div>
            </div>

            {comandaAberta.itens.length > 0 && (
              <CampoDesconto
                id="comanda-desconto"
                texto={descontoTexto}
                tipo={tipoDesconto}
                erro={descontoDaComanda.erro}
                desconto={descontoDaComanda.desconto}
                aoMudarTexto={setDescontoTexto}
                aoMudarTipo={setTipoDesconto}
              />
            )}

            <div className="flex items-center justify-between rounded-lg bg-indigo-600/10 px-4 py-3">
              <span className="text-sm font-medium text-black/70 dark:text-white/70">Total</span>
              <span className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">
                {reais(totalAberta)}
              </span>
            </div>

            {empresaId && comandaAberta.itens.length > 0 && (
              <DividirConta
                key={comandaAberta.id}
                empresaId={empresaId}
                comandaId={comandaAberta.id}
                titulo={`Comanda #${comandaAberta.numero}${comandaAberta.nomeCliente ? ` · ${comandaAberta.nomeCliente}` : ""}`}
                itens={comandaAberta.itens.map((i) => ({ id: i.id, nome: i.nome, quantidade: i.quantidade, subtotal: subtotalDoItem(i) }))}
                desconto={descontoDaComanda.desconto}
                total={totalAberta}
              />
            )}

            <div className="border-t border-black/10 dark:border-white/10 pt-4 flex flex-col gap-3">
              <div className="flex flex-wrap gap-2 items-end">
                <div className="flex flex-col gap-1">
                  <label className={labelStyle}>Pagamento</label>
                  <select
                    value={formaPagamento}
                    onChange={(e) => setFormaPagamento(e.target.value)}
                    className={inputStyle}
                  >
                    <option value="PIX">PIX</option>
                    <option value="Dinheiro">Dinheiro</option>
                    <option value="Débito">Débito</option>
                    <option value="Crédito">Crédito</option>
                    <option value="Fiado">Fiado</option>
                  </select>
                </div>

                {formaPagamento === "PIX" && <PixNaHora valor={totalAberta} referencia={`COMANDA${comandaAberta.numero}`} />}
                {formaPagamento === "PIX" && (
                  <PixPeloWhatsApp
                    valor={totalAberta}
                    referencia={`COMANDA${comandaAberta.numero}`}
                    assunto="conta"
                    para={{ nome: comandaAberta.nomeCliente ?? null, telefone: comandaAberta.celular ?? null }}
                  />
                )}

                {formaPagamento === "Crédito" && (
                  <div className="flex flex-col gap-1">
                    <label className={labelStyle}>Parcelas</label>
                    <input
                      type="number"
                      min="1"
                      value={parcelas}
                      onChange={(e) => setParcelas(e.target.value)}
                      className={`${inputStyle} w-16`}
                    />
                  </div>
                )}

                {(formaPagamento === "Dinheiro" || formaPagamento === "Fiado") && (
                  <div className="flex flex-col gap-1">
                    <label className={labelStyle}>{formaPagamento === "Fiado" ? "Pago agora" : "Recebido"}</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={valorRecebido}
                      onChange={(e) => setValorRecebido(e.target.value)}
                      className={`${inputStyle} w-24`}
                    />
                  </div>
                )}

                {formaPagamento === "Fiado" && valorPago > 0 && (
                  <div className="flex flex-col gap-1">
                    <label className={labelStyle}>Forma do valor pago agora</label>
                    <select
                      value={formaPagamentoRecebimento}
                      onChange={(e) => setFormaPagamentoRecebimento(e.target.value)}
                      className={inputStyle}
                    >
                      <option value="Pix">PIX</option>
                      <option value="Dinheiro">Dinheiro</option>
                      <option value="CartaoCredito">Cartão de crédito</option>
                      <option value="CartaoDebito">Cartão de débito</option>
                      <option value="TransferenciaBancaria">Transferência bancária</option>
                      <option value="Outros">Outros</option>
                    </select>
                  </div>
                )}

                {(formaPagamento === "Fiado" || (formaPagamento === "Dinheiro" && faltante > 0)) && (
                  <div className="flex flex-col gap-1 flex-1 min-w-0">
                    <label className={labelStyle}>Cliente</label>
                    <select
                      value={clienteSelecionado}
                      onChange={(e) => setClienteSelecionado(e.target.value)}
                      className={`${inputStyle} w-full`}
                    >
                      <option value="">Selecione</option>
                      {clientes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {formaPagamento === "Fiado" && (
                  <div className="flex flex-col gap-1">
                    <label className={labelStyle}>Vencimento</label>
                    <div className="relative">
                      <input
                        type="date"
                        value={dataVencimento}
                        onChange={(e) => setDataVencimento(e.target.value)}
                        className={`${inputStyle} w-40 ${dataVencimento ? "pr-7" : ""}`}
                      />
                      {dataVencimento && (
                        <button
                          type="button"
                          onClick={() => setDataVencimento("")}
                          aria-label="Limpar data"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-black/60 dark:text-white/55 hover:text-black/70 dark:hover:text-white/70 hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {formaPagamento === "Fiado" && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 px-3 py-2 text-sm">
                  <p className="font-semibold text-red-700 dark:text-red-400 mb-1">🔴 Comanda fiado</p>
                  <div className="grid grid-cols-3 gap-2 text-black/70 dark:text-white/70">
                    <div>
                      <div className={labelStyle}>Cliente</div>
                      <div>{clienteFiadoSelecionado?.nome ?? "—"}</div>
                    </div>
                    <div>
                      <div className={labelStyle}>Valor</div>
                      <div>{reais((totalAberta - valorPago))}</div>
                    </div>
                    <div>
                      <div className={labelStyle}>Vencimento</div>
                      <div>
                        {dataVencimento
                          ? new Date(dataVencimento + "T00:00:00").toLocaleDateString("pt-BR")
                          : "—"}
                      </div>
                    </div>
                  </div>
                  {fiadoSemTelefone && (
                    <p className="text-amber-600 dark:text-amber-500 mt-2">
                      Este cliente não tem telefone cadastrado — não será possível cobrar pelo WhatsApp.
                    </p>
                  )}
                </div>
              )}

              {trocoCalculado !== null && (
                <p className="text-sm font-medium text-green-600">Troco: {reais(trocoCalculado)}</p>
              )}
              {faltante > 0 && formaPagamento === "Dinheiro" && (
                <p className="text-sm font-medium text-amber-600">
                  {clienteSelecionado
                    ? `Fica devendo: ${reais(faltante)}`
                    : `Falta ${reais(faltante)} — selecione um cliente pra registrar como fiado`}
                </p>
              )}
              {erro && <p className="text-sm text-red-600">{erro}</p>}

              <div className="flex gap-2">
                <button data-ajuda="comanda-fechar"
                  onClick={fecharComanda}
                  disabled={
                    comandaAberta.itens.length === 0 ||
                    salvando ||
                    (precisaDeCliente && !clienteSelecionado) ||
                    (formaPagamento === "Fiado" && !dataVencimento) ||
                    !!descontoDaComanda.erro
                  }
                  className={`${botaoPrimario} flex-1`}
                >
                  {salvando ? "Salvando..." : "Fechar comanda"}
                </button>
                <button onClick={cancelarComanda} disabled={salvando} className={botaoSecundario}>
                  Cancelar comanda
                </button>
              </div>
              {!salvando && (
                <PorQueDesligado
                  motivo={motivoDeFechar({ semItens: comandaAberta.itens.length === 0, oQue: "comanda", precisaDeCliente, temCliente: !!clienteSelecionado, fiado: formaPagamento === "Fiado", temVencimento: !!dataVencimento, erroNoValor: descontoDaComanda.erro })}
                />
              )}
            </div>
          </div>
        </Drawer>
      )}
      {codigoNovo && empresaId && (
        <CadastroRapidoPorCodigo
          empresaId={empresaId}
          codigo={codigoNovo}
          textoDoBotao="Cadastrar e pôr na comanda"
          onFechar={() => setCodigoNovo(null)}
          onCriado={async (novo) => {
            setCodigoNovo(null);
            setProdutos((atual) => [...atual, novo].sort((x, y) => x.nome.localeCompare(y.nome)));
            await lancarNaComanda(novo.id, 1);
          }}
        />
      )}
    </>
  );
}
