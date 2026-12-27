"use client";

import { reais } from "../../../lib/dinheiro";
import { Suspense, useEffect, useRef, useState, type KeyboardEvent as TeclaDoReact } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Nav from "../../_components/Nav";
import Modal from "../../_components/Modal";
import PageHeader from "../../_components/PageHeader";
import AvisoCaixaFechado from "../../_suave/caixa/AvisoCaixaFechado";
import { useCaixa } from "../../_suave/caixa/useCaixa";
import SearchInput from "../../_components/SearchInput";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, botaoTexto, cardStyle } from "../../_components/ui";
import { avisarPagamento } from "../../../lib/pagamentoOk";
import { API_URL, MODULO_INDISPONIVEL_MSG, moduloIndisponivel, textoSemResposta } from "../../../lib/api";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import CampoCodigoBarras, { type CampoCodigoBarrasRef } from "../../_components/CampoCodigoBarras";
import CadastroRapidoPorCodigo from "../../_components/CadastroRapidoPorCodigo";
import type { AvisoDaLeitura } from "../../_components/LeitorDeCodigo";
import { acharPorCodigo, buscarPorCodigoOuNome, mudarQuantidadeNoCarrinho, somarNoCarrinho, type ResultadoDaBusca } from "../../../lib/codigoBarras";
import { combina, linhasDeProduto } from "../../../lib/buscaRapida";
import { conferirPrecoCombinado, descontoEmReais, descontoPorValorFinal, lerValor } from "../../../lib/desconto";
import { textoDasFaixas, totalComFaixas, type FaixaPreco, type ItemDoCombo } from "../../../lib/combos";
import PixNaHora from "../../_suave/pix/PixNaHora";
import PixPeloWhatsApp from "../../_suave/pix/PixPeloWhatsApp";
import { conferirPagamentoFiado } from "../../../lib/pagamentoFiado";
import { lerValorRecebido, pareceCodigoDeBarras, soDinheiro } from "../../../lib/valorRecebido";
import { buscarPartesDoCep, mascaraCEP, mascaraTelefone, soDigitos } from "../../../lib/campos";
import {
  CHAVE_MODO_BALCAO,
  FORMA_DO_ATALHO,
  LETRA_DA_FORMA,
  atalhoDaTecla,
  desfazerUltimo,
  lerQuantidadeRapida,
  modoBalcaoLigado,
  unidadesNoCarrinho,
  type LinhaDoBalcao,
} from "../../../lib/modoBalcao";

interface Produto {
  id: number;
  nome: string;
  preco: number;
  codigoBarras?: string | null;
  ehCombo?: boolean;
  itensCombo?: ItemDoCombo[] | null;
  faixasPreco?: FaixaPreco[] | null;
}

interface Cliente {
  id: number;
  nome: string;
  telefone?: string | null;
}

interface ItemCarrinho {
  produtoId: number;
  nome: string;
  precoUnitario: number;
  quantidade: number;
}

interface ItemVenda {
  produtoId: number;
  quantidade: number;
  precoUnitario: number;
}

interface Venda {
  id: number;
  total: number;
  desconto?: number | null;
  formaPagamento: string;
  valorRecebido?: number | null;
  troco?: number | null;
  parcelas?: number | null;
  saldoDevedor?: number | null;
  clienteId?: number | null;
  clienteNome?: string | null;
  itens: ItemVenda[];
  data: string;
  cancelada?: boolean;
}

interface NotaFiscal {
  vendaId: number;
  status: string;
  mensagem?: string | null;
  chaveAcesso?: string | null;
  urlDanfe?: string | null;
}

const TEXTO_DA_NOTA: Record<string, string> = {
  NaoEmitida: "Cupom não emitido",
  Pendente: "Cupom pendente",
  Autorizada: "Cupom autorizado",
  Rejeitada: "Cupom recusado",
  Cancelada: "Cupom cancelado",
};

interface ItemSemEstoque {
  produtoId: number;
  produtoNome: string;
  quantidade: number;
}

type PeriodoSemEstoque = "dia" | "semana" | "mes";

const FORMAS_RECEBIMENTO = [
  { valor: "Pix", label: "PIX" },
  { valor: "Dinheiro", label: "Dinheiro" },
  { valor: "CartaoCredito", label: "Cartão de crédito" },
  { valor: "CartaoDebito", label: "Cartão de débito" },
  { valor: "TransferenciaBancaria", label: "Transferência bancária" },
  { valor: "Outros", label: "Outros" },
];

// Botões de pagamento do modo balcão, com as teclas de atalho de cada um.
const FORMAS_DO_BALCAO = [
  { valor: "PIX", rotulo: "Pix", tecla: "F4" },
  { valor: "Dinheiro", rotulo: "Dinheiro", tecla: "F6" },
  { valor: "Débito", rotulo: "Débito", tecla: "F7" },
  { valor: "Crédito", rotulo: "Crédito", tecla: "F8" },
  { valor: "Fiado", rotulo: "Fiado", tecla: "F9" },
];

// A lista de sugestões do balcão procura sem o "3*" da frente.
function textoSemQuantidade(texto: string) {
  const q = lerQuantidadeRapida(texto);
  return q.ok ? q.texto : texto;
}

async function mensagemDeErro(res: Response, padrao: string) {
  const data = await res.json().catch(() => null);
  return data?.mensagem ?? padrao;
}

export default function VendasPage() {
  return (
    <Suspense>
      <VendasConteudo />
    </Suspense>
  );
}

function VendasConteudo() {
  const searchParams = useSearchParams();
  // Igual ao balcão de verdade: sem caixa aberto, a venda não começa (a API também confere).
  const { liberado: caixaLiberado, recarregar: recarregarCaixa } = useCaixa();
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [vendas, setVendas] = useState<Venda[]>([]);
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([]);
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [modoEntrega, setModoEntrega] = useState<"Retirada" | "Entrega">("Retirada");
  const [cepEntrega, setCepEntrega] = useState("");
  const [enderecoEntrega, setEnderecoEntrega] = useState("");
  const [numeroEntrega, setNumeroEntrega] = useState("");
  const [bairroEntrega, setBairroEntrega] = useState("");
  const [cidadeEntrega, setCidadeEntrega] = useState("");
  const [telefoneEntrega, setTelefoneEntrega] = useState("");
  const [taxaEntrega, setTaxaEntrega] = useState("");
  const [motoboy, setMotoboy] = useState("");
  // CEP completo preenche endereço e bairro sozinho; o número a pessoa põe no campo ao lado.
  async function aoDigitarCepEntrega(valor: string) {
    const cep = mascaraCEP(valor);
    setCepEntrega(cep);
    if (soDigitos(cep).length !== 8) return;
    const partes = await buscarPartesDoCep(cep);
    if (!partes) return;
    if (partes.rua) setEnderecoEntrega(partes.rua);
    if (partes.bairro) setBairroEntrega(partes.bairro);
    setCidadeEntrega(partes.cidadeUf);
  }
  const [clienteSelecionado, setClienteSelecionado] = useState("");
  const [valorRecebido, setValorRecebido] = useState("");
  // Desconto na hora: preço combinado por produto (texto do campo) e desconto no total da venda.
  const [precosCombinados, setPrecosCombinados] = useState<Record<number, string>>({});
  const [editandoPreco, setEditandoPreco] = useState<number | null>(null);
  const [desconto, setDesconto] = useState("");
  const [tipoDesconto, setTipoDesconto] = useState<"R$" | "%" | "final">("R$");
  const [parcelas, setParcelas] = useState("1");
  const [dataVencimento, setDataVencimento] = useState("");
  const [formaPagamentoRecebimento, setFormaPagamentoRecebimento] = useState("Pix");
  const [erro, setErro] = useState<string | null>(null);
  const [avisoEstoque, setAvisoEstoque] = useState<string | null>(null);
  const [mensagemSucesso, setMensagemSucesso] = useState<{ texto: string; entrega: boolean } | null>(null);
  const jaPreencheuDaUrl = useRef(false);
  const [valorPagamento, setValorPagamento] = useState<Record<number, string>>({});
  const [formaPagamentoQuitacao, setFormaPagamentoQuitacao] = useState<Record<number, string>>({});
  // Aviso ao lado do "registrar" de cada venda fiado (valor vazio, zero, acima da dívida ou erro da API).
  const [erroPagamento, setErroPagamento] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [busca, setBusca] = useState("");
  const [filtroPagamento, setFiltroPagamento] = useState("");
  const [vendaDetalhe, setVendaDetalhe] = useState<Venda | null>(null);
  // Cancelar ou excluir pede um segundo toque de confirmação dentro da própria janela da venda.
  const [confirmarAcao, setConfirmarAcao] = useState<"cancelar" | "excluir" | null>(null);
  const [erroDetalhe, setErroDetalhe] = useState<string | null>(null);
  const [itensSemEstoque, setItensSemEstoque] = useState<ItemSemEstoque[]>([]);
  const [periodoSemEstoque, setPeriodoSemEstoque] = useState<PeriodoSemEstoque>("dia");
  // Cupom da venda que acabou de sair e do detalhe aberto (nota desligada também mostra o status, sem gastar).
  const [ultimaVendaId, setUltimaVendaId] = useState<number | null>(null);
  const [nota, setNota] = useState<NotaFiscal | null>(null);
  const [emitindoNota, setEmitindoNota] = useState(false);

  const [mostrarNovaVenda, setMostrarNovaVenda] = useState(false);
  const [interesseId, setInteresseId] = useState<number | null>(null);
  const [clienteInteresseNome, setClienteInteresseNome] = useState<string | null>(null);

  // Código lido (câmera, leitor USB ou digitado) que ainda não está em nenhum produto: abre o cadastro rápido.
  const [codigoNovo, setCodigoNovo] = useState<string | null>(null);
  const campoCodigo = useRef<CampoCodigoBarrasRef>(null);
  const [qtdBalcao, setQtdBalcao] = useState("1");
  const ultimaTeclaNaQtd = useRef(0);

  // Modo balcão: no computador (tela grande) a Nova venda vira um caixa de balcão, com busca sempre pronta,
  // total grande e atalhos. No celular só abre pelo botão. A escolha do botão fica guardada neste aparelho.
  const [tela, setTela] = useState({ largura: 0, altura: 0 });
  const [preferenciaModo, setPreferenciaModo] = useState<string | null>(null);
  const [avisoBalcao, setAvisoBalcao] = useState<string | null>(null);
  const [descontoAberto, setDescontoAberto] = useState(false);
  const [confirmandoSair, setConfirmandoSair] = useState(false);
  const [telaCheia, setTelaCheia] = useState(false);
  // O que cada leitura pôs no carrinho, para o Esc desfazer na ordem certa.
  const leiturasDoBalcao = useRef<LinhaDoBalcao[]>([]);
  const caixaDaBusca = useRef<HTMLDivElement>(null);
  // Lugar do pagamento: Enter com a busca vazia traz o cursor para cá; aqui uma letra escolhe e Enter fecha.
  const zonaPagamento = useRef<HTMLElement>(null);
  const [noPagamento, setNoPagamento] = useState(false);
  const teclaDoBalcao = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    const medir = () => setTela({ largura: window.innerWidth, altura: window.innerHeight });
    medir();
    try {
      setPreferenciaModo(localStorage.getItem(CHAVE_MODO_BALCAO));
    } catch {
      /* sem armazenamento: vale o padrão da tela */
    }
    window.addEventListener("resize", medir);
    const tecla = (e: KeyboardEvent) => teclaDoBalcao.current(e);
    // Na fase de captura: o atalho chega antes de qualquer campo ou componente da tela (a busca, o Pix...).
    window.addEventListener("keydown", tecla, true);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("keydown", tecla, true);
    };
  }, []);

  const [clienteNovoAberto, setClienteNovoAberto] = useState(false);
  const [clienteNovoNome, setClienteNovoNome] = useState("");
  const [clienteNovoTelefone, setClienteNovoTelefone] = useState("");
  const [salvandoClienteNovo, setSalvandoClienteNovo] = useState(false);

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

      const [resProdutos, resVendas, resClientes] = await Promise.all([
        fetch(`${API_URL}/api/empresas/${empresa.id}/produtos`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/empresas/${empresa.id}/vendas`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/empresas/${empresa.id}/clientes`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (moduloIndisponivel(resVendas)) {
        setErro(MODULO_INDISPONIVEL_MSG);
        return;
      }

      setProdutos(await resProdutos.json());
      setVendas(await resVendas.json());
      setClientes(await resClientes.json());
      await carregarSemEstoque(empresa.id, periodoSemEstoque);
      preencherAPartirDaUrl();
    } finally {
      setCarregando(false);
    }
  }

  // Chegando de um Interesse já vem tudo escolhido — só falta o pagamento.
  function preencherAPartirDaUrl() {
    // Só na abertura da tela: recarregar depois de finalizar não pode reabrir a Nova venda (?nova=1).
    if (jaPreencheuDaUrl.current) return;
    jaPreencheuDaUrl.current = true;
    const idInteresse = searchParams.get("interesseId");
    const clienteId = searchParams.get("clienteId");
    const produtoId = searchParams.get("produtoId");
    const produtoNome = searchParams.get("produtoNome");
    const produtoPreco = searchParams.get("produtoPreco");

    if (idInteresse && clienteId && produtoId && produtoNome && produtoPreco) {
      setInteresseId(Number(idInteresse));
      setClienteInteresseNome(searchParams.get("clienteNome"));
      setClienteSelecionado(clienteId);
      setCarrinho([
        {
          produtoId: Number(produtoId),
          nome: produtoNome,
          precoUnitario: Number(produtoPreco),
          quantidade: 1,
        },
      ]);
      setMostrarNovaVenda(true);
    } else if (searchParams.get("nova") === "1") {
      setMostrarNovaVenda(true);
    }
  }

  async function carregarSemEstoque(idEmpresa: number, periodo: PeriodoSemEstoque) {
    const token = getToken();
    if (!token) return;
    const res = await fetch(
      `${API_URL}/api/empresas/${idEmpresa}/vendas/sem-estoque?periodo=${periodo}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) setItensSemEstoque(await res.json());
  }

  useEffect(() => {
    carregarTudo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (empresaId) carregarSemEstoque(empresaId, periodoSemEstoque);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodoSemEstoque]);

  // Campo "Qtd" do balcão: vale para o próximo produto, quando não tem "3*" na frente. Depois volta para 1.
  function comQtdDoCampo<T extends { ok: boolean }>(q: T, texto: string): T {
    if (!q.ok || /^\s*\d+\s*\*/.test(texto)) return q;
    const n = Number(qtdBalcao);
    return Number.isInteger(n) && n > 1 ? { ...q, quantidade: n } : q;
  }

  // Teclas no campo "Qtd": Enter, Tab ou * levam para a busca. O leitor USB digita muito rápido;
  // se ele começar a "digitar" aqui, o código vai para a busca e a quantidade fica.
  function teclaNaQtd(e: TeclaDoReact<HTMLInputElement>) {
    const agora = performance.now();
    const rapido = agora - ultimaTeclaNaQtd.current < 35;
    ultimaTeclaNaQtd.current = agora;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" || e.key === "*" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      if (!qtdBalcao) setQtdBalcao("1");
      campoCodigo.current?.focar();
      return;
    }
    if (e.key.length !== 1) return;
    const valor = e.currentTarget.value;
    const ehDigito = /\d/.test(e.key);
    if (!ehDigito || (valor && rapido) || (ehDigito && valor.length >= 4 && e.currentTarget.selectionStart === e.currentTarget.selectionEnd)) {
      e.preventDefault();
      // Tecla rápida: a anterior também era do leitor, então volta para a busca junto.
      const levar = valor && rapido && ehDigito ? valor.slice(-1) : "";
      if (levar) setQtdBalcao(valor.slice(0, -1) || "1");
      campoCodigo.current?.escrever(levar + e.key);
    }
  }

  // ── Pôr produto na venda ─────────────────────────────────────────────────────
  // Nos dois jeitos (tela simples e balcão): Enter com código ou nome, leitura da câmera ou toque na sugestão
  // já põem o produto na lista. "3*" na frente põe 3. Mais unidades depois: + e − na linha.
  function porNoCarrinhoDoBalcao(produto: Produto, quantidade: number): AvisoDaLeitura {
    setQtdBalcao("1");
    const qtdAntes = carrinho.find((i) => i.produtoId === produto.id)?.quantidade ?? 0;
    setCarrinho((atual) => somarNoCarrinho(atual, produto, quantidade));
    leiturasDoBalcao.current = [...leiturasDoBalcao.current, { produtoId: produto.id, quantidade }];
    setAvisoBalcao(null);
    setMensagemSucesso(null);
    return { texto: `✓ ${quantidade > 1 ? `${quantidade} × ` : ""}${produto.nome} (${qtdAntes + quantidade} na venda)`, tipo: "ok" };
  }

  // No balcão, Enter já põe o produto na venda (código, leitor USB ou nome). "3*" na frente põe 3.
  function lerNoBalcao(codigo: string, digitado?: string): AvisoDaLeitura {
    const q = comQtdDoCampo(lerQuantidadeRapida(digitado ?? codigo), digitado ?? codigo);
    if (!q.ok) return { texto: q.erro, tipo: "erro" };
    const busca: ResultadoDaBusca<Produto> =
      digitado === undefined
        ? (() => {
            const p = acharPorCodigo(produtos, codigo);
            return p ? { tipo: "produto", produto: p, porNome: false } : { tipo: "codigoNovo", codigo };
          })()
        : buscarPorCodigoOuNome(produtos, q.texto);
    if (busca.tipo === "varios") {
      const nomes = busca.produtos.slice(0, 3).map((p) => p.nome).join(", ");
      return { texto: `Achei ${busca.produtos.length} produtos: ${nomes}. Use as setas ↓ ↑ e aperte Enter.`, tipo: "erro", manter: true };
    }
    if (busca.tipo === "nada") return { texto: `Não achei produto com "${q.texto}". Confira o nome ou o código.`, tipo: "erro" };
    if (busca.tipo === "codigoNovo") {
      campoCodigo.current?.fecharCamera();
      setCodigoNovo(busca.codigo);
      return { texto: `Código ${busca.codigo} ainda não está cadastrado.`, tipo: "erro" };
    }
    return porNoCarrinhoDoBalcao(busca.produto, q.quantidade);
  }

  function escolherNoBalcao(produtoId: number, digitado?: string): AvisoDaLeitura {
    const produto = produtos.find((p) => p.id === produtoId);
    if (!produto) return { texto: "Esse produto não está mais na lista. Atualize a tela.", tipo: "erro" };
    const q = comQtdDoCampo(lerQuantidadeRapida(digitado), digitado ?? "");
    return porNoCarrinhoDoBalcao(produto, q.ok ? q.quantidade : 1);
  }

  function desfazerNoBalcao() {
    const r = desfazerUltimo(carrinho, leiturasDoBalcao.current);
    leiturasDoBalcao.current = r.pilha;
    if (!r.tirado) {
      setAvisoBalcao("A venda ainda não tem itens.");
      return;
    }
    const nome = carrinho.find((i) => i.produtoId === r.tirado!.produtoId)?.nome ?? "item";
    setCarrinho(r.carrinho);
    campoCodigo.current?.limparAviso();
    setAvisoBalcao(`Tirei ${r.tirado.quantidade} × ${nome}.`);
  }

  function escolherFormaNoBalcao(forma: string) {
    setFormaPagamento(forma);
    setErro(null);
    // Dinheiro: o cursor já vai para o valor recebido, para calcular o troco.
    if (forma === "Dinheiro") setTimeout(() => document.getElementById("venda-valor-recebido")?.focus(), 50);
    // Fiado: o cursor já vai para a escolha do cliente, que o fiado pede.
    if (forma === "Fiado") setTimeout(() => (document.querySelector("[data-faixa-entrega] select") as HTMLSelectElement | null)?.focus(), 50);
  }

  function escolherModo(modo: "balcao" | "simples") {
    try {
      localStorage.setItem(CHAVE_MODO_BALCAO, modo);
    } catch {
      /* sem armazenamento: vale só nesta visita */
    }
    setPreferenciaModo(modo);
  }

  function removerDoCarrinho(produtoId: number) {
    setCarrinho((atual) => atual.filter((i) => i.produtoId !== produtoId));
  }

  // Subtotal com o preço por quantidade ("2 por R$ 25"), igual ao que a API cobra.
  const subtotalNormal = (item: ItemCarrinho) =>
    totalComFaixas(item.precoUnitario, produtos.find((p) => p.id === item.produtoId)?.faixasPreco, item.quantidade);
  // Preço combinado com o cliente para esse produto, quando é válido (só pode baixar o preço).
  const precoCombinado = (item: ItemCarrinho) => {
    const valor = lerValor(precosCombinados[item.produtoId]);
    return conferirPrecoCombinado(valor, subtotalNormal(item), item.quantidade).valido ? valor : null;
  };
  const subtotalDoItem = (item: ItemCarrinho) => {
    const combinado = precoCombinado(item);
    return combinado !== null ? Math.round(combinado * item.quantidade * 100) / 100 : subtotalNormal(item);
  };
  const subtotalCarrinho = carrinho.reduce((soma, item) => soma + subtotalDoItem(item), 0);
  // "Valor final": a dona digita quanto vai cobrar e o desconto sai da conta (total - valor final).
  const porValorFinal = descontoPorValorFinal(subtotalCarrinho, tipoDesconto === "final" ? lerValor(desconto) : null);
  const erroValorFinal = tipoDesconto === "final" ? porValorFinal.erro : null;
  const descontoGeral = tipoDesconto === "final"
    ? porValorFinal.desconto
    : descontoEmReais(subtotalCarrinho, lerValor(desconto), tipoDesconto);
  const descontoTotal = Math.round((carrinho.reduce((s, i) => s + subtotalNormal(i), 0) - subtotalCarrinho + descontoGeral) * 100) / 100;
  const totalCarrinho = Math.round((subtotalCarrinho - descontoGeral) * 100) / 100;

  // Dinheiro: campo vazio é o valor exato (sem troco). Troco só quando digitam mais; menos que o total pergunta antes.
  const leituraRecebido = formaPagamento === "Dinheiro" ? lerValorRecebido(valorRecebido, totalCarrinho) : null;
  const valorPago =
    formaPagamento === "Fiado"
      ? lerValor(valorRecebido) ?? 0
      : leituraRecebido?.tipo === "troco" || leituraRecebido?.tipo === "falta"
        ? leituraRecebido.recebido
        : totalCarrinho;

  // Quanto falta pagar, quando a forma de pagamento permite pagamento parcial
  // (Dinheiro com valor menor que o total, ou Fiado) — o restante vira dívida do cliente.
  const faltante =
    formaPagamento === "Fiado"
      ? totalCarrinho - valorPago
      : leituraRecebido?.tipo === "falta"
        ? leituraRecebido.falta
        : 0;

  const trocoCalculado = leituraRecebido?.tipo === "troco" ? leituraRecebido.troco : null;

  // O que está escrito no "Valor recebido" e não serve como dinheiro (código bipado no lugar errado, número enorme).
  const erroDoRecebido =
    leituraRecebido?.tipo === "codigo"
      ? "Isso no Valor recebido parece um código de barras. Apague e digite o valor em reais."
      : leituraRecebido?.tipo === "alto"
        ? "O valor recebido ficou alto demais. Confira se digitou certo."
        : leituraRecebido?.tipo === "invalido"
          ? "Confira o valor recebido: use só números, como 20,70."
          : formaPagamento === "Fiado" && pareceCodigoDeBarras(valorRecebido)
            ? "Isso no Valor pago parece um código de barras. Apague e digite o valor em reais."
            : null;

  const precisaDeCliente =
    formaPagamento === "Fiado" || (faltante > 0 && formaPagamento === "Dinheiro");

  const clienteFiadoSelecionado = clientes.find((c) => c.id === Number(clienteSelecionado));
  const fiadoSemTelefone = formaPagamento === "Fiado" && !!clienteFiadoSelecionado && !clienteFiadoSelecionado.telefone;

  // O que ainda falta para fechar a venda (null quando já pode). Vale para o botão e para o F2.
  const motivoParaNaoFinalizar =
    carrinho.length === 0
      ? "Bipe ou procure um produto para começar a venda."
      : erroDoRecebido
        ? erroDoRecebido
      : leituraRecebido?.tipo === "falta" && !clienteSelecionado
        ? `Recebeu ${reais(leituraRecebido.recebido)}, faltam ${reais(leituraRecebido.falta)}. Corrija o valor ou escolha um cliente para anotar no fiado.`
      : precisaDeCliente && !clienteSelecionado
        ? "Escolha o cliente para poder finalizar."
        : formaPagamento === "Fiado" && !dataVencimento
          ? "Informe a data de vencimento do fiado para poder finalizar."
          : erroValorFinal ?? null;
  const naoPodeFinalizar = salvando || motivoParaNaoFinalizar !== null;

  const modoBalcao = modoBalcaoLigado(tela.largura, tela.altura, preferenciaModo) && !interesseId;
  const balcaoNaTela = modoBalcao && mostrarNovaVenda && caixaLiberado;

  // manterAberta: a venda saiu pelo botão do Pix no WhatsApp, então a tela fica aberta com o aviso de que mandou.
  // Devolve o número e o total que o servidor gravou (o link do Pix sai com esse total), ou null se não registrou.
  async function finalizarVenda(manterAberta = false): Promise<{ id: number; total: number } | null> {
    if (salvando) return null;
    setErro(null);
    setMensagemSucesso(null);
    const token = getToken();
    if (!token || !empresaId || carrinho.length === 0) return null;

    if (precisaDeCliente && !clienteSelecionado) {
      setErro(
        formaPagamento === "Fiado"
          ? "Selecione o cliente que está comprando fiado."
          : "Selecione um cliente para registrar o valor que ficou faltando como fiado."
      );
      return null;
    }

    if (formaPagamento === "Fiado" && !dataVencimento) {
      setErro("Informe a data de vencimento da venda fiado.");
      return null;
    }

    if (erroDoRecebido) {
      setErro(erroDoRecebido);
      return null;
    }

    // Dinheiro a menos com cliente escolhido: o resto vai para o fiado, mas só se a pessoa confirmar.
    if (leituraRecebido?.tipo === "falta") {
      const nome = clientes.find((c) => c.id === Number(clienteSelecionado))?.nome ?? "do cliente";
      if (!window.confirm(`Recebeu ${reais(leituraRecebido.recebido)} de ${reais(totalCarrinho)}.\n\nAnotar os ${reais(leituraRecebido.falta)} que faltam no fiado de ${nome}?`)) return null;
    }

    if (comandasHabilitadas && modoEntrega === "Entrega" && (!enderecoEntrega.trim() || !numeroEntrega.trim() || !bairroEntrega.trim() || !telefoneEntrega.trim())) {
      setErro("Para entrega, informe endereço, número, bairro e telefone do cliente.");
      return null;
    }

    setSalvando(true);
    setAvisoEstoque(null);
    try {
      // Entrega lançada no caixa (telefone/WhatsApp): vira comanda aberta e cai em Entregas;
      // o pagamento é fechado na comanda ao entregar, igual ao pedido do site.
      if (comandasHabilitadas && modoEntrega === "Entrega" && !interesseId) {
        const resEntrega = await fetch(`${API_URL}/api/empresas/${empresaId}/comandas`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            nomeCliente: clientes.find((c) => String(c.id) === clienteSelecionado)?.nome ?? null,
            modo: "Entrega",
            celular: telefoneEntrega.trim(),
            endereco: `${enderecoEntrega.trim()}, ${numeroEntrega.trim()} - ${bairroEntrega.trim()}${cidadeEntrega ? `, ${cidadeEntrega}` : ""}${cepEntrega ? ` - CEP ${cepEntrega}` : ""}`,
            entregador: motoboy.trim() || null,
            observacao: taxaEntrega.trim() ? `Taxa de entrega: R$ ${taxaEntrega.trim()}` : null,
            itens: carrinho.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade })),
          }),
        });
        if (!resEntrega.ok) {
          setErro(await mensagemDeErro(resEntrega, "Não foi possível lançar a entrega."));
          return null;
        }
        const comanda = await resEntrega.json().catch(() => null);
        setCarrinho([]); setCepEntrega(""); setEnderecoEntrega(""); setNumeroEntrega(""); setBairroEntrega(""); setCidadeEntrega(""); setTelefoneEntrega(""); setTaxaEntrega(""); setMotoboy("");
        setModoEntrega("Retirada");
        setFormaPagamento("PIX");
        if (!manterAberta) setMostrarNovaVenda(false);
        setMensagemSucesso({ texto: `Entrega lançada${comanda?.numero ? ` (comanda nº ${comanda.numero})` : ""} — Total: R$ ${totalCarrinho.toFixed(2).replace(".", ",")}. Acompanhe em Entregas.`, entrega: true });
        await carregarTudo();
        recarregarCaixa();
        return { id: Number(comanda?.id ?? 0), total: totalCarrinho };
      }

      // Venda que veio de um Interesse usa o endpoint que já cuida de marcar
      // o interesse como vendido — o restante (cobrança, estoque) é o mesmo.
      const url = interesseId
        ? `${API_URL}/api/empresas/${empresaId}/interesses/${interesseId}/converter`
        : `${API_URL}/api/empresas/${empresaId}/vendas`;

      const corpo = interesseId
        ? {
            formaPagamento,
            valorRecebido: formaPagamento === "Fiado" ? valorPago : formaPagamento === "Dinheiro" && leituraRecebido?.tipo !== "exato" ? valorPago : null,
            parcelas: formaPagamento === "Crédito" ? Number(parcelas || "1") : null,
            dataVencimento: formaPagamento === "Fiado" ? dataVencimento : null,
            formaPagamentoRecebimento: formaPagamento === "Fiado" && valorPago > 0 ? formaPagamentoRecebimento : null,
          }
        : {
            formaPagamento,
            clienteId: clienteSelecionado ? Number(clienteSelecionado) : null,
            valorRecebido: formaPagamento === "Fiado" ? valorPago : formaPagamento === "Dinheiro" && leituraRecebido?.tipo !== "exato" ? valorPago : null,
            parcelas: formaPagamento === "Crédito" ? Number(parcelas || "1") : null,
            dataVencimento: formaPagamento === "Fiado" ? dataVencimento : null,
            formaPagamentoRecebimento: formaPagamento === "Fiado" && valorPago > 0 ? formaPagamentoRecebimento : null,
            itens: carrinho.map((i) => ({
              produtoId: i.produtoId,
              quantidade: i.quantidade,
              precoUnitario: precoCombinado(i),
            })),
            desconto: descontoGeral > 0 ? descontoGeral : null,
          };

      const enviar = (extra: Record<string, unknown> = {}) =>
        fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ...corpo, ...extra }),
        });
      let res = await enviar();

      // Depósito ligado: falta estoque. A dona ou a gerente pode confirmar e vender mesmo assim.
      if (res.status === 409 && !interesseId) {
        const falta = await res.clone().json().catch(() => null);
        if (falta?.faltaEstoque && falta.podeAutorizar && window.confirm(`${falta.mensagem}\n\nVender mesmo assim?`)) {
          res = await enviar({ autorizarSemEstoque: true });
        }
        // Cliente com limite de fiado: a dona ou a gerente pode vender passando do limite.
        if (res.status === 409) {
          const limite = await res.clone().json().catch(() => null);
          if (limite?.acimaDoLimite && limite.podeAutorizar && window.confirm(`${limite.mensagem}\n\nVender mesmo assim?`)) {
            res = await enviar({ autorizarSemEstoque: falta?.faltaEstoque ? true : undefined, autorizarAcimaDoLimite: true });
          }
        }
      }

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível registrar a venda."));
        return null;
      }

      const data = await res.json().catch(() => null);
      const avisoNegativo = data?.estoqueNegativo?.length > 0
        ? ` Atenção: estoque ficou negativo para ${data.estoqueNegativo.join(", ")}.`
        : "";
      // Insumo da ficha (ou produto) no estoque mínimo: avisa na hora para repor.
      const avisoBaixo = data?.estoqueBaixo?.length > 0
        ? ` Estoque baixo: ${data.estoqueBaixo.join(", ")}.`
        : "";

      // Confirmação para o caixa: só depois que o servidor gravou. Venda no fiado sem entrada ainda não é pagamento.
      const totalVenda = Number(data?.total ?? 0);
      const recebido = totalVenda - Number(data?.saldoDevedor ?? 0);
      if (formaPagamento === "Fiado" && recebido <= 0) avisarPagamento({ titulo: "Venda no fiado registrada", valor: totalVenda, detalhe: "Fica em Quem me deve até receber." });
      else avisarPagamento({ valor: recebido > 0 ? recebido : totalVenda || undefined, forma: formaPagamento });

      setCarrinho([]);
      setFormaPagamento("PIX");
      setTipoDesconto("R$");
      setModoEntrega("Retirada");
      setValorRecebido("");
      setPrecosCombinados({});
      setEditandoPreco(null);
      setDesconto("");
      setParcelas("1");
      setClienteSelecionado("");
      setDataVencimento("");
      if (!manterAberta) setMostrarNovaVenda(false);
      if (interesseId) {
        setInteresseId(null);
        setClienteInteresseNome(null);
        router.replace("/vendas");
      }
      if (data?.id) {
        setUltimaVendaId(Number(data.id));
        setNota({ vendaId: Number(data.id), status: "NaoEmitida" });
      }
      const totalFinal = totalVenda > 0 ? totalVenda : totalCarrinho;
      // Onde a loja também entrega, a confirmação diz que esta foi retirada (entrega vira comanda, acima).
      const comoRecebe = comandasHabilitadas && !interesseId ? " (retirada no balcão)" : "";
      const textoDoDesconto = descontoTotal > 0 && !interesseId ? ` Desconto: R$ ${descontoTotal.toFixed(2).replace(".", ",")}.` : "";
      setMensagemSucesso({ texto: `Venda finalizada${comoRecebe} — Total: R$ ${totalFinal.toFixed(2).replace(".", ",")}.${textoDoDesconto}${avisoNegativo}${avisoBaixo}`, entrega: false });
      await carregarTudo();
      recarregarCaixa();
      return data?.id ? { id: Number(data.id), total: totalFinal } : null; // vinda de Interesse: a API não devolve o total
    } finally {
      setSalvando(false);
    }
  }

  // O balcão cobre a tela toda: a página de trás não rola, e a tela cheia do navegador acompanha o botão.
  useEffect(() => {
    if (!balcaoNaTela) return;
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const aoMudar = () => setTelaCheia(!!document.fullscreenElement);
    aoMudar();
    document.addEventListener("fullscreenchange", aoMudar);
    return () => {
      document.body.style.overflow = antes;
      document.removeEventListener("fullscreenchange", aoMudar);
    };
  }, [balcaoNaTela]);

  function alternarTelaCheia() {
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.();
    } catch {
      /* navegador sem tela cheia: o caixa já ocupa a janela toda */
    }
    campoCodigo.current?.focar();
  }

  // Sair do caixa volta para a tela de Vendas. Com itens na venda, pergunta antes, para não perder sem querer.
  function sairDoBalcao() {
    if (carrinho.length > 0 && !confirmandoSair) {
      setConfirmandoSair(true);
      return;
    }
    setConfirmandoSair(false);
    try {
      if (document.fullscreenElement) void document.exitFullscreen();
    } catch {
      /* nada */
    }
    setMostrarNovaVenda(false);
    setCarrinho([]);
    leiturasDoBalcao.current = [];
    setAvisoBalcao(null);
    setInteresseId(null);
    setClienteInteresseNome(null);
    setClienteSelecionado("");
    router.replace("/vendas");
  }

  // Enter no "Valor recebido" do balcão: fecha a venda. Se o que entrou ali foi um código bipado
  // (o cursor estava no dinheiro), o código vai para a lista e o campo fica limpo.
  function enterNoRecebido() {
    if (pareceCodigoDeBarras(valorRecebido)) {
      const codigo = valorRecebido.trim();
      setValorRecebido("");
      setErro(null);
      const aviso = lerNoBalcao(codigo);
      setAvisoBalcao(aviso?.texto ?? null);
      campoCodigo.current?.focar();
      return;
    }
    void fecharNoBalcao();
  }

  // No balcão a Nova venda fica aberta depois de fechar: o próximo cliente já pode ser bipado.
  async function fecharNoBalcao() {
    if (naoPodeFinalizar) {
      if (motivoParaNaoFinalizar) setAvisoBalcao(motivoParaNaoFinalizar);
      return;
    }
    setAvisoBalcao(null);
    const venda = await finalizarVenda(true);
    if (venda) {
      leiturasDoBalcao.current = [];
      campoCodigo.current?.limparAviso();
    }
    campoCodigo.current?.focar();
  }

  // Teclas do balcão. Fica num ref para a escuta do teclado (ligada uma vez) usar sempre o estado mais novo.
  useEffect(() => {
    teclaDoBalcao.current = (e: KeyboardEvent) => {
      if (!modoBalcao || !mostrarNovaVenda || !caixaLiberado || codigoNovo !== null) return;
      // Janela aberta por cima (cadastro rápido, câmera, ajuda, Pix): as teclas são dela.
      if (document.querySelector('[role="dialog"]:not([aria-modal="false"])')) return;
      // O cartão do tour fica por cima sem travar a tela, mas o Esc é dele (fecha o tour).
      if (e.key === "Escape" && document.querySelector('[role="dialog"]')) return;
      const alvo = e.target instanceof HTMLElement ? e.target : null;
      const naBusca = !!alvo && !!caixaDaBusca.current?.contains(alvo);
      const editavel = !!alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT" || alvo.isContentEditable);
      // No lugar do pagamento (sem campo nem botão com o cursor), Enter fecha a venda.
      if (e.key === "Enter" && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && alvo === zonaPagamento.current) {
        e.preventDefault();
        e.stopPropagation();
        void fecharNoBalcao();
        return;
      }
      // O "Valor recebido" só aceita números: lá as letras P, D, B, C e F também trocam o pagamento.
      const noDinheiro = alvo?.id === "venda-valor-recebido";
      const acao = atalhoDaTecla(e, editavel && !naBusca, !editavel || noDinheiro);
      if (!acao) {
        // Letra ou número com o cursor fora dos campos (ex.: depois de clicar num botão): volta para a busca,
        // para o leitor USB nunca "digitar no nada".
        if (!editavel && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) campoCodigo.current?.focar();
        return;
      }
      // Esc com texto na busca só apaga o texto (quem faz isso é o próprio campo).
      if (acao === "desfazer" && naBusca && alvo instanceof HTMLInputElement && alvo.value) return;
      // O atalho é nosso: nenhum campo recebe a mesma tecla (senão o Enter do troco fecharia a venda duas vezes).
      e.preventDefault();
      e.stopPropagation();
      if (acao === "finalizar") void fecharNoBalcao();
      else if (acao === "buscar") campoCodigo.current?.focar();
      else if (acao === "desfazer") desfazerNoBalcao();
      else if (FORMA_DO_ATALHO[acao]) escolherFormaNoBalcao(FORMA_DO_ATALHO[acao]!);
    };
  });

  // O cliente ganhou WhatsApp pela tela do Pix: a lista já mostra o número sem recarregar.
  function guardarTelefone(clienteId: number, telefone: string) {
    setClientes((atual) => atual.map((c) => (c.id === clienteId ? { ...c, telefone } : c)));
  }

  async function salvarClienteNovo() {
    if (!empresaId || salvandoClienteNovo || !clienteNovoNome.trim()) return;
    const token = getToken();
    if (!token) return;
    setSalvandoClienteNovo(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/clientes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nome: clienteNovoNome.trim(), telefone: clienteNovoTelefone.trim() || null }),
      });
      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível cadastrar o cliente."));
        return;
      }
      const novoCliente = await res.json();
      setClientes((atual) => [...atual, novoCliente].sort((a, b) => a.nome.localeCompare(b.nome)));
      setClienteSelecionado(String(novoCliente.id));
      setClienteNovoAberto(false);
      setClienteNovoNome("");
      setClienteNovoTelefone("");
    } finally {
      setSalvandoClienteNovo(false);
    }
  }

  function avisarNoPagamento(vendaId: number, texto: string | null) {
    setErroPagamento((atual) => {
      const novo = { ...atual };
      if (texto) novo[vendaId] = texto;
      else delete novo[vendaId];
      return novo;
    });
  }

  async function registrarPagamentoFiado(vendaId: number) {
    if (salvando) return;
    setErro(null);
    const saldo = vendas.find((v) => v.id === vendaId)?.saldoDevedor ?? 0;
    const conferencia = conferirPagamentoFiado(valorPagamento[vendaId], saldo);
    if (!conferencia.ok) {
      avisarNoPagamento(vendaId, conferencia.erro);
      return;
    }
    avisarNoPagamento(vendaId, null);
    const valor = conferencia.valor;
    const token = getToken();
    if (!token || !empresaId) {
      avisarNoPagamento(vendaId, "Sua sessão expirou. Entre de novo para registrar.");
      return;
    }

    setSalvando(true);
    try {
      let res: Response;
      try {
        res = await fetch(`${API_URL}/api/empresas/${empresaId}/vendas/${vendaId}/pagamentos`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ valor, formaPagamento: formaPagamentoQuitacao[vendaId] ?? "Pix" }),
        });
      } catch {
        avisarNoPagamento(vendaId, "Sem conexão. Tente de novo.");
        return;
      }

      if (!res.ok) {
        avisarNoPagamento(vendaId, await mensagemDeErro(res, "Não foi possível registrar o pagamento."));
        return;
      }

      avisarPagamento({ valor, forma: formaPagamentoQuitacao[vendaId] ?? "Pix", quem: vendas.find((v) => v.id === vendaId)?.clienteNome ?? undefined });
      setValorPagamento({ ...valorPagamento, [vendaId]: "" });
      await carregarTudo();
    } finally {
      setSalvando(false);
    }
  }

  function abrirDetalhe(v: Venda | null) {
    setConfirmarAcao(null);
    setErroDetalhe(null);
    setVendaDetalhe(v);
    setNota(v ? { vendaId: v.id, status: "NaoEmitida" } : null);
    if (v && empresaId) {
      const token = getToken();
      if (token)
        fetch(`${API_URL}/api/empresas/${empresaId}/vendas/${v.id}/nota`, { headers: { Authorization: `Bearer ${token}` } })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => d && setNota(d))
          .catch(() => {});
    }
  }

  async function emitirCupom(vendaId: number) {
    const token = getToken();
    if (!token || !empresaId || emitindoNota) return;
    setEmitindoNota(true);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/vendas/${vendaId}/nota`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ modelo: 65 }),
      });
      const d = await res.json().catch(() => null);
      if (d?.status) setNota(d);
      else setNota({ vendaId, status: "Pendente", mensagem: d?.mensagem ?? "Não consegui emitir o cupom agora." });
    } catch {
      setNota({ vendaId, status: "Pendente", mensagem: textoSemResposta() });
    } finally {
      setEmitindoNota(false);
    }
  }

  const blocoDoCupom = (vendaId: number) => (
    <div className="rounded-lg border border-black/10 px-3 py-2 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{TEXTO_DA_NOTA[nota && nota.vendaId === vendaId ? nota.status : "NaoEmitida"] ?? "Cupom"}</span>
        <button onClick={() => emitirCupom(vendaId)} disabled={emitindoNota} className={botaoSecundario}>
          {emitindoNota ? "Emitindo…" : "Emitir cupom"}
        </button>
      </div>
      {nota?.vendaId === vendaId && nota.mensagem && <p className="mt-1 text-sm text-black/60 dark:text-white/60">{nota.mensagem}</p>}
      {nota?.vendaId === vendaId && nota.urlDanfe && (
        <a href={nota.urlDanfe} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-semibold underline">
          Abrir o cupom
        </a>
      )}
    </div>
  );

  // Cancelar: a venda fica na lista marcada como cancelada. Excluir: some de vez. Nos dois o estoque volta.
  async function desfazerVenda(acao: "cancelar" | "excluir") {
    const token = getToken();
    if (!token || !empresaId || !vendaDetalhe || salvando) return;
    setSalvando(true);
    setErroDetalhe(null);
    try {
      const base = `${API_URL}/api/empresas/${empresaId}/vendas/${vendaDetalhe.id}`;
      const res = await fetch(acao === "cancelar" ? `${base}/cancelar` : base, {
        method: acao === "cancelar" ? "POST" : "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErroDetalhe(await mensagemDeErro(res, acao === "cancelar" ? "Não consegui cancelar a venda." : "Não consegui excluir a venda."));
        return;
      }
      abrirDetalhe(null);
      await carregarTudo();
    } catch {
      setErroDetalhe(textoSemResposta());
    } finally {
      setSalvando(false);
    }
  }

  const formasPagamento = Array.from(new Set(vendas.map((v) => v.formaPagamento))).sort();

  const vendasFiltradas = vendas.filter((v) => {
    if (!combina(busca, [v.clienteNome])) return false;
    if (filtroPagamento && v.formaPagamento !== filtroPagamento) return false;
    return true;
  });

  // Partes da Nova venda. A tela simples (celular) mostra todas uma embaixo da outra, como sempre;
  // o modo balcão (computador) usa as mesmas partes, divididas em duas colunas.
  const parteCabecalho = (
    <>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold">Nova venda</h2>
            {!interesseId && (
              <button type="button" onClick={() => escolherModo(modoBalcao ? "simples" : "balcao")} className="ml-auto mr-4 text-xs font-semibold text-violet-700 underline dark:text-violet-300">
                {modoBalcao ? "Tela simples" : "Modo balcão"}
              </button>
            )}
            <button
              onClick={() => {
                setMostrarNovaVenda(false);
                setCarrinho([]);
                setInteresseId(null);
                setClienteInteresseNome(null);
                setClienteSelecionado("");
                router.replace("/vendas");
              }}
              className="text-xs text-black/60 dark:text-white/55 hover:underline"
            >
              Cancelar
            </button>
          </div>
    </>
  );
  const parteInteresse = (
    <>
          {clienteInteresseNome && (
            <div className="rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-sm px-3 py-2 mb-4">
              Fechando a venda pro interesse de <strong>{clienteInteresseNome}</strong> — só falta escolher o pagamento.
            </div>
          )}
    </>
  );
  const parteBusca = (
    <>
          {!interesseId && (
            <div data-ajuda="venda-codigo" className="mb-4">
              <label className={labelStyle}>Produto</label>
              <div className="mt-1">
                <CampoCodigoBarras
                  ref={campoCodigo}
                  aoLer={lerNoBalcao}
                  cameraContinua
                  autoFocus
                  placeholder="Procure pelo nome ou código (/ mostra todos)"
                  tituloDaCamera="Passe os produtos da venda"
                  sugestoes={(t) => linhasDeProduto(produtos, textoSemQuantidade(t))}
                  aoEscolher={escolherNoBalcao}
                />
              </div>
              {avisoBalcao && <p role="status" className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-300">{avisoBalcao}</p>}
              <p className="mt-2 text-xs text-black/55 dark:text-white/50">
                Toque no produto e ele já entra na venda. Para mais de um, use o + na lista ou digite 3* antes do código.
              </p>
            </div>
          )}
    </>
  );
  const parteCarrinho = (
    <>
          {carrinho.length > 0 && (
            <div className="rounded-lg border border-black/10 dark:border-white/10 overflow-hidden mb-4">
              <ul className="divide-y divide-black/5 dark:divide-white/5 text-sm">
                  {carrinho.map((item) => (
                    <li key={item.produtoId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                      <span className="min-w-28 flex-1 truncate font-medium">{item.nome}</span>
                      <span className="flex items-center">
                        {interesseId ? (
                          item.quantidade
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Tirar um ${item.nome}`}
                              onClick={() => setCarrinho((atual) => mudarQuantidadeNoCarrinho(atual, item.produtoId, -1))}
                              className="grid h-8 w-8 place-items-center rounded-xl bg-slate-100 text-base font-bold dark:bg-slate-700"
                            >
                              −
                            </button>
                            <span className="min-w-5 text-center font-semibold">{item.quantidade}</span>
                            <button
                              type="button"
                              aria-label={`Mais um ${item.nome}`}
                              onClick={() => setCarrinho((atual) => mudarQuantidadeNoCarrinho(atual, item.produtoId, 1))}
                              className="grid h-8 w-8 place-items-center rounded-xl bg-slate-100 text-base font-bold dark:bg-slate-700"
                            >
                              +
                            </button>
                          </div>
                        )}
                      </span>
                      <span className="text-xs text-black/60 dark:text-white/60">
                        <span className={precoCombinado(item) !== null ? "text-slate-500 line-through" : ""}>
                          {textoDasFaixas(item.precoUnitario, produtos.find((p) => p.id === item.produtoId)?.faixasPreco)}
                        </span>
                        {!interesseId && editandoPreco !== item.produtoId && (
                          <button
                            type="button"
                            onClick={() => setEditandoPreco(item.produtoId)}
                            className="ml-2 text-xs font-semibold text-violet-700 underline dark:text-violet-300"
                          >
                            {precoCombinado(item) !== null ? `${reais(precoCombinado(item)!)} cada` : "Dar desconto"}
                          </button>
                        )}
                        {editandoPreco === item.produtoId && (
                          <div className="mt-1 flex items-center gap-1">
                            <span className="text-xs">R$</span>
                            <input
                              autoFocus
                              inputMode="decimal"
                              aria-label={`Preço combinado de ${item.nome}, por unidade`}
                              placeholder="cada"
                              value={precosCombinados[item.produtoId] ?? ""}
                              onChange={(e) => setPrecosCombinados((m) => ({ ...m, [item.produtoId]: e.target.value }))}
                              onKeyDown={(e) => e.key === "Enter" && setEditandoPreco(null)}
                              className={`${inputStyle} !h-9 w-24`}
                            />
                            <button type="button" onClick={() => setEditandoPreco(null)} className="text-xs font-semibold underline">
                              ok
                            </button>
                          </div>
                        )}
                        {editandoPreco === item.produtoId &&
                          conferirPrecoCombinado(lerValor(precosCombinados[item.produtoId]), subtotalNormal(item), item.quantidade).erro && (
                            <div className="mt-1 text-xs text-red-600">O preço combinado não pode ser maior que o normal.</div>
                          )}
                      </span>
                      <span className="font-semibold">{reais(subtotalDoItem(item))}</span>
                      <span>
                        {!interesseId && (
                          <button onClick={() => removerDoCarrinho(item.produtoId)} className="text-red-600 hover:underline text-xs font-medium">
                            remover
                          </button>
                        )}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
    </>
  );
  const parteLimpar = (
    <>
          {carrinho.length > 1 && !interesseId && (
            <div className="-mt-2 mb-3 flex justify-end">
              <button type="button" onClick={() => setCarrinho([])} className="text-xs font-medium text-red-600 hover:underline">
                Limpar carrinho
              </button>
            </div>
          )}
    </>
  );
  const parteDesconto = (
    <>
          {!interesseId && carrinho.length > 0 && (
            <div className="mb-3 flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor="venda-desconto">
                  {tipoDesconto === "final" ? "Valor que vai cobrar" : "Desconto no total (opcional)"}
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="venda-desconto"
                    inputMode="decimal"
                    placeholder={tipoDesconto === "%" ? "Ex.: 10" : tipoDesconto === "final" ? "Ex.: 25,00" : "Ex.: 5,00"}
                    value={desconto}
                    onChange={(e) => setDesconto(e.target.value)}
                    aria-invalid={!!erroValorFinal}
                    aria-describedby="venda-desconto-ajuda"
                    className={`${inputStyle} w-28`}
                  />
                  {([
                    { t: "R$", rotulo: "R$" },
                    { t: "%", rotulo: "%" },
                    { t: "final", rotulo: "Valor final" },
                  ] as const).map(({ t, rotulo }) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={tipoDesconto === t}
                      onClick={() => { if (t !== tipoDesconto) setDesconto(""); setTipoDesconto(t); }}
                      className={tipoDesconto === t ? botaoPrimario : botaoSecundario}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
                <p id="venda-desconto-ajuda" className={`text-xs ${erroValorFinal ? "text-red-600" : "text-black/50 dark:text-white/50"}`}>
                  {erroValorFinal
                    ?? (tipoDesconto === "final"
                      ? "Digite quanto vai cobrar. O sistema calcula o desconto sozinho."
                      : "Ou toque em Valor final para digitar quanto vai cobrar.")}
                </p>
              </div>
              {descontoTotal > 0 && (
                <span className="pb-2 text-sm text-emerald-700 dark:text-emerald-300">Desconto: − {reais(descontoTotal)}</span>
              )}
            </div>
          )}
    </>
  );
  const parteEntrega = (
    <>
          {comandasHabilitadas && (
            <div className="mb-4 flex flex-col gap-2">
              <span className={labelStyle}>Como o cliente recebe?</span>
              <div className="flex gap-2">
                {(["Retirada", "Entrega"] as const).map((m) => (
                  <button key={m} type="button" onClick={() => setModoEntrega(m)}
                    className={modoEntrega === m ? botaoPrimario : botaoSecundario}>
                    {m === "Entrega" ? "🛵 Entrega" : "🏪 Retirada"}
                  </button>
                ))}
              </div>
              {modoEntrega === "Entrega" && (
                <div className="flex flex-wrap gap-2">
                  <input value={cepEntrega} onChange={(e) => void aoDigitarCepEntrega(e.target.value)}
                    placeholder="CEP" inputMode="numeric" className={`${inputStyle} w-32`} />
                  <input value={enderecoEntrega} onChange={(e) => setEnderecoEntrega(e.target.value)}
                    placeholder="Endereço (rua)" className={`${inputStyle} min-w-[220px] flex-1`} />
                  <input value={numeroEntrega} onChange={(e) => setNumeroEntrega(e.target.value)}
                    placeholder="Número" className={`${inputStyle} w-24`} />
                  <input value={bairroEntrega} onChange={(e) => setBairroEntrega(e.target.value)}
                    placeholder="Bairro" className={`${inputStyle} w-44`} />
                  <input value={telefoneEntrega} onChange={(e) => setTelefoneEntrega(mascaraTelefone(e.target.value))}
                    placeholder="Telefone do cliente" className={`${inputStyle} w-40`} />
                  <input value={taxaEntrega} onChange={(e) => setTaxaEntrega(e.target.value)}
                    placeholder="Taxa (R$)" inputMode="decimal" className={`${inputStyle} w-28`} />
                  <input value={motoboy} onChange={(e) => setMotoboy(e.target.value)}
                    placeholder="Motoboy (opcional)" className={`${inputStyle} w-40`} />
                </div>
              )}
            </div>
          )}
    </>
  );
  const parteCliente = (
    <>
            <div className="flex flex-col gap-1">
              <label className={labelStyle}>Cliente</label>
              <div className="flex gap-2">
                <select
                  value={clienteSelecionado}
                  onChange={(e) => setClienteSelecionado(e.target.value)}
                  disabled={!!interesseId}
                  className={`${inputStyle} min-w-[160px]`}
                >
                  <option value="">Consumidor não identificado</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
                {!interesseId && !clienteNovoAberto && (
                  <button type="button" onClick={() => setClienteNovoAberto(true)} className={botaoTexto}>
                    + Novo
                  </button>
                )}
              </div>
              {clienteNovoAberto && (
                <div className="flex flex-wrap gap-2 mt-1 items-end">
                  <input
                    value={clienteNovoNome}
                    onChange={(e) => setClienteNovoNome(e.target.value)}
                    placeholder="Nome do cliente"
                    autoFocus
                    className={`${inputStyle} w-40`}
                  />
                  <input
                    value={clienteNovoTelefone}
                    onChange={(e) => setClienteNovoTelefone(mascaraTelefone(e.target.value))}
                    placeholder="Celular (opcional)"
                    className={`${inputStyle} w-36`}
                  />
                  <button
                    type="button"
                    onClick={salvarClienteNovo}
                    disabled={salvandoClienteNovo || !clienteNovoNome.trim()}
                    className={botaoSecundario}
                  >
                    {salvandoClienteNovo ? "Salvando..." : "Salvar"}
                  </button>
                  <button type="button" onClick={() => setClienteNovoAberto(false)} className="text-xs text-black/60 dark:text-white/55 hover:underline">
                    cancelar
                  </button>
                </div>
              )}
            </div>
    </>
  );
  const partePagamento = (
    <>
          <div className="flex flex-wrap gap-3 items-end mb-4">
            {/* No balcão o cliente fica na faixa de baixo, junto da entrega (cabe tudo sem rolar). */}
            {!modoBalcao && parteCliente}

            {/* No balcão a forma de pagamento já está nos botões grandes (com F4, F6...): a lista some só lá. */}
            <div className={modoBalcao ? "hidden" : "flex flex-col gap-1"}>
              <label data-ajuda="venda-pagamento" className={labelStyle}>Forma de pagamento</label>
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

            {formaPagamento === "PIX" && <PixNaHora valor={totalCarrinho} referencia="VENDA" />}
            {formaPagamento === "PIX" && (
              <PixPeloWhatsApp
                valor={carrinho.length > 0 ? totalCarrinho : 0}
                referencia="VENDA"
                para={clienteFiadoSelecionado ? { id: clienteFiadoSelecionado.id, nome: clienteFiadoSelecionado.nome, telefone: clienteFiadoSelecionado.telefone } : null}
                rotulo={clienteFiadoSelecionado ? `Finalizar e mandar Pix no WhatsApp de ${clienteFiadoSelecionado.nome.trim().split(/\s+/)[0]}` : undefined}
                avisoSemCliente="Escolha o cliente para mandar o link do Pix no WhatsApp dele."
                desligado={salvando || !!erroValorFinal}
                aoSalvarTelefone={guardarTelefone}
                antesDeMandar={async () => {
                  const venda = await finalizarVenda(true);
                  return venda ? { valor: venda.total, referencia: `VENDA${venda.id}` } : null;
                }}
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
                  className={`${inputStyle} w-20`}
                />
              </div>
            )}

            {(formaPagamento === "Dinheiro" || formaPagamento === "Fiado") && (
              <div className="flex flex-col gap-1">
                <label className={labelStyle}>
                  {formaPagamento === "Fiado" ? "Valor pago agora (opcional)" : "Valor recebido"}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  id="venda-valor-recebido"
                  value={valorRecebido}
                  placeholder={formaPagamento === "Dinheiro" ? `Exato: ${reais(totalCarrinho)}` : "0,00"}
                  onChange={(e) => { setValorRecebido(soDinheiro(e.target.value)); setErro(null); }}
                  onKeyDown={modoBalcao ? (e) => { if (e.key === "Enter") { e.preventDefault(); enterNoRecebido(); } } : undefined}
                  className={`${inputStyle} w-40`}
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
                  {FORMAS_RECEBIMENTO.map((f) => (
                    <option key={f.valor} value={f.valor}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {formaPagamento === "Fiado" && (
              <div className="flex flex-col gap-1">
                <label className={labelStyle}>Data de vencimento</label>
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
    </>
  );
  const parteFiado = (
    <>
          {formaPagamento === "Fiado" && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/40 bg-red-50 dark:bg-red-950/20 px-4 py-3 mb-4 text-sm">
              <p className="font-semibold text-red-700 dark:text-red-400 mb-2">🔴 Venda fiado</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-black/70 dark:text-white/70">
                <div>
                  <div className={labelStyle}>Cliente</div>
                  <div>{clienteFiadoSelecionado?.nome ?? "—"}</div>
                </div>
                <div>
                  <div className={labelStyle}>Valor</div>
                  <div>{reais((totalCarrinho - valorPago))}</div>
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
    </>
  );
  const parteAvisos = (
    <>
          <div className="flex flex-col gap-1 mb-4">
            {trocoCalculado !== null && (
              <p className="text-sm font-medium text-green-600">Troco: {reais(trocoCalculado)}</p>
            )}
            {faltante > 0 && formaPagamento === "Dinheiro" && (
              <p className="text-sm font-medium text-amber-600">
                {clienteSelecionado
                  ? `Faltam ${reais(faltante)}. Ao finalizar, pergunto se vai para o fiado.`
                  : `Faltam ${reais(faltante)}. Corrija o valor ou escolha um cliente para o fiado.`}
              </p>
            )}
            {avisoEstoque && <p className="text-sm font-medium text-amber-600">{avisoEstoque}</p>}
            {erro && <p className="text-sm text-red-600">{erro}</p>}
          </div>
    </>
  );
  const parteTotal = (
    <>
          {/* Total e finalizar no fluxo normal da tela: barra fixa tampava os campos no celular. */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-900/40">
            {motivoParaNaoFinalizar && (
              <p className="mb-2 text-center text-xs font-medium text-amber-700 dark:text-amber-300">{motivoParaNaoFinalizar}</p>
            )}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-medium text-black/60 dark:text-white/60">Total</div>
                <div className="whitespace-nowrap text-xl font-bold text-indigo-600 dark:text-indigo-400">{reais(totalCarrinho)}</div>
              </div>
              <button data-ajuda="venda-finalizar"
                onClick={() => finalizarVenda()}
                disabled={naoPodeFinalizar}
                className={`${botaoPrimario} w-full whitespace-nowrap`}
              >
                {salvando ? "Salvando..." : "Finalizar venda"}
              </button>
            </div>
          </div>
    </>
  );

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className={`max-w-5xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0`}>
        <PageHeader
          titulo="Vendas"
          acao={
            !mostrarNovaVenda && caixaLiberado && (
              <button data-ajuda="venda-nova" onClick={() => setMostrarNovaVenda(true)} className={`${botaoPrimario} h-11 px-5 text-base`}>
                + Nova venda
              </button>
            )
          }
        />

        <AvisoCaixaFechado mostrar={!caixaLiberado} />

        {mensagemSucesso && !balcaoNaTela && (
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-green-300 bg-green-50 px-4 py-3 text-sm font-medium text-green-800 dark:border-green-700 dark:bg-green-900/30 dark:text-green-200" role="status">
            <span className="flex-1">{mensagemSucesso.texto}</span>
            {mensagemSucesso.entrega && (
              <button type="button" onClick={() => router.push("/entregas")} className={`${botaoPrimario} whitespace-nowrap`}>
                Ver em Entregas
              </button>
            )}
          </div>
        )}

        {ultimaVendaId && !mostrarNovaVenda && <div className="mb-4">{blocoDoCupom(ultimaVendaId)}</div>}

        {mostrarNovaVenda && caixaLiberado && !modoBalcao && (
        <div className={`${cardStyle} p-5 mb-6`}>
          {parteCabecalho}

          {parteInteresse}

          {parteBusca}

          {parteCarrinho}

          {parteLimpar}

          {parteDesconto}

          {parteEntrega}

          {partePagamento}

          {parteFiado}

          {parteAvisos}

          {parteTotal}
        </div>
        )}

        {balcaoNaTela && (
          // Tela cheia do caixa, por cima do menu do sistema (como os PDVs de balcão): busca de ponta a ponta,
          // itens à esquerda e total à direita. Para voltar ao sistema, o botão Sair.
          <div data-modo-balcao className="fixed inset-0 z-[45] flex flex-col overflow-y-auto bg-slate-100 text-slate-900 md:overflow-hidden dark:bg-slate-950 dark:text-slate-100">
            <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
              <span className="text-lg font-bold">Caixa</span>
              <span className="min-w-0 truncate text-sm text-slate-500 dark:text-slate-400">{empresaNome}</span>
              <div className="ml-auto flex items-center gap-2">
                {confirmandoSair ? (
                  <>
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">Sair e apagar os itens desta venda?</span>
                    <button type="button" onClick={sairDoBalcao} className={`${botaoSecundario} !h-10`}>Sim, sair</button>
                    <button type="button" onClick={() => { setConfirmandoSair(false); campoCodigo.current?.focar(); }} className={`${botaoSecundario} !h-10`}>Continuar a venda</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={alternarTelaCheia} className={`${botaoSecundario} !h-10 hidden md:inline-flex`}>
                      {telaCheia ? "Sair da tela cheia" : "⛶ Tela cheia"}
                    </button>
                    <button type="button" onClick={() => escolherModo("simples")} className={`${botaoSecundario} !h-10`}>Tela simples</button>
                    <button type="button" onClick={sairDoBalcao} className={`${botaoSecundario} !h-10`}>Sair</button>
                  </>
                )}
              </div>
            </header>

            <div data-ajuda="venda-codigo" ref={caixaDaBusca} className="shrink-0 px-4 pt-4">
              <CampoCodigoBarras
                ref={campoCodigo}
                aoLer={lerNoBalcao}
                cameraContinua
                autoFocus
                grande
                placeholder="Bipe o código ou digite o nome e aperte Enter"
                tituloDaCamera="Passe os produtos da venda"
                sugestoes={(t) => linhasDeProduto(produtos, textoSemQuantidade(t))}
                aoEscolher={escolherNoBalcao}
                antes={
                  <label className={`relative flex h-16 w-24 shrink-0 flex-col justify-center rounded-2xl border bg-white px-3 dark:bg-slate-900 ${Number(qtdBalcao) > 1 ? "border-amber-500 ring-2 ring-amber-400/60" : "border-slate-300 dark:border-slate-600"}`}>
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Qtd</span>
                    <input
                      data-qtd-balcao
                      aria-label="Quantidade do próximo produto"
                      inputMode="numeric"
                      autoComplete="off"
                      value={qtdBalcao}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setQtdBalcao(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      onBlur={() => { if (!qtdBalcao || Number(qtdBalcao) < 1) setQtdBalcao("1"); }}
                      onKeyDown={teclaNaQtd}
                      className="w-full bg-transparent text-2xl font-bold leading-none outline-none"
                    />
                  </label>
                }
                aoEnterVazio={() => {
                  if (carrinho.length === 0) return false;
                  zonaPagamento.current?.focus();
                  return true;
                }}
              />
              {avisoBalcao && <p role="status" className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-300">{avisoBalcao}</p>}
              {mensagemSucesso && (
                <p role="status" className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200">
                  {mensagemSucesso.texto}
                </p>
              )}
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 md:grid-cols-[minmax(0,1fr)_360px] md:grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_420px]">
              <section className="flex min-h-[40vh] min-w-0 flex-col overflow-hidden rounded-2xl md:col-start-1 md:row-start-1 md:min-h-0 border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="grid shrink-0 grid-cols-[2rem_minmax(0,1fr)_7rem_5.5rem_2rem] lg:grid-cols-[2.5rem_9rem_minmax(0,1fr)_7.5rem_6rem_6.5rem_2.5rem] items-center gap-2 border-b border-slate-200 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span>#</span>
                  <span className="hidden lg:block">Código</span>
                  <span>Produto</span>
                  <span className="text-center">Qtd.</span>
                  <span className="hidden text-right lg:block">Unit.</span>
                  <span className="text-right">Total</span>
                  <span />
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {carrinho.length === 0 ? (
                    <p className="px-4 py-16 text-center text-base text-slate-500 dark:text-slate-400">
                      Bipe ou digite o primeiro produto. O cursor já está na busca.
                    </p>
                  ) : (
                    <ul data-cupom-balcao className="divide-y divide-dashed divide-slate-200 tabular-nums dark:divide-slate-700">
                      {carrinho.map((item, i) => (
                        <li
                          key={item.produtoId}
                          className={`grid grid-cols-[2rem_minmax(0,1fr)_7rem_5.5rem_2rem] lg:grid-cols-[2.5rem_9rem_minmax(0,1fr)_7.5rem_6rem_6.5rem_2.5rem] items-center gap-2 px-3 py-2.5 ${i === 0 ? "bg-slate-50 dark:bg-slate-800/60" : ""}`}
                        >
                          <span className="text-sm text-slate-400">{String(carrinho.length - i).padStart(3, "0")}</span>
                          <span data-codigo-item className="hidden min-w-0 truncate font-mono text-sm text-slate-600 lg:block dark:text-slate-300">
                            {produtos.find((p) => p.id === item.produtoId)?.codigoBarras || "—"}
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-base font-semibold">{item.nome}</span>
                            {/* No tablet o código fica embaixo do nome (não cabe uma coluna só para ele). */}
                            {produtos.find((p) => p.id === item.produtoId)?.codigoBarras && (
                              <span className="block truncate font-mono text-xs text-slate-500 lg:hidden dark:text-slate-400">
                                {produtos.find((p) => p.id === item.produtoId)?.codigoBarras}
                              </span>
                            )}
                          </span>
                          <span className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              aria-label={`Tirar um ${item.nome}`}
                              onClick={() => setCarrinho((atual) => mudarQuantidadeNoCarrinho(atual, item.produtoId, -1))}
                              className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-base font-bold hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600"
                            >
                              −
                            </button>
                            <span className="min-w-7 text-center text-base font-bold">{item.quantidade}</span>
                            <button
                              type="button"
                              aria-label={`Mais um ${item.nome}`}
                              onClick={() => setCarrinho((atual) => mudarQuantidadeNoCarrinho(atual, item.produtoId, 1))}
                              className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-base font-bold hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600"
                            >
                              +
                            </button>
                          </span>
                          <span className="hidden text-right text-sm text-slate-500 lg:block dark:text-slate-400">{reais(item.precoUnitario)}</span>
                          <span className="text-right text-base font-bold">{reais(subtotalDoItem(item))}</span>
                          <button
                            type="button"
                            aria-label={`Remover ${item.nome}`}
                            onClick={() => removerDoCarrinho(item.produtoId)}
                            className="grid h-8 w-8 place-items-center justify-self-end rounded-lg text-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <span className="font-semibold">{unidadesNoCarrinho(carrinho)} {unidadesNoCarrinho(carrinho) === 1 ? "unidade" : "unidades"}</span>
                  {carrinho.length > 1 && (
                    <button type="button" onClick={() => setCarrinho([])} className="font-semibold text-rose-600 hover:underline">
                      Limpar a venda
                    </button>
                  )}
                  <span className="ml-auto hidden md:inline">
                    Enter com a busca vazia vai para o pagamento · Esc tira o último
                  </span>
                </div>
              </section>

              {/* Cliente, retirada ou entrega e o endereço ficam aqui, na largura toda: com Entrega marcada,
                  cabe tudo na tela sem rolar. */}
              <section data-faixa-entrega className="flex shrink-0 flex-wrap items-start gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white px-4 pt-3 dark:border-slate-800 dark:bg-slate-900 md:col-start-1">
                <div className="mb-3">{parteCliente}</div>
                {comandasHabilitadas && <div className="min-w-0 flex-1 basis-[28rem]">{parteEntrega}</div>}
              </section>

              <aside
                ref={zonaPagamento}
                tabIndex={-1}
                data-zona-pagamento
                onFocus={() => setNoPagamento(true)}
                onBlur={() => setNoPagamento(false)}
                className={`flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto rounded-2xl border bg-white p-4 outline-none dark:bg-slate-900 md:col-start-2 md:row-span-2 md:row-start-1 [&>*]:shrink-0 ${
                  noPagamento ? "border-emerald-500 ring-4 ring-emerald-200 dark:ring-emerald-500/30" : "border-slate-200 dark:border-slate-800"
                }`}
              >
                <div className="rounded-2xl bg-slate-900 px-5 py-3 text-white dark:bg-slate-800">
                  <div className="text-sm font-semibold text-slate-300">Total a pagar</div>
                  <div data-total-balcao className="whitespace-nowrap text-4xl font-bold tracking-tight lg:text-5xl">{reais(totalCarrinho)}</div>
                  {descontoTotal > 0 && <div className="mt-1 text-sm text-slate-300">Desconto na venda: − {reais(descontoTotal)}</div>}
                  {comandasHabilitadas && (
                    <div data-recebe-balcao className="mt-1 text-sm font-semibold text-slate-300">
                      {modoEntrega === "Entrega" ? "🛵 Entrega" : "🏪 Retirada no balcão"}
                    </div>
                  )}
                  {trocoCalculado !== null && <div className="mt-1 text-xl font-bold text-emerald-300">Troco: {reais(trocoCalculado)}</div>}
                </div>

                {/* Finalizar logo embaixo do total: no notebook a coluna toda não cabe na tela. */}
                <button
                  data-ajuda="venda-finalizar"
                  onClick={fecharNoBalcao}
                  disabled={naoPodeFinalizar}
                  className="inline-flex h-14 w-full items-center justify-center whitespace-nowrap rounded-2xl bg-emerald-600 px-5 text-lg font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="flex flex-col items-center leading-tight">
                    {salvando ? "Salvando..." : "Finalizar venda"}
                    {!salvando && <span className="text-xs font-medium opacity-80">{noPagamento ? "Enter ou F2" : "F2"}</span>}
                  </span>
                </button>
                {motivoParaNaoFinalizar && carrinho.length > 0 && (
                  <p className="-mt-2 text-center text-xs font-medium text-amber-700 dark:text-amber-300">{motivoParaNaoFinalizar}</p>
                )}

                <div>
                  <span className={labelStyle}>Pagamento</span>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    {FORMAS_DO_BALCAO.map((f) => (
                      <button
                        key={f.valor}
                        type="button"
                        aria-pressed={formaPagamento === f.valor}
                        onClick={() => escolherFormaNoBalcao(f.valor)}
                        className={`inline-flex h-11 items-center justify-center rounded-xl border px-2 text-sm font-semibold transition ${
                          formaPagamento === f.valor
                            ? "border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                        }`}
                      >
                        {f.rotulo}
                        <span className="ml-1.5 rounded border border-current px-1 font-mono text-[10px] font-bold leading-4 opacity-60">{LETRA_DA_FORMA[f.valor]}</span>
                        <span className="ml-1 text-[10px] opacity-50">{f.tecla}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {partePagamento}

                {parteFiado}

                {parteAvisos}

                {/* O desconto fica guardado num toque, para a coluna caber na tela. Retirada ou entrega fica à vista,
                    fora dele: juntos, o desconto parecia ser da entrega. */}
                <details open={descontoAberto} onToggle={(e) => setDescontoAberto(e.currentTarget.open)} className="rounded-2xl border border-slate-200 px-4 py-3 dark:border-slate-700">
                  <summary className="cursor-pointer text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Desconto na venda
                    {descontoTotal > 0 && (
                      <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">− {reais(descontoTotal)}</span>
                    )}
                  </summary>
                  <div className="mt-3">
                    {carrinho.length === 0 && <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">O desconto aparece quando a venda tem itens.</p>}
                    {parteDesconto}
                  </div>
                </details>

                {ultimaVendaId && carrinho.length === 0 && blocoDoCupom(ultimaVendaId)}
              </aside>
            </div>
          </div>
        )}

        {itensSemEstoque.length > 0 && (
          <div className={`${cardStyle} p-5 mb-6`}>
            <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
              <h2 className="text-sm font-semibold">Vendas sem estoque suficiente</h2>
              <div className="flex gap-1">
                {(["dia", "semana", "mes"] as PeriodoSemEstoque[]).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPeriodoSemEstoque(p)}
                    className={`h-8 px-3 rounded-lg text-xs font-medium transition-colors ${
                      periodoSemEstoque === p
                        ? "bg-violet-200 text-violet-950 hover:bg-violet-300 dark:bg-violet-300/25 dark:text-violet-50"
                        : "bg-black/5 dark:bg-white/10 text-black/70 dark:text-white/70 hover:bg-black/10 dark:hover:bg-white/20"
                    }`}
                  >
                    {p === "dia" ? "Hoje" : p === "semana" ? "7 dias" : "30 dias"}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-black/10 dark:border-white/10 overflow-hidden">
              <table className="tabela-cartoes w-full text-sm">
                <thead>
                  <tr className="text-left text-black/60 dark:text-white/60 bg-black/[0.02] dark:bg-white/[0.03]">
                    <th className="py-2 px-3 font-medium">Produto</th>
                    <th className="py-2 px-3 font-medium text-right">Qtd. sem estoque</th>
                  </tr>
                </thead>
                <tbody>
                  {itensSemEstoque.map((i) => (
                    <tr key={i.produtoId} className="border-t border-black/5 dark:border-white/5">
                      <td className="py-2 px-3">{i.produtoNome}</td>
                      <td className="py-2 px-3 text-right text-amber-600 dark:text-amber-500 font-medium">{i.quantidade}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!mostrarNovaVenda && (
        <section className="mt-10 border-t border-black/10 pt-6 dark:border-white/10">
        <h2 data-ajuda="venda-historico" className="text-sm font-semibold mb-4">Histórico de vendas</h2>

        {vendas.length > 0 && (
          <div className="flex flex-wrap gap-3 mb-4">
            <SearchInput value={busca} onChange={setBusca} placeholder="Buscar cliente (/ mostra todos)" className="max-w-xs flex-1" />
            <select
              value={filtroPagamento}
              onChange={(e) => setFiltroPagamento(e.target.value)}
              className={`${inputStyle} w-44`}
            >
              <option value="">Qualquer pagamento</option>
              {formasPagamento.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className={`${cardStyle} overflow-x-auto`}>
          <table className="tabela-cartoes w-full text-sm min-w-[720px]">
            <thead>
              <tr className="text-left text-black/60 dark:text-white/60 border-b border-black/10 dark:border-white/10">
                <th className="py-2.5 px-4 font-medium">Data</th>
                <th className="py-2.5 px-4 font-medium">Cliente</th>
                <th className="py-2.5 px-4 font-medium">Total</th>
                <th className="py-2.5 px-4 font-medium">Pagamento</th>
                <th className="py-2.5 px-4 font-medium">Detalhe</th>
                <th className="py-2.5 px-4 font-medium text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {vendasFiltradas.map((v) => (
                <tr key={v.id} className="border-b border-black/5 dark:border-white/5 last:border-0">
                  <td className="py-2.5 px-4">{new Date(v.data).toLocaleString("pt-BR")}</td>
                  <td className="py-2.5 px-4">
                    {v.clienteNome ?? <span className="text-black/30 dark:text-white/30">—</span>}
                  </td>
                  <td className="py-2.5 px-4">
                    {v.cancelada ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="line-through text-black/45 dark:text-white/45">{reais(v.total)}</span>
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-400/15 dark:text-rose-200">Cancelada</span>
                      </span>
                    ) : (
                      <>{reais(v.total)}</>
                    )}
                  </td>
                  <td className="py-2.5 px-4">
                    {v.formaPagamento}
                    {v.parcelas && v.parcelas > 1 ? ` ${v.parcelas}x` : ""}
                  </td>
                  <td className="py-2.5 px-4">
                    {v.troco != null && v.troco > 0 && <span>Troco: {reais(v.troco)}</span>}
                    {v.saldoDevedor != null && v.saldoDevedor > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-amber-600 whitespace-nowrap">
                          {v.clienteNome ?? "cliente"} deve {reais(v.saldoDevedor)}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="pagar"
                          value={valorPagamento[v.id] ?? ""}
                          onChange={(e) => {
                            setValorPagamento({ ...valorPagamento, [v.id]: e.target.value });
                            if (erroPagamento[v.id]) avisarNoPagamento(v.id, null);
                          }}
                          aria-invalid={!!erroPagamento[v.id]}
                          aria-describedby={erroPagamento[v.id] ? `erro-pagamento-${v.id}` : undefined}
                          className={`${inputStyle} h-8 w-20 ${erroPagamento[v.id] ? "border-red-500" : ""}`}
                        />
                        <select
                          value={formaPagamentoQuitacao[v.id] ?? "Pix"}
                          onChange={(e) => setFormaPagamentoQuitacao({ ...formaPagamentoQuitacao, [v.id]: e.target.value })}
                          className={`${inputStyle} h-8 w-36`}
                        >
                          {FORMAS_RECEBIMENTO.map((f) => (
                            <option key={f.valor} value={f.valor}>
                              {f.label}
                            </option>
                          ))}
                        </select>
                        {(formaPagamentoQuitacao[v.id] ?? "Pix") === "Pix" && <PixNaHora valor={Number(valorPagamento[v.id] || "0")} referencia={`FIADO${v.id}`} />}
                        {(formaPagamentoQuitacao[v.id] ?? "Pix") === "Pix" && v.clienteId && (
                          <PixPeloWhatsApp
                            valor={Number(valorPagamento[v.id] || "0")}
                            referencia={`FIADO${v.id}`}
                            assunto="pendente"
                            para={{ id: v.clienteId, nome: v.clienteNome ?? null, telefone: clientes.find((c) => c.id === v.clienteId)?.telefone ?? null }}
                            aoSalvarTelefone={guardarTelefone}
                          />
                        )}
                        <button
                          onClick={() => registrarPagamentoFiado(v.id)}
                          disabled={salvando}
                          className={`${botaoTexto} whitespace-nowrap`}
                        >
                          registrar
                        </button>
                        {erroPagamento[v.id] && (
                          <p id={`erro-pagamento-${v.id}`} role="alert" className="w-full text-sm text-red-600 dark:text-red-400">
                            {erroPagamento[v.id]}
                          </p>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-center">
                    <button onClick={() => abrirDetalhe(v)} className={botaoTexto}>
                      Ver detalhes
                    </button>
                  </td>
                </tr>
              ))}
              {vendasFiltradas.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-black/60 dark:text-white/55">
                    {carregando
                      ? "Carregando..."
                      : vendas.length === 0
                      ? "Nenhuma venda registrada."
                      : "Nenhuma venda encontrada pra esse filtro."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </section>
        )}
      </main>

      {vendaDetalhe && (
        <Modal titulo={`Venda #${vendaDetalhe.id}`} onFechar={() => abrirDetalhe(null)}>
          <div className="flex flex-col gap-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className={labelStyle}>Data/hora</div>
                <div>{new Date(vendaDetalhe.data).toLocaleString("pt-BR")}</div>
              </div>
              <div>
                <div className={labelStyle}>Cliente</div>
                <div>{vendaDetalhe.clienteNome ?? "Consumidor não identificado"}</div>
              </div>
              <div>
                <div className={labelStyle}>Pagamento</div>
                <div>
                  {vendaDetalhe.formaPagamento}
                  {vendaDetalhe.parcelas && vendaDetalhe.parcelas > 1 ? ` ${vendaDetalhe.parcelas}x` : ""}
                </div>
              </div>
              <div>
                <div className={labelStyle}>Total</div>
                <div className="font-semibold">{reais(vendaDetalhe.total)}</div>
              </div>
            </div>

            <div className="rounded-lg border border-black/10 dark:border-white/10 overflow-hidden mt-1">
              <table className="tabela-cartoes w-full text-sm">
                <thead>
                  <tr className="text-left text-black/60 dark:text-white/60 bg-black/[0.02] dark:bg-white/[0.03]">
                    <th className="py-2 px-3 font-medium">Produto</th>
                    <th className="py-2 px-3 font-medium">Qtd.</th>
                    <th className="py-2 px-3 font-medium">Preço</th>
                  </tr>
                </thead>
                <tbody>
                  {vendaDetalhe.itens.map((item, i) => {
                    const produto = produtos.find((p) => p.id === item.produtoId);
                    return (
                      <tr key={i} className="border-t border-black/5 dark:border-white/5">
                        <td className="py-2 px-3">{produto?.nome ?? `Produto #${item.produtoId}`}</td>
                        <td className="py-2 px-3">{item.quantidade}</td>
                        <td className="py-2 px-3">{reais(item.precoUnitario)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {(vendaDetalhe.desconto ?? 0) > 0 && (
              <p className="text-emerald-700 dark:text-emerald-300 font-medium">Desconto dado: {reais(vendaDetalhe.desconto!)}</p>
            )}
            {vendaDetalhe.troco != null && vendaDetalhe.troco > 0 && (
              <p className="text-green-600 font-medium">Troco: {reais(vendaDetalhe.troco)}</p>
            )}
            {vendaDetalhe.saldoDevedor != null && vendaDetalhe.saldoDevedor > 0 && (
              <p className="text-amber-600 font-medium">Saldo devedor: {reais(vendaDetalhe.saldoDevedor)}</p>
            )}

            {!vendaDetalhe.cancelada && blocoDoCupom(vendaDetalhe.id)}

            {vendaDetalhe.cancelada && (
              <p className="rounded-lg bg-rose-50 px-3 py-2 font-medium text-rose-700 dark:bg-rose-400/10 dark:text-rose-200">
                Venda cancelada. O estoque já voltou e ela não conta nos totais.
              </p>
            )}

            {erroDetalhe && (
              <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-rose-700 dark:bg-rose-400/10 dark:text-rose-200">
                {erroDetalhe}
              </p>
            )}

            {confirmarAcao ? (
              <div className="flex flex-col gap-2 rounded-lg border border-rose-200 p-3 dark:border-rose-400/30">
                <p className="font-medium">
                  {confirmarAcao === "cancelar"
                    ? "Cancelar esta venda? Os produtos voltam para o estoque e ela sai dos totais."
                    : "Excluir esta venda de vez? Os produtos voltam para o estoque e ela some da lista."}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button onClick={() => setConfirmarAcao(null)} disabled={salvando} className={botaoSecundario}>
                    Voltar
                  </button>
                  <button
                    onClick={() => desfazerVenda(confirmarAcao)}
                    disabled={salvando}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    {salvando ? "Aguarde…" : confirmarAcao === "cancelar" ? "Sim, cancelar venda" : "Sim, excluir venda"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                <div className="flex flex-wrap gap-2">
                  {!vendaDetalhe.cancelada && (
                    <button onClick={() => setConfirmarAcao("cancelar")} className={`${botaoTexto} text-rose-700 dark:text-rose-300`}>
                      Cancelar venda
                    </button>
                  )}
                  <button onClick={() => setConfirmarAcao("excluir")} className={`${botaoTexto} text-rose-700 dark:text-rose-300`}>
                    Excluir venda
                  </button>
                </div>
                <button onClick={() => abrirDetalhe(null)} className={botaoSecundario}>
                  Fechar
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {codigoNovo && empresaId && (
        <CadastroRapidoPorCodigo
          empresaId={empresaId}
          codigo={codigoNovo}
          textoDoBotao="Cadastrar e pôr na venda"
          onFechar={() => {
            setCodigoNovo(null);
            campoCodigo.current?.focar();
          }}
          onCriado={(novo) => {
            setProdutos((atual) => [...atual, novo].sort((x, y) => x.nome.localeCompare(y.nome)));
            setCarrinho((atual) => somarNoCarrinho(atual, novo));
            setCodigoNovo(null);
            campoCodigo.current?.focar();
          }}
        />
      )}
    </>
  );
}
