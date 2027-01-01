"use client";

import { reais } from "../../../lib/dinheiro";
import { combina } from "../../../lib/buscaRapida";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Nav from "../../_components/Nav";
import Modal from "../../_components/Modal";
import PageHeader from "../../_components/PageHeader";
import SearchInput from "../../_components/SearchInput";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario, botaoTexto, cardStyle, badgeEstoque } from "../../_components/ui";
import { API_URL, MODULO_INDISPONIVEL_MSG, moduloIndisponivel, textoDoErro, textoSemResposta } from "../../../lib/api";
import { apagarRascunho, guardarRascunho, lerRascunho, useRascunho } from "../../../lib/rascunho";
import { blobParaDataUrl } from "../../../lib/imagem";
import BibliotecaRapida, { type MidiaResumo } from "../../_suave/BibliotecaRapida";
import CamposDoNicho, { atributosDaApi, atributosParaApi, atributosVazios, resumoDosAtributos, type AtributosForm, type Nicho } from "../../_suave/CamposDoNicho";
import { categoriasProntas, exemploFraseDoProduto, exemploNomeDoProduto, mostraDuracao, ramoDaLoja } from "../../../lib/textosDoRamo";
import { SUAVE } from "../../_suave/tokens";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { escolherEmpresa } from "../../../lib/empresaAtiva";
import { buscarMinhasEmpresas } from "../../../lib/minhasEmpresas";
import LeitorDeCodigo from "../../_components/LeitorDeCodigo";
import CadastroRapidoPorCodigo from "../../_components/CadastroRapidoPorCodigo";
import StoryDoProduto from "../../_suave/StoryDoProduto";
import { linkDoProduto } from "../../../lib/storyProduto";
import { acharPorCodigo, erroDoCodigo, normalizarCodigo, produtoComMesmoCodigo } from "../../../lib/codigoBarras";
import { combosDisponiveis, custoDoCombo, erroDasFaixas, erroDoCombo, precoSeparado, resumoDoCombo, textoDasFaixas, type FaixaPreco, type ItemDoCombo } from "../../../lib/combos";
import { filtrarNomeDeItem } from "../../../lib/campos";
import { mostraPrecificacao, resumoDaPrecificacao, textoDaVenda, textoDoMarkup } from "../../../lib/precificacao";
import { AjudaDoNcm, EscolherClassTrib } from "../../_suave/fiscal/CamposFiscais";
import { ehDepositoDeBebidas, nichoDoCadastroProduto, categoriaSugeridaDoProduto, preparoDoCopao, type ChaveDoPreparoCopao } from "../../../lib/cadastroProdutoDoRamo";

interface Produto {
  id: number;
  nome: string;
  categoria?: string;
  preco: number;
  custo: number;
  estoque: number;
  estoqueMinimo: number;
  ativo: boolean;
  fotoUrl?: string | null;
  linkStoryToken?: string | null;
  linkStoryAtivo: boolean;
  codigoBarras?: string | null;
  ncm?: string | null;
  cstIbsCbs?: string | null; // reforma tributária: CST do IBS/CBS (3 números)
  cClassTrib?: string | null; // reforma tributária: cClassTrib (6 números)
  cest?: string | null; // substituição tributária: CEST (7 números)
  ehCombo?: boolean;
  itensCombo?: ItemDoCombo[] | null;
  faixasPreco?: FaixaPreco[] | null;
  mostrarItensCombo?: boolean;
  frase?: string | null; // frase curta embaixo do nome no Story e no link
  conteudoMl?: number; // garrafa do copão: conteúdo em ml (ex.: 1000); no gelo a granel, em g (saco de 5 kg = 5000)
  unidadeMedida?: "un" | "ml" | "g"; // como o estoque é contado
  estoqueMl?: number; // ml que sobrou na garrafa aberta
  lucro?: number; // preço menos custo da ficha (copão/combo)
  atributos?: {
    adicionais?: { nome: string; preco: number }[] | null;
    ingredientes?: string | null;
    tamanhos?: { nome: string; preco: number }[] | null;
    cores?: string[] | null;
    grade?: string[] | null;
    duracaoMinutos?: number | null;
    gelada?: boolean | null; // depósito: cliente escolhe gelada ou natural (null = o sistema decide pelo nome)
  } | null;
  sugereGelada?: boolean; // depósito: pelo nome, o sistema já liga "gelada ou natural"
}

async function mensagemDeErro(res: Response, padrao: string) {
  const data = await res.json().catch(() => null);
  return data?.mensagem ?? padrao;
}

const formVazio = { nome: "", categoria: "", preco: "", custo: "", markup: "", estoque: "", estoqueMinimo: "", fotoUrl: "", codigoBarras: "", frase: "", ncm: "", cstIbsCbs: "", cClassTrib: "", cest: "", conteudoMl: "", unidadeMedida: "ml" };

// Combo no formulário: ligado ou não, e a lista de produtos de dentro (produtoId 0 = linha ainda sem produto).
type ComboForm = { ligado: boolean; itens: ItemDoCombo[]; mostrarItens?: boolean };
const comboVazio: ComboForm = { ligado: false, itens: [], mostrarItens: true };
// Preço por quantidade no formulário ("2" por "25"), em texto para o campo poder ficar vazio enquanto digita.
type FaixaForm = { quantidade: string; preco: string };
type Rascunho = { form: typeof formVazio; atrib: AtributosForm; combo?: ComboForm; faixas?: FaixaForm[] };
// Tipo visível no topo do cadastro (depósito): comum, copão/dose (combo com dose em ml) ou garrafa para dose.
type TipoProduto = "comum" | "copao" | "garrafa";
const tipoDoCadastro = (combo: ComboForm | undefined, conteudoMl: string | undefined): TipoProduto =>
  combo?.ligado ? "copao" : Number(conteudoMl) > 0 ? "garrafa" : "comum";
const faixasDoProduto = (p: Produto): FaixaForm[] => (p.faixasPreco ?? []).map((f) => ({ quantidade: String(f.quantidade), preco: String(f.preco) }));
const faixasParaApi = (faixas: FaixaForm[]): FaixaPreco[] =>
  faixas
    .filter((f) => f.quantidade.trim() || f.preco.trim())
    .map((f) => ({ quantidade: Math.trunc(Number(f.quantidade)), preco: Number(f.preco.replace(",", ".")) }));

export default function ProdutosPage() {
  const { api, empresa } = useEmpresa();
  const ramo = ramoDaLoja(empresa?.tipoNegocio, empresa?.modulos ?? []);
  const [nicho, setNicho] = useState<Nicho>("Outros");
  // Depósito de bebidas: Comércio com Comandas (só pela entrega), mesmo se Interesses estiver ligado por engano.
  const ehDeposito = ehDepositoDeBebidas(empresa?.tipoNegocio, empresa?.modulosDaEmpresa ?? empresa?.modulos ?? []);
  // Duração é de serviço; ingredientes/tamanhos/adicionais são da lanchonete e nunca entram no depósito.
  const nichoDoForm: Nicho = nichoDoCadastroProduto(nicho, ehDeposito, mostraDuracao(ramo));
  // O Story do produto leva a um link de "tenho interesse", que cai na tela Interesses. Sem esse módulo (lanchonete,
  // salão com geladeira), o botão não aparece: o pedido ficaria perdido numa tela que a empresa não tem.
  // Interesses é do varejo; vem da empresa em uso, que respeita o "Ver como a cliente" da administradora.
  const temInteresses = !ehDeposito && (empresa?.modulos ?? []).includes("Interesses");
  // Módulo Depósito ligado: entradas e saídas são lançadas lá (com fornecedor ou motivo), não pelo cadastro.
  const temModuloDeposito = (empresa?.modulos ?? []).includes("Deposito");
  // Custo, markup e venda ligados, com margem e lucro: só no Comércio (varejo e depósito). Os outros ramos ficam como antes.
  const comPrecificacao = mostraPrecificacao(empresa?.tipoNegocio, ramo);
  const [atrib, setAtrib] = useState<AtributosForm>(atributosVazios());
  // Depósito: "o cliente escolhe gelada ou natural" no pedido pelo site. null = a dona não mexeu (vale o que o sistema sugere).
  const [gelada, setGelada] = useState<boolean | null>(null);
  const [empresaId, setEmpresaId] = useState<number | null>(null);
  const [empresaNome, setEmpresaNome] = useState("");
  const [comandasHabilitadas, setComandasHabilitadas] = useState(true);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [filtroEstoque, setFiltroEstoque] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [modalAberto, setModalAberto] = useState<"novo" | "editar" | null>(null);
  const [produtoEditando, setProdutoEditando] = useState<Produto | null>(null);
  const [form, setForm] = useState(formVazio);
  const [combo, setCombo] = useState<ComboForm>(comboVazio);
  const [tipoProduto, setTipoProduto] = useState<TipoProduto>("comum");
  const [faixas, setFaixas] = useState<FaixaForm[]>([]);
  const [categoriaSugerida, setCategoriaSugerida] = useState("");
  const [storyProduto, setStoryProduto] = useState<Produto | null>(null);
  const [storyFoto, setStoryFoto] = useState<string | null>(null);
  const [storyToken, setStoryToken] = useState<string | null>(null);
  const [storyPreparandoLink, setStoryPreparandoLink] = useState(false);
  const [storySalvandoFoto, setStorySalvandoFoto] = useState(false);
  // Câmera: "cadastro" lê e abre o produto (ou o cadastro rápido); "campo" só preenche o código no formulário.
  const [camera, setCamera] = useState<"cadastro" | "campo" | null>(null);
  const [codigoNovo, setCodigoNovo] = useState<string | null>(null);
  // Foto escolhida na faixa de recentes: fica só marcada lá (sem repetir a miniatura em cima).
  const [fotoMidiaId, setFotoMidiaId] = useState<number | null>(null);

  const router = useRouter();

  function getToken() {
    return typeof window !== "undefined" ? localStorage.getItem("nexo_token") : null;
  }

  async function carregarEmpresaEProdutos() {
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
      if (empresas.length === 0) {
        setErro("Você ainda não tem nenhuma empresa cadastrada.");
        return;
      }
      const primeiraEmpresa = escolherEmpresa(empresas);
      setEmpresaId(primeiraEmpresa.id);
      setEmpresaNome(primeiraEmpresa.nome);
      setComandasHabilitadas(primeiraEmpresa.comandasHabilitadas ?? true);
      setNicho((primeiraEmpresa.nicho as Nicho) ?? "Outros");

      const resProdutos = await fetch(
        `${API_URL}/api/empresas/${primeiraEmpresa.id}/produtos`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (moduloIndisponivel(resProdutos)) {
        setErro(MODULO_INDISPONIVEL_MSG);
        return;
      }
      const listaProdutos = await resProdutos.json();
      setProdutos(listaProdutos);
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarEmpresaEProdutos();
  }, []);

  // Rascunho automático: se o celular fechar o app no meio do cadastro, o que foi digitado volta ao reabrir.
  const [recuperado, setRecuperado] = useState(false);
  const chaveRascunho = modalAberto === "editar" && produtoEditando ? `produto-${produtoEditando.id}` : "produto-novo";
  useRascunho(chaveRascunho, { form, atrib, combo, faixas }, modalAberto !== null, (v) => modalAberto === "novo" && !v.form.nome.trim() && !v.form.preco.trim() && !v.form.fotoUrl);

  function restaurar(r: Rascunho | null) {
    setRecuperado(!!r);
    return r;
  }

  function abrirNovo() {
    setErro(null);
    const copaoAguardando = lerRascunho<Rascunho>("produto-copao-aguardando-itens");
    if (copaoAguardando) apagarRascunho("produto-copao-aguardando-itens");
    const r = restaurar(copaoAguardando ?? lerRascunho<Rascunho>("produto-novo"));
    setForm(r?.form ?? formVazio);
    setAtrib(r?.atrib ?? atributosVazios());
    setGelada(null);
    setCombo(r?.combo ?? comboVazio);
    setTipoProduto(tipoDoCadastro(r?.combo, r?.form.conteudoMl));
    setFaixas(r?.faixas ?? []);
    setCategoriaSugerida("");
    setFotoMidiaId(null);
    setModalAberto("novo");
  }

  // Variação de um copão/combo (Copão com gelo de coco, Dose dupla): abre um produto novo com a mesma ficha,
  // para trocar só o nome, o preço e o item que muda. O original não é tocado.
  function criarVariacao(p: Produto) {
    setErro(null);
    setProdutoEditando(null);
    setForm({ ...formVazio, nome: `${p.nome} (variação)`, categoria: p.categoria ?? "", preco: String(p.preco), estoque: "0", estoqueMinimo: "0" });
    setAtrib(atributosVazios());
    setGelada(null);
    const comboDaVariacao: ComboForm = {
      ligado: true,
      mostrarItens: p.mostrarItensCombo !== false,
      itens: (p.itensCombo ?? []).map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, ml: i.ml ?? 0 })),
    };
    setCombo(comboDaVariacao);
    setTipoProduto(tipoDoCadastro(comboDaVariacao, ""));
    setFaixas([]);
    setCategoriaSugerida("");
    setFotoMidiaId(null);
    setRecuperado(false);
    setModalAberto("novo");
  }

  function descartarRascunho() {
    apagarRascunho(chaveRascunho);
    apagarRascunho("produto-copao-aguardando-itens");
    setRecuperado(false);
    if (modalAberto === "editar" && produtoEditando) abrirEdicao(produtoEditando, true);
    else {
      setForm(formVazio);
      setAtrib(atributosVazios());
      setCombo(comboVazio);
      setTipoProduto("comum");
      setFaixas([]);
      setCategoriaSugerida("");
    }
  }

  function abrirEdicao(p: Produto, ignorarRascunho = false) {
    setErro(null);
    setProdutoEditando(p);
    const r = ignorarRascunho ? restaurar(null) : restaurar(lerRascunho<Rascunho>(`produto-${p.id}`));
    // O estoque sempre abre com o número de agora (um rascunho antigo traria um estoque de antes das vendas).
    setForm(r?.form ? { ...r.form, estoque: String(p.estoque) } : {
      nome: p.nome,
      categoria: p.categoria ?? "",
      preco: String(p.preco),
      custo: String(p.custo),
      markup: textoDoMarkup(p.custo, p.preco),
      estoque: String(p.estoque),
      estoqueMinimo: String(p.estoqueMinimo),
      fotoUrl: p.fotoUrl ?? "",
      codigoBarras: p.codigoBarras ?? "",
      frase: p.frase ?? "",
      ncm: p.ncm ?? "",
      cstIbsCbs: p.cstIbsCbs ?? "",
      cClassTrib: p.cClassTrib ?? "",
      cest: p.cest ?? "",
      conteudoMl: p.conteudoMl ? String(p.conteudoMl) : "",
      unidadeMedida: p.unidadeMedida === "g" ? "g" : "ml",
    });
    setAtrib(r?.atrib ?? atributosDaApi(p.atributos));
    setGelada(p.atributos?.gelada ?? null);
    setFaixas(r?.faixas ?? faixasDoProduto(p));
    const comboInicial = r?.combo ?? (p.ehCombo ? { ligado: true, mostrarItens: p.mostrarItensCombo !== false, itens: (p.itensCombo ?? []).map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade, ml: i.ml ?? 0 })) } : comboVazio);
    setCombo(comboInicial);
    setTipoProduto(tipoDoCadastro(comboInicial, r?.form.conteudoMl ?? (p.conteudoMl ? String(p.conteudoMl) : "")));
    setCategoriaSugerida("");
    setFotoMidiaId(null);
    setConfirmarExcluir(false);
    setModalAberto("editar");
  }

  function fecharModal() {
    setErro(null);
    setModalAberto(null);
    setProdutoEditando(null);
    setConfirmarExcluir(false);
  }

  // Excluir: some da lista, da venda e do link; as vendas antigas continuam no histórico.
  async function excluirProduto() {
    const token = getToken();
    if (!token || !empresaId || !produtoEditando || salvando) return;
    setSalvando(true);
    setErro(null);
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/produtos/${produtoEditando.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não consegui excluir o produto."));
        setConfirmarExcluir(false);
        return;
      }
      apagarRascunho(`produto-${produtoEditando.id}`);
      fecharModal();
      await carregarEmpresaEProdutos();
    } catch {
      setErro(textoSemResposta());
    } finally {
      setSalvando(false);
    }
  }

  // Leu um código pela câmera do botão "Ler código": já existe → abre para editar; novo → cadastro rápido.
  function lerParaCadastro(codigo: string) {
    setCamera(null);
    const existente = acharPorCodigo(produtos, codigo);
    if (existente) abrirEdicao(existente);
    else setCodigoNovo(codigo);
  }

  // Código lido ou digitado que já é de outro produto: avisa na hora e não deixa salvar (a API também barra).
  const donoDoCodigo = modalAberto
    ? produtoComMesmoCodigo(produtos, form.codigoBarras, modalAberto === "editar" ? produtoEditando?.id : null)
    : undefined;

  // Trocar o tipo já deixa o formulário pronto: copão abre as 4 linhas (garrafa, energético, gelo, copo).
  function escolherTipo(tipo: TipoProduto) {
    setTipoProduto(tipo);
    setErro(null);
    if (tipo === "copao") {
      setCombo((c) => ({
        ...c,
        ligado: true,
        itens: c.itens.some((i) => i.produtoId > 0)
          ? c.itens
          : [{ produtoId: 0, quantidade: 1, ml: 60 }, { produtoId: 0, quantidade: 1 }, { produtoId: 0, quantidade: 1 }, { produtoId: 0, quantidade: 1 }],
      }));
      setForm((f) => ({ ...f, categoria: f.categoria || "Copão" }));
    } else {
      setCombo((c) => ({ ...c, ligado: false }));
      if (tipo === "garrafa") setForm((f) => ({ ...f, categoria: f.categoria || "Destilados" }));
    }
  }

  // Primeiro copão: guarda o que já foi digitado e abre o cadastro do item que falta, já preenchido.
  // Depois de salvar o item, "Novo produto" traz o copão de volta para continuar.
  function prepararItemDoCopao(chave: ChaveDoPreparoCopao) {
    guardarRascunho("produto-copao-aguardando-itens", { form, atrib, combo, faixas });
    setErro(null);
    setAtrib(atributosVazios());
    setCombo(comboVazio);
    setFaixas([]);
    setCategoriaSugerida("");
    if (chave === "garrafa") {
      setTipoProduto("garrafa");
      setForm({ ...formVazio, nome: "Whisky 1 litro", categoria: "Destilados", conteudoMl: "1000" });
    } else {
      const exemplos = {
        energetico: { nome: "Energético", categoria: "Energéticos" },
        gelo: { nome: "Gelo", categoria: "Gelo" },
        copo: { nome: "Copo descartável", categoria: "Descartáveis" },
      } as const;
      setTipoProduto("comum");
      setForm({ ...formVazio, ...exemplos[chave] });
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || !empresaId) return;
    const token = getToken();
    if (!token) return;
    const codigoDigitado = normalizarCodigo(form.codigoBarras);
    if (codigoDigitado && erroDoCodigo(codigoDigitado)) {
      setErro(erroDoCodigo(codigoDigitado));
      return;
    }
    if (donoDoCodigo) {
      setErro(`Esse código já está no produto "${donoDoCodigo.nome}". Use outro código ou abra esse produto.`);
      return;
    }

    if (tipoProduto === "garrafa" && !(Number(form.conteudoMl) > 0)) {
      setErro(form.unidadeMedida === "g"
        ? "Informe o conteúdo do saco em gramas (ex.: 5000 para gelo de 5 kg). É isso que permite baixar por grama."
        : "Informe o conteúdo da garrafa em ml (ex.: 1000 para whisky de 1 litro). É isso que permite vender em dose.");
      return;
    }
    const itensDoCombo = combo.itens.filter((i) => i.produtoId > 0);
    if (tipoProduto === "copao") {
      const dose = itensDoCombo.find((i) => (i.ml ?? 0) > 0);
      if (!dose) {
        setErro("No copão, escolha a garrafa (whisky, vodka ou gin) e ponha a dose em ml, ex.: 60.");
        return;
      }
      const garrafa = produtos.find((o) => o.id === dose.produtoId);
      if (!garrafa || !(garrafa.conteudoMl ?? 0)) {
        setErro(`A garrafa escolhida ainda não tem o conteúdo em ml. Cadastre ela primeiro como "Garrafa para dose" (ex.: 1000 ml), depois volte ao copão.`);
        return;
      }
    }
    if (combo.ligado && erroDoCombo(itensDoCombo)) {
      setErro(erroDoCombo(itensDoCombo));
      return;
    }

    const faixasApi = faixasParaApi(faixas);
    if (erroDasFaixas(faixasApi)) {
      setErro(erroDasFaixas(faixasApi));
      return;
    }

    const editando = modalAberto === "editar" && produtoEditando;
    const url = editando
      ? `${API_URL}/api/empresas/${empresaId}/produtos/${produtoEditando!.id}`
      : `${API_URL}/api/empresas/${empresaId}/produtos`;

    setSalvando(true);
    try {
      const res = await fetch(url, {
        method: editando ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          nome: form.nome,
          categoria: form.categoria,
          preco: Number(form.preco),
          // Combo: o custo é a soma dos itens (a API calcula do mesmo jeito).
          custo: combo.ligado ? custoCombo : Number(form.custo),
          faixasPreco: ehDeposito ? undefined : faixasApi,
          mostrarItensCombo: combo.ligado ? combo.mostrarItens !== false : undefined,
          // Combo não tem estoque próprio: quem baixa são os produtos de dentro.
          estoque: combo.ligado ? 0 : Number(form.estoque),
          // O estoque que estava na tela ao abrir: a API soma só a diferença, e uma venda feita enquanto a tela
          // estava aberta não é desfeita.
          estoqueAnterior: editando && !produtoEditando?.ehCombo ? produtoEditando!.estoque : undefined,
          estoqueMinimo: combo.ligado ? 0 : Number(form.estoqueMinimo),
          fotoUrl: form.fotoUrl || null,
          // Frase embaixo do nome: texto vazio apaga; rascunho antigo sem o campo não manda nada.
          frase: ehDeposito || form.frase === undefined ? undefined : form.frase.trim(),
          // Lista com itens = combo; lista vazia = produto comum (desfaz um combo que existia).
          itensCombo: combo.ligado ? itensDoCombo : editando && produtoEditando?.ehCombo ? [] : undefined,
          // Texto vazio apaga o código; rascunho antigo sem o campo não manda nada e a API mantém o que tinha.
          codigoBarras: form.codigoBarras === undefined ? undefined : normalizarCodigo(form.codigoBarras),
          // NCM do cupom/nota: texto vazio apaga; rascunho antigo sem o campo não manda nada.
          ncm: form.ncm === undefined ? undefined : form.ncm.replace(/\D/g, ""),
          // Reforma tributária: só o Comércio (varejo e depósito) manda; nos outros ramos fica como está no banco.
          cstIbsCbs: !comPrecificacao || form.cstIbsCbs === undefined ? undefined : form.cstIbsCbs.replace(/\D/g, ""),
          cClassTrib: !comPrecificacao || form.cClassTrib === undefined ? undefined : form.cClassTrib.replace(/\D/g, ""),
          // CEST: texto vazio apaga; rascunho antigo sem o campo não manda nada.
          cest: form.cest === undefined ? undefined : form.cest.replace(/\D/g, ""),
          conteudoMl: form.conteudoMl === undefined ? undefined : Math.trunc(Number(form.conteudoMl)) || 0,
          // Garrafa (ml) ou gelo a granel (g); nos outros tipos a API decide pela falta de conteúdo (unidade).
          unidadeMedida: tipoProduto === "garrafa" ? (form.unidadeMedida === "g" ? "g" : "ml") : undefined,
          // Em "Outros" não há campos extras: não manda nada e a API mantém o que já estava gravado.
          // Depósito só manda a escolha "gelada ou natural", e só se a dona mexeu nela.
          atributos: ehDeposito ? (gelada === null ? undefined : { gelada }) : nichoDoForm === "Outros" ? undefined : atributosParaApi(atrib),
        }),
      });

      if (!res.ok) {
        setErro(await mensagemDeErro(res, "Não foi possível salvar o produto."));
        return;
      }

      apagarRascunho(chaveRascunho); // salvou: o rascunho não é mais necessário
      if (tipoProduto === "copao") apagarRascunho("produto-copao-aguardando-itens");
      fecharModal();
      await carregarEmpresaEProdutos();
    } catch (e) {
      setErro(textoDoErro(e, textoSemResposta()));
    } finally {
      setSalvando(false);
    }
  }

  // Foto escolhida na biblioteca: devolve a foto inteira (a que acabou de ser enviada já vem pronta).
  async function fotoDaMidia(m: MidiaResumo, dataUrl?: string): Promise<string | null> {
    if (dataUrl) return dataUrl;
    const r = await api(`/midias/${m.id}/arquivo`);
    if (!r.ok) {
      setErro("Não consegui carregar essa foto. Tente outra.");
      return null;
    }
    await api(`/midias/${m.id}/usar`, { method: "POST" });
    return blobParaDataUrl(await r.blob());
  }

  async function alternarLinkStory(produto: Produto, ativo: boolean) {
    if (!empresaId) return;
    const token = getToken();
    if (!token) return;
    await fetch(`${API_URL}/api/empresas/${empresaId}/produtos/${produto.id}/link-story`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ ativo }),
    });
    setStoryProduto((atual) => (atual && atual.id === produto.id ? { ...atual, linkStoryAtivo: ativo } : atual));
    await carregarEmpresaEProdutos();
  }

  // Fluxo único e direto: clicar em "Criar Story" já gera o link (se ainda não
  // existir) e abre a arte pronta pra baixar — sem passos extras pra decidir.
  async function abrirCriarStory(produto: Produto) {
    setErro(null);
    setStoryProduto(produto);
    setStoryFoto(produto.fotoUrl ?? null);
    setStoryToken(produto.linkStoryToken ?? null);

    if (!produto.linkStoryToken && empresaId) {
      setStoryPreparandoLink(true);
      const token = getToken();
      try {
        const res = await fetch(`${API_URL}/api/empresas/${empresaId}/produtos/${produto.id}/link-story`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const data = await res.json();
          setStoryToken(data.linkStoryToken);
        }
      } finally {
        setStoryPreparandoLink(false);
      }
      carregarEmpresaEProdutos();
    }
  }

  function fecharStory() {
    setStoryProduto(null);
  }

  async function salvarStoryFoto(dataUrl: string) {
    if (!storyProduto || !empresaId) return;
    setStoryFoto(dataUrl);
    setStorySalvandoFoto(true);
    const token = getToken();
    try {
      await fetch(`${API_URL}/api/empresas/${empresaId}/produtos/${storyProduto.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          nome: storyProduto.nome,
          categoria: storyProduto.categoria,
          preco: storyProduto.preco,
          custo: storyProduto.custo,
          estoque: storyProduto.estoque,
          estoqueMinimo: storyProduto.estoqueMinimo,
          fotoUrl: dataUrl,
        }),
      });
      await carregarEmpresaEProdutos();
    } finally {
      setStorySalvandoFoto(false);
    }
  }

  const categorias = Array.from(
    new Set(produtos.map((p) => p.categoria).filter((c): c is string => !!c))
  ).sort();

  // Custo do combo que está no formulário: soma do custo de cada item vezes a quantidade.
  const preparoCopao = preparoDoCopao(produtos.filter((o) => o.id !== produtoEditando?.id));
  const faltamParaCopao = preparoCopao.filter((i) => !i.presente);
  const custoCombo = custoDoCombo(combo.itens.filter((i) => i.produtoId > 0), new Map(produtos.map((o) => [o.id, o.custo])), new Map(produtos.map((o) => [o.id, o.conteudoMl ?? 0])));
  // Combo: quando os itens mudam, o custo muda sozinho. O preço de venda fica como está e o markup se ajusta a ele,
  // para o preço não mudar escondido (a margem e o lucro embaixo mostram a conta nova na hora).
  useEffect(() => {
    if (!comPrecificacao || !combo.ligado || modalAberto === null) return;
    setForm((f) => {
      const markup = textoDoMarkup(custoCombo, f.preco);
      return (f.markup ?? "") === markup ? f : { ...f, markup };
    });
  }, [custoCombo, combo.ligado, comPrecificacao, modalAberto]);
  const custoDoForm = combo.ligado ? custoCombo : Number(String(form.custo).replace(",", ".")) || 0;
  const resumoPreco = resumoDaPrecificacao(custoDoForm, form.preco);
  function mudarCusto(valor: string) {
    setForm((f) => {
      // Com markup preenchido, o custo novo recalcula a venda. Sem markup, a venda fica e o markup é calculado.
      // Custo zero ou vazio (apagou para digitar outro): não dá para calcular, então markup e venda ficam como estão
      // e o resumo mostra 0%. Assim, apagar o custo para corrigir não perde o markup digitado.
      if (!(Number(String(valor).replace(",", ".")) > 0)) return { ...f, custo: valor };
      if ((f.markup ?? "").trim()) {
        const venda = textoDaVenda(valor, f.markup ?? "");
        if (venda) return { ...f, custo: valor, preco: venda };
      }
      return { ...f, custo: valor, markup: textoDoMarkup(valor, f.preco) };
    });
  }
  function mudarMarkup(valor: string) {
    setForm((f) => {
      const venda = textoDaVenda(custoDoForm, valor);
      return { ...f, markup: valor, preco: venda || f.preco };
    });
  }
  function mudarVenda(valor: string) {
    setForm((f) => ({ ...f, preco: valor, markup: textoDoMarkup(custoDoForm, valor) }));
  }
  // Produto com estoque próprio (ex.: a figura Jesus) não vira combo, senão o estoque dele some das vendas.
  const comboBloqueado = modalAberto === "editar" && !!produtoEditando && !produtoEditando.ehCombo && produtoEditando.estoque !== 0;

  const produtosFiltrados = produtos.filter((p) => {
    if (!combina(busca, [p.nome, p.codigoBarras, p.categoria])) return false;
    if (filtroCategoria && p.categoria !== filtroCategoria) return false;
    if (filtroEstoque === "sem" && p.estoque > 0) return false;
    if (filtroEstoque === "baixo" && !(p.estoque > 0 && p.estoque <= p.estoqueMinimo)) return false;
    if (filtroEstoque === "ok" && p.estoque <= p.estoqueMinimo) return false;
    return true;
  });

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-5xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0">
        <PageHeader
          titulo="Produtos"
          acao={
            <div className="flex flex-wrap gap-2">
              <button data-ajuda="produto-ler-codigo" onClick={() => setCamera("cadastro")} className={botaoSecundario}>
                📷 Ler código
              </button>
              <button data-ajuda="produto-novo" onClick={abrirNovo} className={botaoPrimario}>
                + Novo produto
              </button>
            </div>
          }
        />

        {produtos.length > 0 && (
          <div className="flex flex-wrap gap-3 mb-4">
            <SearchInput value={busca} onChange={setBusca} placeholder="Buscar produto (/ mostra todos)" className="max-w-xs flex-1" />
            <select
              value={filtroCategoria}
              onChange={(e) => setFiltroCategoria(e.target.value)}
              className={`${inputStyle} w-40`}
            >
              <option value="">Todas categorias</option>
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={filtroEstoque}
              onChange={(e) => setFiltroEstoque(e.target.value)}
              className={`${inputStyle} w-44`}
            >
              <option value="">Qualquer estoque</option>
              <option value="sem">Sem estoque</option>
              <option value="baixo">Estoque baixo</option>
              <option value="ok">Em estoque</option>
            </select>
          </div>
        )}

        {erro && !modalAberto && <p className="text-sm text-red-600 mb-4">{erro}</p>}

        <div className={`${cardStyle} overflow-x-auto`}>
          <table className="tabela-cartoes w-full text-sm min-w-[640px]">
            <thead>
              <tr className="text-left text-black/60 dark:text-white/60 border-b border-black/10 dark:border-white/10">
                <th className="py-2.5 px-4 font-medium">Nome</th>
                <th className="py-2.5 px-4 font-medium">Categoria</th>
                <th className="py-2.5 px-4 font-medium">Preço</th>
                <th className="py-2.5 px-4 font-medium">Estoque</th>
                {temInteresses && <th className="py-2.5 px-4 font-medium">Story</th>}
                <th className="py-2.5 px-4 font-medium text-center">Ações</th>
              </tr>
            </thead>
            <tbody>
              {produtosFiltrados.map((p) => {
                const badge = badgeEstoque(p.estoque, p.estoqueMinimo);
                return (
                  <tr key={p.id} className="border-b border-black/5 dark:border-white/5 last:border-0">
                    <td className="py-2.5 px-4">
                      <div>
                        {p.ehCombo && (
                          <span className="mr-1.5 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900 dark:bg-violet-300/20 dark:text-violet-100">
                            🎁 Combo
                          </span>
                        )}
                        {p.nome}
                      </div>
                      {p.ehCombo && <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{resumoDoCombo(p.itensCombo)}{p.lucro !== undefined && ` · lucro R$ ${p.lucro.toFixed(2).replace(".", ",")}`}</div>}
                      {(p.conteudoMl ?? 0) > 0 && (() => {
                        const u = p.unidadeMedida === "g" ? "g" : "ml";
                        return <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{u === "g" ? "Saco" : "Garrafa"} de {p.conteudoMl}{u}{(p.estoqueMl ?? 0) > 0 && ` · aberto com ${Math.round(p.estoqueMl ?? 0)}${u}`}</div>;
                      })()}
                      {p.codigoBarras && <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">{p.codigoBarras}</div>}
                      {!ehDeposito && resumoDosAtributos(nicho, p.atributos).length > 0 && (
                        <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{resumoDosAtributos(nicho, p.atributos).join(" · ")}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4">{p.categoria}</td>
                    <td className="py-2.5 px-4">
                      {reais(p.preco)}
                      {(p.faixasPreco?.length ?? 0) > 0 && (
                        <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">{textoDasFaixas(p.preco, p.faixasPreco)}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2">
                        <span className={p.estoque < 0 ? "text-red-600 font-medium" : ""}>{p.estoque}</span>
                        {p.ehCombo && <span className="text-xs text-slate-500 dark:text-slate-400">pra montar</span>}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${badge.classe}`}>
                          {badge.texto}
                        </span>
                      </div>
                    </td>
                    {temInteresses && (
                      <td className="py-2.5 px-4">
                        <button onClick={() => abrirCriarStory(p)} className={`${botaoTexto} whitespace-nowrap`}>
                          📸 Criar Story
                        </button>
                      </td>
                    )}
                    <td className="py-2.5 px-4 text-center">
                      <button onClick={() => abrirEdicao(p)} className={botaoTexto}>
                        Editar
                      </button>
                      {p.ehCombo && (
                        <button onClick={() => criarVariacao(p)} className={`${botaoTexto} mt-1 block whitespace-nowrap`}>
                          Criar variação
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {produtosFiltrados.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 px-4 text-center text-black/60 dark:text-white/55">
                    {carregando
                      ? "Carregando..."
                      : produtos.length === 0
                      ? "Nenhum produto cadastrado."
                      : "Nenhum produto encontrado pra esse filtro."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>

      {modalAberto && (
        <Modal
          titulo={modalAberto === "novo" ? "Novo produto" : `Editar ${produtoEditando?.nome}`}
          onFechar={fecharModal}
        >
          <form onSubmit={salvar} className="flex flex-col gap-3">
            {recuperado && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-sky-100 p-3 text-sm text-sky-900 dark:bg-sky-400/20 dark:text-sky-100">
                <span className="flex-1">Recuperamos o que você tinha digitado.</span>
                <button type="button" onClick={descartarRascunho} className="font-bold underline">
                  Começar do zero
                </button>
              </div>
            )}
            {(ehDeposito || ramo === "Alimentacao") && (
              <div className="flex flex-col gap-2">
                <span className={labelStyle}>Tipo do produto</span>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    ["comum", "Produto comum", "lata, fardo, cigarro"],
                    ["copao", "🥃 Copão / dose", "whisky + energético + gelo"],
                    ["garrafa", "🍾 Garrafa / gelo p/ dose", "whisky em ml, gelo em g"],
                  ] as [TipoProduto, string, string][]).map(([valor, rotulo, ajuda]) => (
                    <button
                      key={valor}
                      type="button"
                      disabled={valor === "copao" && comboBloqueado}
                      onClick={() => escolherTipo(valor)}
                      aria-pressed={tipoProduto === valor}
                      className={`min-h-14 rounded-2xl border px-2 py-2 text-left disabled:opacity-50 ${tipoProduto === valor ? "border-violet-600 bg-violet-100 dark:bg-violet-400/20" : "border-slate-200 dark:border-slate-700"}`}
                    >
                      <span className="block text-sm font-bold">{rotulo}</span>
                      <span className="block text-xs text-slate-600 dark:text-slate-300">{ajuda}</span>
                    </button>
                  ))}
                </div>
                {tipoProduto === "copao" && faltamParaCopao.length > 0 && (
                  <div role="alert" className="rounded-2xl bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-400/20 dark:text-amber-100">
                    <strong>Antes do copão, cadastre o que vai dentro dele.</strong>
                    <p className="mt-1">Sem esses produtos, não dá para montar o copão nem baixar o estoque na venda:</p>
                    <ul className="mt-2 flex flex-col gap-2">
                      {preparoCopao.map((item) => (
                        <li key={item.chave} className="flex flex-wrap items-center gap-2">
                          <span className="flex-1">{item.presente ? "✓" : "Falta:"} {item.rotulo}</span>
                          {!item.presente && modalAberto === "novo" && (
                            <button type="button" onClick={() => prepararItemDoCopao(item.chave)} className="min-h-10 rounded-xl bg-amber-950 px-3 font-bold text-white dark:bg-amber-100 dark:text-amber-950">
                              Cadastrar agora
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2">Depois de salvar o item, toque em <strong>Novo produto</strong>: o copão volta preenchido para continuar.</p>
                  </div>
                )}
                {tipoProduto === "copao" && faltamParaCopao.length === 0 && (
                  <p className="rounded-2xl bg-violet-50 p-3 text-sm dark:bg-violet-400/10">
                    <strong>Como cadastrar o copão:</strong> dê o nome e o preço, escolha a garrafa com a dose em ml e
                    energético, gelo e copo abaixo. Na venda, baixa a dose da garrafa aberta e 1 de cada item.
                  </p>
                )}
                {tipoProduto === "garrafa" && (
                  <p className="rounded-2xl bg-violet-50 p-3 text-sm dark:bg-violet-400/10">
                    <strong>Garrafa para dose:</strong> cadastre o whisky/vodka/gin fechado com preço, custo, estoque e o
                    conteúdo em ml abaixo (ex.: 1000). Depois ele entra no copão pela dose.
                  </p>
                )}
                {comboBloqueado && produtoEditando && tipoProduto !== "copao" && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {produtoEditando.nome} tem estoque próprio ({produtoEditando.estoque}), então não vira copão. Para o copão, crie um produto novo e coloque ele dentro.
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label className={labelStyle}>Nome</label>
              <input
                value={form.nome}
                onChange={(e) => {
                  const nome = filtrarNomeDeItem(e.target.value);
                  const sugestao = ehDeposito ? categoriaSugeridaDoProduto(nome) : "";
                  const podeSugerir = !form.categoria || form.categoria === categoriaSugerida;
                  if (podeSugerir) setCategoriaSugerida(sugestao);
                  setForm({ ...form, nome, categoria: podeSugerir ? sugestao : form.categoria });
                }}
                required
                autoFocus
                placeholder={tipoProduto === "copao" ? "Ex.: Copão de whisky" : tipoProduto === "garrafa" ? "Ex.: Whisky 1 litro" : exemploNomeDoProduto(ramo, nicho)}
                className={inputStyle}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className={labelStyle} htmlFor="produto-codigo">Código de barras (opcional)</label>
              <div className="flex gap-2">
                <input
                  id="produto-codigo"
                  value={form.codigoBarras ?? ""}
                  onChange={(e) => setForm({ ...form, codigoBarras: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Bipe ou digite o código"
                  className={`${inputStyle} min-w-0 flex-1 font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal`}
                />
                <button
                  type="button"
                  onClick={() => setCamera("campo")}
                  aria-label="Ler o código com a câmera"
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-violet-200 text-xl text-violet-950 hover:bg-violet-300 sm:h-11 sm:w-11 dark:bg-violet-300/25 dark:text-violet-50"
                >
                  📷
                </button>
              </div>
              {donoDoCodigo && (
                <div role="alert" className="flex flex-wrap items-center gap-x-2 rounded-2xl bg-amber-100 px-3 py-2 text-sm text-amber-950 dark:bg-amber-400/20 dark:text-amber-100">
                  <span className="flex-1">
                    Esse código já está no produto <strong>{donoDoCodigo.nome}</strong>.
                  </span>
                  <button type="button" onClick={() => abrirEdicao(donoDoCodigo)} className="font-semibold underline">
                    Abrir esse produto
                  </button>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <label className={labelStyle}>Foto (opcional) — toque em uma recente ou envie outra</label>
              {/* Foto que o produto já tinha (não está marcada na faixa de recentes): aparece uma vez aqui. */}
              {form.fotoUrl && fotoMidiaId === null && (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={form.fotoUrl} alt="" className="h-16 w-16 rounded-2xl border border-slate-200 object-cover dark:border-slate-700" />
                  <button type="button" onClick={() => setForm((f) => ({ ...f, fotoUrl: "" }))} className={botaoTexto}>
                    Remover foto
                  </button>
                </div>
              )}
              {form.fotoUrl && fotoMidiaId !== null && (
                <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <span>Foto escolhida: a marcada abaixo.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setForm((f) => ({ ...f, fotoUrl: "" }));
                      setFotoMidiaId(null);
                    }}
                    className={botaoTexto}
                  >
                    Remover foto
                  </button>
                </div>
              )}
              <BibliotecaRapida
                selecionadaId={form.fotoUrl ? fotoMidiaId : null}
                aoEscolher={async (m, d) => {
                  // Tocar de novo na foto marcada desmarca.
                  if (m.id === fotoMidiaId && form.fotoUrl) {
                    setForm((f) => ({ ...f, fotoUrl: "" }));
                    setFotoMidiaId(null);
                    return;
                  }
                  const url = await fotoDaMidia(m, d);
                  if (url) {
                    setForm((f) => ({ ...f, fotoUrl: url }));
                    setFotoMidiaId(m.id);
                  }
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className={labelStyle}>Categoria{ehDeposito ? " (automática, pode trocar)" : ""}</label>
              <input
                value={form.categoria}
                onChange={(e) => { setCategoriaSugerida(""); setForm({ ...form, categoria: e.target.value }); }}
                className={inputStyle}
                placeholder={ehDeposito ? undefined : "Toque numa abaixo ou escreva outra"}
              />
              {/* Depósito já sugere a categoria sozinho pelo nome: lá o cadastro fica limpo, sem os botões. */}
              {!ehDeposito && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {[...new Set([...categoriasProntas(ramo, nicho), ...categorias])].slice(0, 8).map((c) => (
                    <button key={c} type="button" onClick={() => { setCategoriaSugerida(""); setForm((f) => ({ ...f, categoria: c })); }} aria-pressed={form.categoria === c} className={form.categoria === c ? SUAVE.chipAtivo : SUAVE.chip}>
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!ehDeposito && <CamposDoNicho nicho={nichoDoForm} valor={atrib} aoMudar={setAtrib} />}
            {ehDeposito && (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={gelada ?? (modalAberto === "editar" && !!produtoEditando?.sugereGelada)}
                  onChange={(e) => setGelada(e.target.checked)}
                />
                <span className={labelStyle}>No pedido pelo site, o cliente escolhe gelada ou natural</span>
              </label>
            )}
            {comPrecificacao ? (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-3 gap-2">
                  <div className="flex min-w-0 flex-col justify-end gap-1">
                    <label htmlFor="preco-custo" className={labelStyle}>{combo.ligado ? "Custo (soma dos itens)" : "Preço de custo (R$)"}</label>
                    <input
                      id="preco-custo"
                      type="number" min={0} inputMode="decimal"
                      step="0.01"
                      value={combo.ligado ? String(custoCombo) : form.custo}
                      onChange={(e) => mudarCusto(e.target.value)}
                      readOnly={combo.ligado}
                      required
                      className={`${inputStyle} ${combo.ligado ? "opacity-70" : ""}`}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col justify-end gap-1">
                    <label htmlFor="preco-markup" className={labelStyle}>Markup (%)</label>
                    <input
                      id="preco-markup"
                      type="number" inputMode="decimal"
                      step="0.1"
                      placeholder="Opcional"
                      value={form.markup ?? ""}
                      onChange={(e) => mudarMarkup(e.target.value)}
                      className={inputStyle}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col justify-end gap-1">
                    <label htmlFor="preco-venda" className={labelStyle}>{ehDeposito && tipoProduto === "copao" ? "Venda do copão (R$)" : ehDeposito && tipoProduto === "garrafa" ? "Venda da garrafa (R$)" : "Preço de venda (R$)"}</label>
                    <input
                      id="preco-venda"
                      type="number" min={0} inputMode="decimal"
                      step="0.01"
                      value={form.preco}
                      onChange={(e) => mudarVenda(e.target.value)}
                      required
                      className={inputStyle}
                    />
                  </div>
                </div>
                <div
                  role="status"
                  className={`rounded-xl p-3 text-sm ${resumoPreco.prejuizo
                    ? "bg-red-50 text-red-800 ring-1 ring-red-300 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-400/40"
                    : "bg-emerald-50 text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100"}`}
                >
                  <p className="font-semibold">{resumoPreco.prejuizo ? "Prejuízo! " : ""}{resumoPreco.texto}</p>
                  {resumoPreco.prejuizo && <p className="mt-1 text-xs font-semibold">O preço de venda está menor que o custo.</p>}
                  {resumoPreco.semCusto && <p className="mt-1 text-xs">Coloque o custo para ver a margem e o lucro.</p>}
                  <p className="mt-1 text-xs opacity-90">Markup = acréscimo sobre o custo. Margem = o que sobra da venda.</p>
                </div>
              </div>
            ) : (
            <>
            <div className="flex gap-3">
              <div className="flex flex-col gap-1 flex-1 min-w-0">
                <label className={labelStyle}>{tipoProduto === "copao" ? "Preço do copão" : tipoProduto === "garrafa" ? "Preço da garrafa fechada" : "Preço"}</label>
                <input
                  type="number" min={0} inputMode="decimal"
                  step="0.01"
                  value={form.preco}
                  onChange={(e) => setForm({ ...form, preco: e.target.value })}
                  required
                  className={inputStyle}
                />
              </div>
              <div className="flex flex-col gap-1 flex-1 min-w-0">
                <label className={labelStyle}>{combo.ligado ? "Custo do copão (soma)" : "Custo"}</label>
                <input
                  type="number" min={0} inputMode="decimal"
                  step="0.01"
                  value={combo.ligado ? String(custoCombo) : form.custo}
                  onChange={(e) => setForm({ ...form, custo: e.target.value })}
                  readOnly={combo.ligado}
                  required
                  className={`${inputStyle} ${combo.ligado ? "opacity-70" : ""}`}
                />
              </div>
            </div>
            {tipoProduto === "copao" && Number(form.preco) > 0 && (
              <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">
                Custo {reais(custoCombo)} · Lucro por copão: {reais((Number(form.preco) - custoCombo))}
              </p>
            )}
            </>
            )}
            {tipoProduto === "garrafa" && Number(form.conteudoMl) > 0 && Number(form.custo) > 0 && (
              <p className="rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-900 dark:bg-emerald-400/10 dark:text-emerald-100">
                Dá {Math.floor(Number(form.conteudoMl) / 60)} doses de 60 ml · custo da dose: {reais(((Number(form.custo) / Number(form.conteudoMl)) * 60))}
              </p>
            )}
            {combo.ligado ? (
              <div className="rounded-xl bg-slate-50 p-3 text-sm dark:bg-white/5">
                <span className="font-semibold">Estoque do combo: </span>
                {modalAberto === "editar" && produtoEditando?.ehCombo
                  ? `dá para montar ${produtoEditando.estoque} agora.`
                  : "sai dos produtos de dentro."}
                <span className="block text-xs text-slate-600 dark:text-slate-300">Para mudar, ajuste o estoque de cada produto do combo.</span>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <div className="flex gap-3">
                  <div className="flex flex-col gap-1 flex-1 min-w-0">
                    <label className={labelStyle} htmlFor="produto-estoque">Estoque</label>
                    <input
                      id="produto-estoque"
                      type="number" min={0} inputMode="numeric"
                      value={form.estoque}
                      onChange={(e) => setForm({ ...form, estoque: e.target.value })}
                      required
                      readOnly={temModuloDeposito && modalAberto === "editar"}
                      className={`${inputStyle} ${temModuloDeposito && modalAberto === "editar" ? "opacity-70" : ""}`}
                    />
                  </div>
                  <div className="flex flex-col gap-1 flex-1 min-w-0">
                    <label className={labelStyle} htmlFor="produto-estoque-min">Estoque mín.</label>
                    <input
                      id="produto-estoque-min"
                      type="number" min={0} inputMode="numeric"
                      value={form.estoqueMinimo}
                      onChange={(e) => setForm({ ...form, estoqueMinimo: e.target.value })}
                      required
                      className={inputStyle}
                    />
                  </div>
                </div>
                {modalAberto === "editar" && temModuloDeposito && (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Para mudar o estoque, lance a entrada ou a saída em <a href="/deposito" className="font-semibold underline">Depósito</a>, com fornecedor ou motivo.
                  </p>
                )}
                {modalAberto === "editar" && !temModuloDeposito && (
                  <AjusteDeEstoque
                    atual={Number(form.estoque) || 0}
                    aoMudar={(novo) => setForm((f) => ({ ...f, estoque: String(novo) }))}
                    original={produtoEditando?.estoque ?? 0}
                  />
                )}
                {modalAberto === "editar" && produtoEditando && empresaId && (
                  <HistoricoDoEstoque empresaId={empresaId} produtoId={produtoEditando.id} token={getToken() ?? ""} />
                )}
              </div>
            )}
            {!ehDeposito && (
            <div className="flex flex-col gap-2">
              <span className={labelStyle}>Preço por quantidade (opcional)</span>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Ex.: 2 por R$ 25. Na venda de 2, cobra R$ 25 em vez de 2 vezes o preço.
                {faixas.length > 0 && form.preco && ` Fica: ${textoDasFaixas(Number(form.preco), faixasParaApi(faixas).filter((f) => f.quantidade >= 2 && f.preco > 0))}.`}
              </p>
              {faixas.map((f, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="number"
                    min="2"
                    inputMode="numeric"
                    aria-label={`Quantidade da faixa ${idx + 1}`}
                    value={f.quantidade}
                    onChange={(e) => setFaixas((l) => l.map((x, j) => (j === idx ? { ...x, quantidade: e.target.value } : x)))}
                    className={`${inputStyle} w-20`}
                  />
                  <span className="text-sm">por R$</span>
                  <input
                    type="number" min={0}
                    step="0.01"
                    inputMode="decimal"
                    aria-label={`Preço da faixa ${idx + 1}`}
                    value={f.preco}
                    onChange={(e) => setFaixas((l) => l.map((x, j) => (j === idx ? { ...x, preco: e.target.value } : x)))}
                    className={`${inputStyle} min-w-0 flex-1`}
                  />
                  <button
                    type="button"
                    aria-label="Tirar este preço por quantidade"
                    onClick={() => setFaixas((l) => l.filter((_, j) => j !== idx))}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 font-bold dark:bg-slate-700"
                  >
                    ×
                  </button>
                </div>
              ))}
              {faixas.length < 5 && (
                <button
                  type="button"
                  onClick={() => setFaixas((l) => [...l, { quantidade: String(Math.max(2, ...l.map((x) => (Number(x.quantidade) || 1) + 1))), preco: "" }])}
                  className={`${botaoTexto} self-start`}
                >
                  + Preço por quantidade
                </button>
              )}
            </div>
            )}
            {tipoProduto === "garrafa" && (
              <div className="flex flex-col gap-1">
                <span className={labelStyle}>Como baixa na ficha</span>
                <div className="flex gap-2 pb-1">
                  {([["ml", "Em ml (garrafa, energético 2 L)"], ["g", "Em gramas (gelo a granel)"]] as ["ml" | "g", string][]).map(([u, rotulo]) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, unidadeMedida: u }))}
                      aria-pressed={(form.unidadeMedida ?? "ml") === u}
                      className={(form.unidadeMedida ?? "ml") === u ? SUAVE.chipAtivo : SUAVE.chip}
                    >
                      {rotulo}
                    </button>
                  ))}
                </div>
                <label className={labelStyle} htmlFor="produto-conteudo-ml">
                  {form.unidadeMedida === "g" ? "Conteúdo do saco em gramas (obrigatório)" : "Conteúdo da garrafa em ml (obrigatório p/ dose)"}
                </label>
                <input
                  id="produto-conteudo-ml"
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={form.conteudoMl ?? ""}
                  onChange={(e) => setForm({ ...form, conteudoMl: e.target.value })}
                  placeholder={form.unidadeMedida === "g" ? "Ex.: 5000 para saco de 5 kg" : "Ex.: 1000 para whisky de 1 litro"}
                  className={inputStyle}
                />
                <span className="text-xs text-black/60 dark:text-white/55">
                  {form.unidadeMedida === "g"
                    ? "Ex.: saco de gelo de 5 kg = 5000. O estoque continua em sacos fechados, e o copão baixa só os gramas (ex.: 300 g)."
                    : "Ex.: whisky de 1 litro = 1000. Com isso o copão baixa só a dose (ex.: 60 ml) e o sistema sabe o custo por ml."}
                </span>
              </div>
            )}
            {tipoProduto === "copao" && (
              <div className="flex flex-col gap-2 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                <span className="text-sm font-bold">O que vai dentro do copão</span>
                <>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Linha 1 é a garrafa: escolha e ponha a dose em ml (ex.: 100). Nas outras, escolha energético, gelo e copo e deixe a quantidade 1. Gelo a granel ou energético de garrafa: ponha os gramas ou ml no último campo (ex.: 300 g, 250 ml). Linha que não usar, tire no ×.
                    </p>
                    {combo.itens.map((item, idx) => (
                      <div key={idx} className="flex flex-col gap-1">
                        <span className="text-xs font-bold">{["1. Garrafa (whisky/vodka/gin) — dose em ml", "2. Energético", "3. Gelo", "4. Copo"][idx] ?? `Item extra ${idx - 3}`}</span>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Produto ${idx + 1} do combo`}
                          value={item.produtoId || ""}
                          onChange={(e) =>
                            setCombo((c) => ({ ...c, itens: c.itens.map((it, j) => (j === idx ? { ...it, produtoId: Number(e.target.value) } : it)) }))
                          }
                          className={`${inputStyle} min-w-0 flex-1`}
                        >
                          <option value="">Escolha o produto</option>
                          {produtos
                            .filter((o) => o.id !== produtoEditando?.id)
                            .map((o) =>
                              // Combo não entra dentro de outro combo: aparece apagado, para a dona entender por que não dá.
                              o.ehCombo ? (
                                <option key={o.id} value={o.id} disabled>
                                  {o.nome} (é copão/combo, não entra em outro)
                                </option>
                              ) : (
                                <option key={o.id} value={o.id}>
                                  {o.nome} (estoque {o.estoque}{(o.conteudoMl ?? 0) > 0 ? (o.unidadeMedida === "g" ? ` · saco ${o.conteudoMl}g` : ` · garrafa ${o.conteudoMl}ml`) : ""})
                                </option>
                              )
                            )}
                        </select>
                        <input
                          type="number"
                          min="1"
                          inputMode="numeric"
                          aria-label={`Quantidade do produto ${idx + 1}`}
                          value={item.quantidade}
                          onChange={(e) =>
                            setCombo((c) => ({ ...c, itens: c.itens.map((it, j) => (j === idx ? { ...it, quantidade: Math.trunc(Number(e.target.value)) || 0 } : it)) }))
                          }
                          className={`${inputStyle} w-20`}
                        />
                        <input
                          type="number"
                          min="0"
                          inputMode="numeric"
                          aria-label={`Dose em ml ou g do produto ${idx + 1}`}
                          title="Dose em ml ou g (copão). Deixe vazio para unidade."
                          placeholder={produtos.find((o) => o.id === item.produtoId)?.unidadeMedida === "g" ? "g" : "ml"}
                          value={item.ml || ""}
                          onChange={(e) =>
                            setCombo((c) => ({ ...c, itens: c.itens.map((it, j) => (j === idx ? { ...it, ml: Math.trunc(Number(e.target.value)) || 0 } : it)) }))
                          }
                          className={`${inputStyle} w-20`}
                        />
                        <button
                          type="button"
                          aria-label="Tirar este produto do combo"
                          onClick={() => setCombo((c) => ({ ...c, itens: c.itens.filter((_, j) => j !== idx) }))}
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 font-bold dark:bg-slate-700"
                        >
                          ×
                        </button>
                      </div>
                      </div>
                    ))}
                    {produtos.some((o) => o.ehCombo && o.id !== produtoEditando?.id) && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Copão não entra dentro de outro copão.
                      </p>
                    )}
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={combo.mostrarItens !== false}
                        onChange={(e) => setCombo((c) => ({ ...c, mostrarItens: e.target.checked }))}
                        className="h-5 w-5"
                      />
                      {temInteresses ? "Mostrar o que vem dentro (na venda e no Story)" : "Mostrar o que vem dentro (na venda)"}
                    </label>
                    <button
                      type="button"
                      onClick={() => setCombo((c) => ({ ...c, itens: [...c.itens, { produtoId: 0, quantidade: 1 }] }))}
                      className={`${botaoTexto} self-start`}
                    >
                      + Adicionar item (ex.: canudo, limão)
                    </button>
                    {combo.itens.some((i) => i.produtoId > 0) && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {(() => {
                          const escolhidos = combo.itens.filter((i) => i.produtoId > 0);
                          const porId = new Map(produtos.map((o) => [o.id, o]));
                          const separado = precoSeparado(escolhidos, new Map(produtos.map((o) => [o.id, o.preco])));
                          const montar = combosDisponiveis(escolhidos.map((i) => ({ quantidade: i.quantidade, estoque: porId.get(i.produtoId)?.estoque ?? 0 })));
                          return `${resumoDoCombo(escolhidos, new Map(produtos.map((o) => [o.id, o.nome])))} · separados dariam R$ ${separado.toFixed(2).replace(".", ",")} · dá pra montar ${montar} agora`;
                        })()}
                      </p>
                    )}
                  </>
              </div>
            )}
            {(
            <details className="rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
              <summary className="cursor-pointer text-sm font-semibold">{ehDeposito ? "Nota fiscal (NCM)" : "Mais opções (frase, nota fiscal)"}</summary>
              <div className="mt-3 flex flex-col gap-3">
              {!ehDeposito && (
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor="produto-frase">Frase embaixo do nome (opcional)</label>
                <input
                  id="produto-frase"
                  value={form.frase ?? ""}
                  onChange={(e) => setForm({ ...form, frase: e.target.value })}
                  maxLength={100}
                  placeholder={exemploFraseDoProduto(ramo)}
                  className={inputStyle}
                />
                <span className="text-xs text-black/60 dark:text-white/55">{temInteresses ? "Aparece no Story e na página do link, embaixo do nome." : "Aparece embaixo do nome do produto."}</span>
              </div>
              )}
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor="produto-ncm">NCM para nota fiscal (opcional)</label>
                <input
                  id="produto-ncm"
                  value={form.ncm ?? ""}
                  onChange={(e) => setForm({ ...form, ncm: e.target.value.replace(/\D/g, "").slice(0, 8) })}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="8 números, ex.: 22030000"
                  className={`${inputStyle} font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal`}
                />
                <span className="text-xs text-slate-600 dark:text-slate-300">Só precisa se a loja emitir cupom/nota. Quem sabe o código é o contador ou a nota de compra.</span>
                <AjudaDoNcm ncm={form.ncm ?? ""} nomeDoProduto={form.nome} aoEscolher={(codigo) => setForm({ ...form, ncm: codigo })} />
              </div>
              <div className="flex flex-col gap-1">
                <label className={labelStyle} htmlFor="produto-cest">CEST (opcional)</label>
                <input
                  id="produto-cest"
                  value={form.cest ?? ""}
                  onChange={(e) => setForm({ ...form, cest: e.target.value.replace(/\D/g, "").slice(0, 7) })}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="7 números, quando tem substituição tributária"
                  className={`${inputStyle} font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal`}
                />
                <span className="text-xs text-slate-600 dark:text-slate-300">Bebida, cigarro e outros produtos com substituição tributária pedem o CEST na nota. O contador confirma.</span>
              </div>
              {comPrecificacao && (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex min-w-0 flex-col justify-end gap-1">
                      <label className={labelStyle} htmlFor="produto-cst-ibs-cbs">CST-IBS/CBS (opcional)</label>
                      <input
                        id="produto-cst-ibs-cbs"
                        value={form.cstIbsCbs ?? ""}
                        onChange={(e) => setForm({ ...form, cstIbsCbs: e.target.value.replace(/\D/g, "").slice(0, 3) })}
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="3 números"
                        className={`${inputStyle} font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal`}
                      />
                    </div>
                    <div className="flex min-w-0 flex-col justify-end gap-1">
                      <label className={labelStyle} htmlFor="produto-cclasstrib">cClassTrib (opcional)</label>
                      <input
                        id="produto-cclasstrib"
                        value={form.cClassTrib ?? ""}
                        onChange={(e) => setForm({ ...form, cClassTrib: e.target.value.replace(/\D/g, "").slice(0, 6) })}
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="6 números"
                        className={`${inputStyle} font-mono tracking-wide placeholder:font-sans placeholder:tracking-normal`}
                      />
                    </div>
                  </div>
                  <EscolherClassTrib
                    valor={form.cClassTrib ?? ""}
                    aoEscolher={(c) => setForm({ ...form, cClassTrib: c?.codigo ?? "", cstIbsCbs: c?.cst ?? form.cstIbsCbs })}
                  />
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Códigos novos do IBS e da CBS da reforma. Vazio usa o padrão da loja. Quem indica é o contador da loja.{" "}
                    <Link href="/configuracoes#reforma" className="font-semibold text-violet-800 underline dark:text-violet-200">Conferir todos os produtos</Link>
                  </span>
                </div>
              )}
              </div>
            </details>
            )}
            {erro && <p className="text-sm text-red-600">{erro}</p>}
            {modalAberto === "editar" && produtoEditando && (
              confirmarExcluir ? (
                <div className="flex flex-col gap-2 rounded-xl border border-rose-200 p-3 text-sm dark:border-rose-400/30">
                  <p className="font-semibold">Excluir {produtoEditando.nome}?</p>
                  <p>Ele some da lista, da venda e do link. As vendas antigas continuam no histórico.</p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setConfirmarExcluir(false)} disabled={salvando} className={botaoSecundario}>
                      Voltar
                    </button>
                    <button type="button" onClick={excluirProduto} disabled={salvando} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
                      {salvando ? "Excluindo..." : "Sim, excluir"}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => { setErro(null); setConfirmarExcluir(true); }} className={`${botaoTexto} self-start text-rose-700 dark:text-rose-300`}>
                  Excluir produto
                </button>
              )
            )}
            <div className="flex justify-end gap-2 mt-1">
              <button type="button" onClick={fecharModal} className="h-10 px-3 text-sm rounded-lg hover:bg-black/5 dark:hover:bg-white/10">
                Cancelar
              </button>
              <button type="submit" disabled={salvando || !!donoDoCodigo} className={botaoPrimario}>
                {salvando ? "Salvando..." : "Salvar produto"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {storyProduto && (
        <Modal titulo="Criar Story" onFechar={fecharStory}>
          <StoryDoProduto
            nome={storyProduto.nome}
            preco={storyProduto.preco}
            faixas={storyProduto.faixasPreco ?? []}
            detalhe={storyProduto.frase?.trim() || (storyProduto.ehCombo && storyProduto.mostrarItensCombo !== false ? resumoDoCombo(storyProduto.itensCombo) : undefined)}
            foto={storyFoto}
            link={storyToken && typeof window !== "undefined" ? linkDoProduto(window.location.origin, storyToken, storyProduto.nome) : null}
            preparandoLink={storyPreparandoLink}
            linkAtivo={storyProduto.linkStoryAtivo}
            aoAlternarLink={() => alternarLinkStory(storyProduto, !storyProduto.linkStoryAtivo)}
            escolherFoto={
              <div className="w-full">
                <p className={`${labelStyle} mb-1`}>{storySalvandoFoto ? "Salvando foto..." : "Foto do Story — toque em uma recente ou envie outra"}</p>
                <BibliotecaRapida
                  aoEscolher={async (m, d) => {
                    const url = await fotoDaMidia(m, d);
                    if (url) await salvarStoryFoto(url);
                  }}
                />
              </div>
            }
          />
        </Modal>
      )}
      {camera && (
        <LeitorDeCodigo
          titulo={camera === "campo" ? "Leia o código deste produto" : "Leia o código do produto"}
          aoLer={(codigo) => {
            if (camera === "campo") {
              setForm((f) => ({ ...f, codigoBarras: codigo }));
              setCamera(null);
            } else lerParaCadastro(codigo);
          }}
          onFechar={() => setCamera(null)}
        />
      )}

      {codigoNovo && empresaId && (
        <CadastroRapidoPorCodigo
          empresaId={empresaId}
          codigo={codigoNovo}
          onFechar={() => setCodigoNovo(null)}
          onCriado={async () => {
            setCodigoNovo(null);
            await carregarEmpresaEProdutos();
          }}
        />
      )}
    </>
  );
}

// Entrada (chegou mercadoria) ou saída (perdeu, quebrou, deu de presente): soma ou tira do número do estoque.
// Só muda o campo; grava quando tocar em "Salvar produto".
function AjusteDeEstoque({ atual, original, aoMudar }: { atual: number; original: number; aoMudar: (novo: number) => void }) {
  const [tipo, setTipo] = useState<"entrada" | "saida" | null>(null);
  const [qtd, setQtd] = useState("");
  const n = Math.floor(Number(qtd));
  const valido = n > 0 && (tipo === "entrada" || n <= atual);

  function aplicar() {
    if (!valido || !tipo) return;
    aoMudar(tipo === "entrada" ? atual + n : atual - n);
    setTipo(null);
    setQtd("");
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTipo(tipo === "entrada" ? null : "entrada")} className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${tipo === "entrada" ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200"}`}>
          + Entrada
        </button>
        <button type="button" onClick={() => setTipo(tipo === "saida" ? null : "saida")} className={`min-h-11 rounded-xl px-3 text-sm font-semibold ${tipo === "saida" ? "bg-rose-600 text-white" : "bg-rose-50 text-rose-800 dark:bg-rose-400/10 dark:text-rose-200"}`}>
          − Saída
        </button>
        {atual !== original && (
          <span className="self-center text-xs text-slate-600 dark:text-slate-300">
            Era {original}, vai ficar {atual} ao salvar.
          </span>
        )}
      </div>
      {tipo && (
        <div className="flex gap-2">
          <input
            type="number" min={1} inputMode="numeric" autoFocus
            value={qtd}
            onChange={(e) => setQtd(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aplicar(); } }}
            placeholder={tipo === "entrada" ? "Quantos chegaram?" : "Quantos saíram?"}
            aria-label={tipo === "entrada" ? "Quantos chegaram" : "Quantos saíram"}
            className={`${inputStyle} min-w-0 flex-1`}
          />
          <button type="button" onClick={aplicar} disabled={!valido} className={botaoSecundario}>
            {tipo === "entrada" ? "Somar" : "Tirar"}
          </button>
        </div>
      )}
      {tipo === "saida" && n > atual && <p className="text-xs text-red-600">Não dá para tirar mais do que tem ({atual}).</p>}
    </div>
  );
}

// Histórico do estoque (kardex) do produto: cada venda, cancelamento e ajuste, com o saldo depois. Só lê.
type LinhaDoHistorico = { id: number; data: string; tipo: string; quantidade: number; unidade: string; saldoDepois: number; produtoVendido?: string | null; usuario?: string | null; motivo?: string | null };
const NOME_DO_TIPO: Record<string, string> = { venda: "Venda", estorno: "Cancelamento", compra: "Compra", conferencia: "Conferência", ajuste: "Ajuste" };

function HistoricoDoEstoque({ empresaId, produtoId, token }: { empresaId: number; produtoId: number; token: string }) {
  const [linhas, setLinhas] = useState<LinhaDoHistorico[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    if (linhas || !token) return;
    try {
      const res = await fetch(`${API_URL}/api/empresas/${empresaId}/produtos/${produtoId}/kardex`, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        setErro("Não foi possível abrir o histórico agora.");
        return;
      }
      const data = await res.json();
      setLinhas([...(data?.linhas ?? [])].reverse());
    } catch {
      setErro("Não foi possível abrir o histórico agora.");
    }
  }

  const numero = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR");
  return (
    <details className="rounded-2xl border border-slate-200 p-3 text-sm dark:border-slate-700" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && carregar()}>
      <summary className="cursor-pointer font-semibold">📋 Histórico do estoque (últimos 30 dias)</summary>
      <div className="mt-2 flex flex-col gap-1">
        {erro && <p className="text-rose-700 dark:text-rose-300">{erro}</p>}
        {!erro && linhas === null && <p className="text-slate-600 dark:text-slate-300">Carregando...</p>}
        {linhas?.length === 0 && <p className="text-slate-600 dark:text-slate-300">Nada entrou nem saiu nesse período.</p>}
        {linhas?.map((l) => (
          <div key={l.id} className="flex flex-wrap items-baseline gap-x-2 border-b border-black/5 py-1 last:border-0 dark:border-white/5">
            <span className="text-xs text-slate-500 dark:text-slate-400">{new Date(l.data).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="font-semibold">{NOME_DO_TIPO[l.tipo] ?? l.tipo}{l.produtoVendido ? ` (${l.produtoVendido})` : ""}</span>
            <span className={l.quantidade < 0 ? "text-rose-700 dark:text-rose-300" : "text-emerald-700 dark:text-emerald-300"}>
              {l.quantidade > 0 ? "+" : ""}{numero(l.quantidade)} {l.unidade}
            </span>
            <span className="text-slate-600 dark:text-slate-300">· fica {numero(l.saldoDepois)} {l.unidade}</span>
            {(l.motivo || l.usuario) && <span className="w-full text-xs text-slate-500 dark:text-slate-400">{[l.motivo, l.usuario].filter(Boolean).join(" · ")}</span>}
          </div>
        ))}
      </div>
    </details>
  );
}
