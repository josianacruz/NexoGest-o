"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { brl } from "../../lib/chic";
import { separarNomeEslogan } from "../../lib/modulos";
import { textoDasFaixas, totalComFaixas } from "../../lib/combos";
import {
  CHAVE_VEIO_DO_CARDAPIO,
  DADOS_VAZIOS,
  chaveDaMensagem,
  faltaParaOMinimo,
  mesmoBairro,
  taxaDaEntrega,
  filtrarItens,
  NOMES_DOS_MODOS,
  chaveDoRascunho,
  corpoDoPedido,
  guardarRascunho,
  lerRascunho,
  modosAceitos,
  mudarQuantidade,
  novaChave,
  opcoesDePagamento,
  pagaNoFimDaMesa,
  oQueFalta,
  porCategoria,
  temAlgoParaGuardar,
  totalDoPedido,
  estaGelada,
  chaveDoUltimoPedido,
  guardarUltimoPedido,
  lerUltimoPedido,
  repetirPedido,
  textoDoTempo,
  type CardapioOnline,
  type DadosDoCliente,
  type Geladas,
  type UltimoPedido,
  type Quantidades,
  type Rascunho,
} from "../../lib/pedidoOnline";
import { avisoDoCepQueFalhou, buscarCep, mascaraCEP, mascaraTelefone, soDigitos } from "../../lib/campos";
import { COR_PADRAO_CARDAPIO, corSugeridaPelasFotos, corValida, textoSobre } from "../../lib/corCardapio";
import { A as E, FONTE_DO_CARDAPIO } from "./_estiloCardapio";
import SetaVoltar from "./_SetaVoltar";
import InstalarApp from "./_InstalarApp";
import { buscarCardapioOnline, enviarPedidoOnline } from "./_pedidoOnline";

const CHAVE_CLIENTE = "nexo_cliente_pedido"; // nome, celular e endereço ficam só neste aparelho
// Marca, nesta aba, que a tela "Quase lá" foi aberta por cima do cardápio: o "← Voltar" volta uma página do navegador.
const CHAVE_EMPILHOU = "nexo_pedir_empilhou";

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function lerDaAba(chave: string): string | null {
  try {
    return sessionStorage.getItem(chave);
  } catch {
    return null;
  }
}

function marcarNaAba(chave: string, valor: string) {
  try {
    sessionStorage.setItem(chave, valor);
  } catch {
    /* aba sem armazenamento */
  }
}

// Endereço desta mesma página com ou sem a etapa "Quase lá" (mantém a mesa do QR Code).
function enderecoComEtapa(dados: boolean): string {
  const busca = new URLSearchParams(window.location.search);
  if (dados) busca.set("etapa", "dados");
  else busca.delete("etapa");
  const q = busca.toString();
  return `${window.location.pathname}${q ? `?${q}` : ""}`;
}

// Usado por /pedir/7 e pelo link com o nome da loja (/deposito-mg): os dois abrem o mesmo cardápio.
export default function CardapioParaPedir({ empresaId }: { empresaId: number }) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-lg px-5 py-12" />}>
      <Pedir empresaId={empresaId} />
    </Suspense>
  );
}

// Cardápio da lanchonete, restaurante ou bar: o cliente escolhe com + e −, diz como quer receber, como vai pagar e manda.
// Depois abre a página do pedido, onde paga o Pix (só se escolheu Pix agora) e acompanha. Tudo o que ele vai
// escolhendo fica guardado neste aparelho: se voltar da tela do pedido ou fechar o site, continua de onde parou.
function Pedir({ empresaId }: { empresaId: number }) {
  const router = useRouter();
  const busca = useSearchParams();
  const naEtapaDados = busca.get("etapa") === "dados";
  // A mesa pode vir no QR Code colado na mesa: /pedir/7?mesa=4
  const [cardapio, setCardapio] = useState<CardapioOnline | null>(null);
  const [fechada, setFechada] = useState<string | null>(null);
  const [qtd, setQtd] = useState<Quantidades>({});
  const [geladas, setGeladas] = useState<Geladas>({}); // depósito: bebida natural (false); sem marca, vai gelada
  const [ultimo, setUltimo] = useState<UltimoPedido | null>(null); // o último pedido deste aparelho, para "Pedir de novo"
  const [dados, setDados] = useState<DadosDoCliente>(DADOS_VAZIOS);
  const [enviado, setEnviado] = useState<Rascunho["enviado"]>(null);
  const [recuperado, setRecuperado] = useState(false);
  const [carregou, setCarregou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [procura, setProcura] = useState("");
  const [troco, setTroco] = useState(""); // depósito: troco para quanto, quando paga em dinheiro na entrega
  const [maiorDeIdade, setMaiorDeIdade] = useState(false); // marcou "tenho 18 anos ou mais" (quando a loja pede)
  const [outroBairro, setOutroBairro] = useState(false); // escolheu "Outro bairro" na lista da loja
  const [categoriaAtiva, setCategoriaAtiva] = useState(0);
  const [naoMuda, setNaoMuda] = useState<{ numero: number; codigo: string } | null>(null);
  // Mesa que veio no QR Code colado na mesa: fica travada e o pedido entra na conta da mesa.
  const [mesaDoQr, setMesaDoQr] = useState("");
  // Chave deste envio: tentar de novo (toque duplo, internet que caiu) manda a mesma e não soma duas vezes na mesa.
  const chaveDoEnvio = useRef<string | null>(null);
  const formRef = useRef<HTMLElement>(null);
  const [avisoCep, setAvisoCep] = useState<string | null>(null);
  const [corDaFoto, setCorDaFoto] = useState<string | null>(null);
  // Cor do cardápio: a que a dona escolheu; se ela não escolheu, a cor predominante da foto do produto.
  const corCardapio = corValida(cardapio?.corCardapio) ?? corDaFoto ?? COR_PADRAO_CARDAPIO;
  const textoNaCor = textoSobre(corCardapio);
  useEffect(() => {
    if (!cardapio || corValida(cardapio.corCardapio)) return;
    let vivo = true;
    corSugeridaPelasFotos(cardapio.itens.map((i) => i.fotoUrl)).then((cor) => vivo && cor && setCorDaFoto(cor));
    return () => { vivo = false; };
  }, [cardapio]);
  const ruaAutomatica = useRef(""); // última rua preenchida pelo CEP (não apaga o que a pessoa escreveu à mão)

  useEffect(() => {
    let vivo = true;
    buscarCardapioOnline(empresaId).then((r) => {
      if (!vivo) return;
      if (!r.ok) return setFechada(r.mensagem);
      setCardapio(r.dados);
      const modos = modosAceitos(r.dados.modos);
      const mesaDoQr = new URLSearchParams(window.location.search).get("mesa")?.trim().slice(0, 10) ?? "";
      setMesaDoQr(modos.includes("NoLocal") ? mesaDoQr : "");
      let salvo: Partial<DadosDoCliente> = {};
      try {
        salvo = JSON.parse(ler(CHAVE_CLIENTE) ?? "{}") ?? {};
      } catch {
        /* nada guardado */
      }
      const rascunho = lerRascunho(ler(chaveDoRascunho(empresaId)), Date.now());
      // Só volta o que ainda está no cardápio (um item que acabou não volta para o carrinho).
      const ids = new Set(r.dados.itens.map((i) => i.id));
      const qtdSalva: Quantidades = {};
      for (const [id, q] of Object.entries(rascunho?.qtd ?? {})) if (ids.has(Number(id))) qtdSalva[Number(id)] = q;
      const d = rascunho?.dados;
      const modo = d?.modo && modos.includes(d.modo) ? d.modo : mesaDoQr && modos.includes("NoLocal") ? "NoLocal" : modos.length === 1 ? modos[0] : null;
      setQtd(qtdSalva);
      setGeladas(rascunho?.geladas ?? {});
      setUltimo(lerUltimoPedido(ler(chaveDoUltimoPedido(empresaId)), Date.now()));
      setEnviado(rascunho?.enviado ?? null);
      setRecuperado(Object.keys(qtdSalva).length > 0);
      setDados({
        nome: d?.nome || String(salvo.nome ?? "").slice(0, 80),
        celular: d?.celular || String(salvo.celular ?? "").slice(0, 20),
        cep: d?.cep || String(salvo.cep ?? "").slice(0, 9),
        endereco: d?.endereco || String(salvo.endereco ?? "").slice(0, 200),
        numero: d?.numero || String(salvo.numero ?? "").slice(0, 20),
        bairro: d?.bairro || String(salvo.bairro ?? "").slice(0, 80),
        cidadeUf: d?.cidadeUf || String(salvo.cidadeUf ?? "").slice(0, 60),
        mesa: mesaDoQr || d?.mesa || "",
        observacao: d?.observacao ?? "",
        modo,
        // Nada vem marcado: a pessoa escolhe. Loja sem Pix: paga direto com a loja.
        pagarPorPix: r.dados.temPix ? (d?.pagarPorPix ?? null) : false,
      });
      setCarregou(true);
    });
    return () => {
      vivo = false;
    };
  }, [empresaId]);

  // Guarda a cada mudança. Sem nada escolhido e sem pedido mandado, apaga.
  useEffect(() => {
    if (!carregou) return;
    try {
      if (temAlgoParaGuardar(qtd, dados) || enviado) localStorage.setItem(chaveDoRascunho(empresaId), guardarRascunho({ qtd, dados, enviado, geladas }, Date.now()));
      else localStorage.removeItem(chaveDoRascunho(empresaId));
    } catch {
      /* aparelho sem espaço: segue sem guardar */
    }
  }, [carregou, qtd, dados, enviado, geladas, empresaId]);

  // Mudou o carrinho: é outro envio, com outra chave.
  useEffect(() => {
    chaveDoEnvio.current = null;
  }, [qtd, geladas]);

  const total = cardapio ? totalDoPedido(qtd, cardapio.itens, (i, q) => totalComFaixas(i.preco, i.faixasPreco, q)) : { unidades: 0, valor: 0 };
  const abrirForm = naEtapaDados && total.unidades > 0;

  // Endereço com "Quase lá" mas carrinho vazio (pedido já trocado, rascunho vencido): volta ao cardápio limpo.
  useEffect(() => {
    if (carregou && naEtapaDados && total.unidades === 0) window.history.replaceState(null, "", enderecoComEtapa(false));
  }, [carregou, naEtapaDados, total.unidades]);

  // Ao abrir (ou voltar para) o "Quase lá", leva a pessoa até ele.
  useEffect(() => {
    if (abrirForm) requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [abrirForm]);

  if (fechada)
    return (
      <main className="mx-auto min-h-dvh max-w-lg bg-white px-5 py-12" style={{ fontFamily: FONTE_DO_CARDAPIO }}>
        <div className={`${E.cartao} p-6 text-center`}>
          <p className={`${E.titulo} text-2xl ${E.texto}`}>Pedidos fechados</p>
          <p className={`mt-2 ${E.suave}`}>{fechada}</p>
        </div>
      </main>
    );

  if (!cardapio)
    return (
      <main className="mx-auto min-h-dvh max-w-lg bg-white px-5 py-12" style={{ fontFamily: FONTE_DO_CARDAPIO }}>
        <p className={`text-center ${E.suave}`}>Abrindo o cardápio…</p>
      </main>
    );

  const { nome: nomeLoja, slogan } = separarNomeEslogan(cardapio.loja.nome);
  const grupos = porCategoria(cardapio.itens);
  const deposito = !!cardapio.deposito;
  const filtrados = filtrarItens(cardapio.itens, procura);
  const modos = modosAceitos(cardapio.modos);
  const repetirTudo = ultimo ? repetirPedido(ultimo, cardapio.itens) : null;
  const repetir = repetirTudo && repetirTudo.resumo.length > 0 ? repetirTudo : null;
  const pagamento = opcoesDePagamento(dados.modo);
  const daMesa = pagaNoFimDaMesa(dados, mesaDoQr);
  const mudar = (campo: keyof DadosDoCliente, valor: string | boolean) => setDados((d) => ({ ...d, [campo]: valor }));
  // Entrega: taxa do bairro, pedido mínimo e horário da loja (o servidor confere de novo ao receber).
  const regras = cardapio.entrega ?? null;
  const naEntrega = dados.modo === "Entrega";
  const listaDeBairros = regras?.bairros ?? [];
  const taxa = naEntrega ? taxaDaEntrega(regras, dados.bairro) : 0;
  const faltaMinimo = naEntrega ? faltaParaOMinimo(regras, total.valor) : 0;
  const aberta = cardapio.aberta !== false;
  const taxaConhecida = naEntrega && typeof taxa === "number" && taxa > 0 ? taxa : 0;
  const bairroDaLista = listaDeBairros.find((b) => mesmoBairro(b.bairro, dados.bairro));

  // Digitou o CEP completo: preenche rua e bairro separados (a pessoa só põe o número).
  async function mudarCep(valor: string) {
    const formatado = mascaraCEP(valor);
    mudar("cep", formatado);
    if (soDigitos(formatado).length !== 8) return setAvisoCep(null);
    setAvisoCep("Buscando o endereço…");
    const partes = await buscarCep(formatado);
    if (typeof partes === "string") return setAvisoCep(avisoDoCepQueFalhou(formatado, partes, listaDeBairros.length > 0));
    setDados((d) => {
      const rua = partes.rua && (!d.endereco.trim() || d.endereco === ruaAutomatica.current) ? partes.rua : d.endereco;
      ruaAutomatica.current = partes.rua;
      // Bairro do CEP com o nome igual ao da lista da loja (a taxa vem dele).
      const doCep = partes.bairro ? (listaDeBairros.find((b) => mesmoBairro(b.bairro, partes.bairro!))?.bairro ?? partes.bairro) : "";
      return { ...d, endereco: rua, bairro: doCep || d.bairro, cidadeUf: partes.cidadeUf };
    });
    setAvisoCep("Endereço preenchido. Confira e ponha o número da casa.");
  }

  // "Continuar": abre o "Quase lá" como uma tela nova do navegador, então o voltar do celular volta ao cardápio.
  function irParaDados() {
    setErro(null);
    marcarNaAba(CHAVE_EMPILHOU, "1");
    window.history.pushState(null, "", enderecoComEtapa(true));
  }

  function voltarAoCardapio() {
    setErro(null);
    if (lerDaAba(CHAVE_EMPILHOU)) window.history.back();
    else window.history.replaceState(null, "", enderecoComEtapa(false));
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  // Começa do zero: tira os itens e as escolhas deste pedido (nome e celular continuam).
  function comecarDeNovo() {
    setQtd({});
    setGeladas({});
    setEnviado(null);
    setNaoMuda(null);
    setRecuperado(false);
    setErro(null);
    setDados((d) => ({ ...d, observacao: "", pagarPorPix: cardapio?.temPix ? null : false }));
    if (naEtapaDados) window.history.replaceState(null, "", enderecoComEtapa(false));
  }

  // O pedido mandado antes já não muda (a loja começou): o que está no carrinho vira um pedido novo.
  function fazerPedidoNovo() {
    setEnviado(null);
    setNaoMuda(null);
    setErro(null);
  }

  async function enviar() {
    if (!cardapio) return;
    if (!aberta && !enviado) return setErro(`A loja está fechada agora.${cardapio.quandoAbre ? ` ${cardapio.quandoAbre}` : ""}`);
    const falta = oQueFalta(dados, total.unidades, cardapio.temPix, mesaDoQr);
    if (falta) return setErro(falta);
    if (naEntrega && taxa === null) return setErro("A loja não entrega nesse bairro. Escolha retirar ou fale com a loja.");
    if (faltaMinimo > 0) return setErro(`O pedido mínimo para entrega é ${brl(regras?.pedidoMinimo ?? 0)}. Falta ${brl(faltaMinimo)}.`);
    if (cardapio.confirmarIdade && !maiorDeIdade) return setErro("Confirme que você tem 18 anos ou mais para pedir.");
    // Depósito: o troco vai junto da observação, para a loja e o motoboy verem.
    const trocoLimpo = troco.replace(/[^\d,.]/g, "").slice(0, 10);
    const dadosParaMandar =
      deposito && trocoLimpo && dados.pagarPorPix === false
        ? { ...dados, observacao: [dados.observacao.trim(), `Troco para R$ ${trocoLimpo}`].filter(Boolean).join(" · ").slice(0, 200) }
        : dados;
    setEnviando(true);
    setErro(null);
    setNaoMuda(null);
    if (!chaveDoEnvio.current) chaveDoEnvio.current = novaChave();
    const r = await enviarPedidoOnline(empresaId, corpoDoPedido(qtd, cardapio.itens, dadosParaMandar, enviado?.codigo, { mesaDoQr, chave: chaveDoEnvio.current, confirmouIdade: maiorDeIdade, geladas }));
    if (!r.ok) {
      setEnviando(false);
      if (r.pedidoQueNaoMuda) setNaoMuda(r.pedidoQueNaoMuda);
      return setErro(r.mensagem);
    }
    const ligado = { codigo: r.dados.codigo, numero: r.dados.numero, em: enviado?.codigo === r.dados.codigo ? enviado.em : Date.now() };
    try {
      localStorage.setItem(CHAVE_CLIENTE, JSON.stringify({ nome: dados.nome.trim(), celular: dados.celular.trim(), cep: dados.cep.trim(), endereco: dados.endereco.trim(), numero: dados.numero.trim(), bairro: dados.bairro.trim(), cidadeUf: dados.cidadeUf.trim() }));
      // Fica guardado e ligado ao pedido: se a pessoa voltar, volta tudo como estava e o pedido muda, sem virar outro.
      // Na mesa pelo QR Code, cada envio soma na conta da mesa: o carrinho esvazia para o próximo "Pedir mais".
      if (daMesa) localStorage.setItem(chaveDoRascunho(empresaId), guardarRascunho({ qtd: {}, dados, enviado: null }, Date.now()));
      else localStorage.setItem(chaveDoRascunho(empresaId), guardarRascunho({ qtd, dados, enviado: ligado, geladas }, Date.now()));
      // "Pedir de novo": o que ela pediu agora fica guardado neste aparelho para repetir com um toque.
      localStorage.setItem(chaveDoUltimoPedido(empresaId), guardarUltimoPedido({ qtd, geladas, modo: dados.modo }, Date.now()));
    } catch {
      /* aparelho sem espaço */
    }
    try {
      // Endereço e observação ficam só nesta aba, para a mensagem do WhatsApp da loja na página do pedido.
      const enviadoCorpo = corpoDoPedido(qtd, cardapio.itens, dadosParaMandar, null, { mesaDoQr, geladas });
      sessionStorage.setItem(chaveDaMensagem(r.dados.codigo), JSON.stringify({ endereco: enviadoCorpo.endereco, observacao: enviadoCorpo.observacao }));
    } catch {
      /* aba sem armazenamento: a mensagem sai sem o endereço */
    }
    chaveDoEnvio.current = null;
    if (daMesa) {
      setQtd({});
      setEnviado(null);
    }
    marcarNaAba(CHAVE_VEIO_DO_CARDAPIO, r.dados.codigo);
    router.push(`/pedido/${r.dados.codigo}`);
  }

  return (
    <div className="min-h-dvh bg-white" style={{ fontFamily: FONTE_DO_CARDAPIO }}>
    <main className="mx-auto max-w-lg px-5 pb-40">
      <header className="-mx-5 mb-5">
        {/* Faixa com a cor da loja e o "logo" com a inicial, como a capa da loja nos apps de delivery. */}
        <div className="h-24 w-full" style={{ background: `linear-gradient(135deg, ${corCardapio}, ${corCardapio}cc)` }} aria-hidden />
        <div className="-mt-10 px-5">
          <div
            className="flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white text-3xl font-extrabold shadow-md"
            style={{ backgroundColor: corCardapio, color: textoNaCor }}
            aria-hidden
          >
            {nomeLoja.trim().charAt(0).toUpperCase() || "🛍️"}
          </div>
          <h1 className={`${E.titulo} mt-3 text-[1.7rem] leading-tight ${E.texto}`}>{nomeLoja}</h1>
          {slogan && <p className={`mt-0.5 ${E.suave}`}>{slogan}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold ${aberta ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              <span className={`h-2 w-2 rounded-full ${aberta ? "bg-emerald-500" : "bg-red-500"}`} aria-hidden />
              {aberta ? "Aberto agora" : "Fechado"}
            </span>
            {cardapio.modos.entrega && <span className={E.selo}>🛵 Entrega{cardapio.tempoEntrega ? ` em ${textoDoTempo(cardapio.tempoEntrega)}` : ""}</span>}
            {cardapio.modos.retirar && <span className={E.selo}>🏪 Retirada</span>}
            {regras?.pedidoMinimo ? <span className={E.selo}>Pedido mín. {brl(regras.pedidoMinimo)}</span> : null}
            {cardapio.fidelidade ? <span className={E.selo}>🎁 A cada {cardapio.fidelidade.pedidos} pedidos, ganhe {brl(cardapio.fidelidade.desconto)}</span> : null}
          </div>
          {cardapio.aviso && <p className={`mt-3 ${E.ok}`}>{cardapio.aviso}</p>}
          {mesaDoQr && <p className={`mt-3 ${E.ok}`}>Mesa {mesaDoQr}: o que você pedir entra na conta desta mesa.</p>}
          {/* Só no link com o nome da loja (ele tem o manifesto do app); na mesa do QR Code, não atrapalha. */}
          {!mesaDoQr && cardapio.linkDaLoja && typeof window !== "undefined" && window.location.pathname.toLowerCase() === `/${cardapio.linkDaLoja}` && (
            <InstalarApp nomeLoja={nomeLoja} cor={corCardapio} textoNaCor={textoNaCor} />
          )}
          {!aberta && (
            <p className={`mt-3 ${E.erro}`} role="status">
              Fechado agora.{cardapio.quandoAbre ? ` ${cardapio.quandoAbre}` : ""} Dá para olhar o cardápio.
            </p>
          )}
        </div>
      </header>

      {enviado ? (
        <div className={`${E.cartao} mb-6 space-y-3 p-4`} role="status">
          <p className={E.texto}>
            Você está mudando o <strong>pedido nº {enviado.numero}</strong>. Quando mandar de novo, ele é trocado e não vira outro pedido.
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/pedido/${enviado.codigo}`} className={`${E.chip} !flex-row text-sm font-semibold`}>
              Ver o pedido nº {enviado.numero}
            </Link>
            <button type="button" className={`${E.chip} text-sm font-semibold`} onClick={comecarDeNovo}>
              Fazer outro pedido
            </button>
          </div>
        </div>
      ) : (
        recuperado &&
        total.unidades > 0 && (
          <div className={`${E.ok} mb-6 flex flex-wrap items-center justify-between gap-2`} role="status">
            <span>Guardamos o que você tinha escolhido.</span>
            <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={comecarDeNovo}>
              Começar de novo
            </button>
          </div>
        )
      )}

      {/* Pedir de novo: o último pedido deste aparelho volta para o carrinho com um toque (só o que ainda tem). */}
      {repetir && !enviado && !mesaDoQr && total.unidades === 0 && !abrirForm && (
        <div className={`${E.cartao} mb-6 space-y-3 p-4`}>
          <div>
            <p className={`font-semibold ${E.texto}`}>Pedir de novo</p>
            <p className={`mt-1 text-sm ${E.suave}`}>
              {repetir.resumo.join(", ")}
              {repetir.faltaram > 0 ? ` · ${repetir.faltaram === 1 ? "1 item acabou" : `${repetir.faltaram} itens acabaram`} e ficou de fora` : ""}
            </p>
          </div>
          <button
            type="button"
            className="min-h-11 w-full rounded-full px-5 font-semibold"
            style={{ backgroundColor: corCardapio, color: textoNaCor }}
            onClick={() => {
              setQtd(repetir.qtd);
              setGeladas(ultimo?.geladas ?? {});
              if (ultimo?.modo && modos.includes(ultimo.modo) && !dados.modo) mudar("modo", ultimo.modo);
              irParaDados();
            }}
          >
            🔁 Pedir de novo
          </button>
        </div>
      )}

      {cardapio.itens.length === 0 && <p className={`text-center ${E.suave}`}>O cardápio está vazio agora.</p>}

      {cardapio.itens.length > 0 && !abrirForm && (
        <div className="sticky top-0 z-10 -mx-5 mb-2 space-y-3 border-b border-neutral-100 bg-white/95 px-5 pb-3 pt-3 backdrop-blur">
          <input
            type="search"
            // Deixa o canto direito livre para o botão × de fechar, que fica por cima da página.
            className="h-11 w-[calc(100%-3.25rem)] rounded-full border-0 bg-neutral-100 px-5 text-base text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-neutral-900/15"
            value={procura}
            maxLength={60}
            placeholder="🔎 Quer pedir o quê?"
            aria-label="Procurar no cardápio"
            onChange={(e) => setProcura(e.target.value)}
          />
          {!procura.trim() && grupos.length > 1 && (
            <nav aria-label="Categorias" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
              {grupos.map(([grupo], n) => (
                <button
                  key={grupo}
                  type="button"
                  aria-pressed={categoriaAtiva === n}
                  className={`${categoriaAtiva === n ? E.chipAtivo : E.chip} min-h-10 shrink-0 whitespace-nowrap text-sm`}
                  onClick={() => {
                    setCategoriaAtiva(n);
                    document.getElementById(`categoria-${n}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  {grupo}
                </button>
              ))}
            </nav>
          )}
        </div>
      )}

      {procura.trim() && filtrados.length === 0 && <p className={`mb-6 text-center ${E.suave}`}>Não achamos “{procura.trim()}” no cardápio.</p>}

      {(procura.trim() ? porCategoria(filtrados) : grupos).map(([grupo, itens], n) => (
        <section key={grupo} id={procura.trim() ? undefined : `categoria-${n}`} className="mb-4 scroll-mt-32">
          <h2 className={`${E.titulo} pt-4 text-xl ${E.texto}`}>{grupo}</h2>
          <ul className="divide-y divide-neutral-100">
            {itens.map((i) => {
              const q = qtd[i.id] ?? 0;
              const por = () => setQtd((a) => mudarQuantidade(a, i.id, 1));
              const tirar = () => setQtd((a) => mudarQuantidade(a, i.id, -1));
              // Igual aos apps de delivery: texto à esquerda, foto à direita com o "+" em cima da foto.
              const botoes =
                q > 0 ? (
                  <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-[0_2px_10px_rgba(0,0,0,0.18)]">
                    <button type="button" aria-label={`Tirar um ${i.nome}`} className="flex h-9 w-9 items-center justify-center rounded-full text-xl font-bold text-neutral-900 hover:bg-neutral-100" onClick={tirar}>
                      −
                    </button>
                    <span className="w-5 text-center text-sm font-bold text-neutral-900">{q}</span>
                    <button type="button" aria-label={`Pôr um ${i.nome}`} className="flex h-9 w-9 items-center justify-center rounded-full text-xl font-bold" style={{ backgroundColor: corCardapio, color: textoNaCor }} onClick={por}>
                      +
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    aria-label={`Pôr um ${i.nome}`}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-2xl font-bold text-neutral-900 shadow-[0_2px_10px_rgba(0,0,0,0.18)] transition active:scale-95"
                    onClick={por}
                  >
                    +
                  </button>
                );
              return (
                <li key={i.id} className="flex gap-4 py-4">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className={`font-semibold leading-snug ${E.texto}`}>
                      {i.kit && <span className="mr-1.5 inline-block rounded-full bg-amber-100 px-2 py-0.5 align-middle text-xs font-bold text-amber-900">🎁 Kit</span>}
                      {i.nome}
                    </p>
                    {i.descricao && <p className={`mt-1 line-clamp-2 text-sm leading-snug ${E.suave}`}>{i.descricao}</p>}
                    <p className={`mt-2 text-[0.95rem] font-semibold ${E.texto}`}>{i.faixasPreco?.length ? textoDasFaixas(i.preco, i.faixasPreco) : brl(i.preco)}</p>
                    {/* Depósito: com a bebida no carrinho, o cliente escolhe gelada ou natural (começa gelada). */}
                    {i.escolheGelada && q > 0 && (
                      <div className="mt-2 flex gap-2" role="group" aria-label={`${i.nome}: gelada ou natural`}>
                        {[true, false].map((g) => (
                          <button
                            key={String(g)}
                            type="button"
                            aria-pressed={estaGelada(geladas, i.id) === g}
                            className={`${estaGelada(geladas, i.id) === g ? E.chipAtivo : E.chip} min-h-9 text-sm`}
                            onClick={() => setGeladas((a) => ({ ...a, [i.id]: g }))}
                          >
                            {g ? "❄️ Gelada" : "Natural"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {i.fotoUrl ? (
                    <div className="relative h-28 w-28 shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={i.fotoUrl} alt="" className="h-28 w-28 rounded-xl bg-neutral-100 object-cover" loading="lazy" />
                      <div className="absolute -bottom-2 -right-2">{botoes}</div>
                    </div>
                  ) : (
                    <div className="flex shrink-0 items-end">{botoes}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {abrirForm && (
        <section ref={formRef} className={`${E.cartao} scroll-mt-4 space-y-4 p-5`}>
          <SetaVoltar texto="Voltar ao cardápio" aoVoltar={voltarAoCardapio} />
          <h2 className={`${E.titulo} text-2xl ${E.texto}`}>Quase lá</h2>
          <div>
            <span className={E.rotulo}>Seu pedido</span>
            <ul className="space-y-2">
              {cardapio.itens.filter((i) => (qtd[i.id] ?? 0) > 0).map((i) => (
                <li key={i.id} className="flex items-center gap-2">
                  <span className={`min-w-0 flex-1 ${E.texto}`}>
                    {qtd[i.id]}x {i.nome}
                    {i.escolheGelada && <span className={`text-sm ${E.suave}`}> ({estaGelada(geladas, i.id) ? "gelada" : "natural"})</span>}
                  </span>
                  <span className={`text-sm font-semibold ${E.texto}`}>{brl(totalComFaixas(i.preco, i.faixasPreco, qtd[i.id]))}</span>
                  <button type="button" aria-label={`Tirar um ${i.nome} do pedido`} className={`${E.chip} w-11`} onClick={() => setQtd((a) => mudarQuantidade(a, i.id, -1))}>
                    −
                  </button>
                  <button type="button" aria-label={`Pôr mais um ${i.nome} no pedido`} className={`${E.chip} w-11`} onClick={() => setQtd((a) => mudarQuantidade(a, i.id, 1))}>
                    +
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <label className={E.rotulo} htmlFor="nome">Seu nome</label>
            <input id="nome" className={E.campo} value={dados.nome} maxLength={80} autoComplete="name" onChange={(e) => mudar("nome", e.target.value)} />
          </div>
          <div>
            <span className={E.rotulo}>Como quer receber?</span>
            <div className="flex flex-wrap gap-2">
              {modos.map((m) => (
                <button key={m} type="button" aria-pressed={dados.modo === m} className={dados.modo === m ? E.chipAtivo : E.chip} onClick={() => mudar("modo", m)}>
                  {NOMES_DOS_MODOS[m]}
                </button>
              ))}
            </div>
          </div>
          {dados.modo === "NoLocal" && daMesa && (
            <p className={E.texto}>
              <strong>Mesa {mesaDoQr}</strong> · o pedido entra na conta da mesa.
            </p>
          )}
          {dados.modo === "NoLocal" && !daMesa && (
            <div>
              <label className={E.rotulo} htmlFor="mesa">Número da mesa (se tiver)</label>
              <input id="mesa" className={E.campo} value={dados.mesa} maxLength={10} inputMode="numeric" onChange={(e) => mudar("mesa", e.target.value)} />
            </div>
          )}
          {dados.modo === "Entrega" && (
            <>
              <div>
                <label className={E.rotulo} htmlFor="cep">CEP</label>
                <input id="cep" className={E.campo} value={dados.cep} maxLength={9} inputMode="numeric" autoComplete="postal-code" placeholder="14010-000" onChange={(e) => mudarCep(e.target.value)} />
                <p className={`mt-1 text-sm ${E.suave}`} aria-live="polite">{avisoCep ?? "Digite o CEP que a gente preenche a rua e o bairro."}</p>
              </div>
              <div>
                <label className={E.rotulo} htmlFor="endereco">Endereço (rua)</label>
                <input id="endereco" className={E.campo} value={dados.endereco} maxLength={200} autoComplete="street-address" placeholder="Nome da rua" onChange={(e) => mudar("endereco", e.target.value)} />
              </div>
              <div className="flex gap-3">
                <div className="w-32">
                  <label className={E.rotulo} htmlFor="numero">Número</label>
                  <input id="numero" className={E.campo} value={dados.numero} maxLength={20} placeholder="123" onChange={(e) => mudar("numero", e.target.value)} />
                </div>
                <div className="flex-1">
                  <label className={E.rotulo} htmlFor="bairro">Bairro</label>
                  {listaDeBairros.length > 0 ? (
                    <select
                      id="bairro"
                      className={E.campo}
                      value={bairroDaLista ? bairroDaLista.bairro : outroBairro || dados.bairro.trim() ? "__outro" : ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        setOutroBairro(v === "__outro");
                        mudar("bairro", v === "__outro" || v === "" ? "" : v);
                      }}
                    >
                      <option value="">Escolha o bairro</option>
                      {listaDeBairros.map((b) => (
                        <option key={b.bairro} value={b.bairro}>
                          {b.bairro} · {b.taxa > 0 ? brl(b.taxa) : "grátis"}
                        </option>
                      ))}
                      {regras?.taxaOutrosBairros != null && <option value="__outro">Outro bairro · {brl(regras.taxaOutrosBairros)}</option>}
                    </select>
                  ) : (
                    <input id="bairro" className={E.campo} value={dados.bairro} maxLength={80} placeholder="Seu bairro" onChange={(e) => mudar("bairro", e.target.value)} />
                  )}
                </div>
              </div>
              {listaDeBairros.length > 0 && !bairroDaLista && (outroBairro || dados.bairro.trim() !== "") && (
                <div>
                  <label className={E.rotulo} htmlFor="outro-bairro">Qual bairro?</label>
                  <input id="outro-bairro" className={E.campo} value={dados.bairro} maxLength={60} placeholder="Nome do bairro" onChange={(e) => mudar("bairro", e.target.value)} />
                </div>
              )}
              <p className={`text-sm ${taxa === null ? E.erro : E.suave}`} aria-live="polite">
                {taxa === null
                  ? "A loja não entrega nesse bairro. Dá para escolher retirar."
                  : taxa === undefined
                    ? "Escolha o bairro para ver a taxa de entrega."
                    : taxa > 0
                      ? `Taxa de entrega: ${brl(taxa)}`
                      : "Entrega sem taxa."}
                {faltaMinimo > 0 && ` Pedido mínimo para entrega: ${brl(regras?.pedidoMinimo ?? 0)} (faltam ${brl(faltaMinimo)}).`}
              </p>
            </>
          )}
          <div>
            <label className={E.rotulo} htmlFor="celular">WhatsApp {dados.modo === "Entrega" ? "" : "(opcional)"}</label>
            <input id="celular" className={E.campo} value={dados.celular} maxLength={20} inputMode="tel" autoComplete="tel" placeholder="(16) 99999-9999" onChange={(e) => mudar("celular", mascaraTelefone(e.target.value))} />
          </div>
          <div>
            <label className={E.rotulo} htmlFor="obs">Observação (opcional)</label>
            <input id="obs" className={E.campo} value={dados.observacao} maxLength={200} placeholder={deposito ? "Ex.: bem gelada, deixar na portaria" : "Ex.: sem cebola"} onChange={(e) => mudar("observacao", e.target.value)} />
          </div>
          {daMesa ? (
            <p className={`text-sm ${E.suave}`}>Você paga no fim. Quando terminar, toque em Pedir a conta na página do pedido.</p>
          ) : cardapio.temPix ? (
            <div>
              <span className={E.rotulo}>Como vai pagar?</span>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={dados.pagarPorPix === true} className={dados.pagarPorPix === true ? E.chipAtivo : E.chip} onClick={() => mudar("pagarPorPix", true)}>
                  {pagamento.pixAgora.rotulo}
                </button>
                <button type="button" aria-pressed={dados.pagarPorPix === false} className={dados.pagarPorPix === false ? E.chipAtivo : E.chip} onClick={() => mudar("pagarPorPix", false)}>
                  {pagamento.naHora.rotulo}
                </button>
              </div>
              {dados.pagarPorPix !== null && <p className={`mt-2 text-sm ${E.suave}`}>{dados.pagarPorPix ? pagamento.pixAgora.explicacao : pagamento.naHora.explicacao}</p>}
              {deposito && dados.pagarPorPix === false && (
                <div className="mt-3">
                  <label className={E.rotulo} htmlFor="troco">Vai pagar em dinheiro? Troco para quanto? (opcional)</label>
                  <input id="troco" className={E.campo} value={troco} maxLength={10} inputMode="decimal" placeholder="Ex.: 100" onChange={(e) => setTroco(e.target.value)} />
                </div>
              )}
            </div>
          ) : (
            <p className={`text-sm ${E.suave}`}>O pagamento é feito direto com a loja ({pagamento.naHora.rotulo.toLowerCase()}).</p>
          )}
          {cardapio.confirmarIdade && (
            <label className={`flex items-start gap-3 ${E.texto}`}>
              <input type="checkbox" className="mt-1 h-5 w-5" checked={maiorDeIdade} onChange={(e) => setMaiorDeIdade(e.target.checked)} />
              <span>Tenho 18 anos ou mais. A venda de bebida alcoólica para menores de 18 anos é proibida.</span>
            </label>
          )}
        </section>
      )}

      {erro && <p className={`mt-4 ${E.erro}`}>{erro}</p>}
      {naoMuda && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/pedido/${naoMuda.codigo}`} className={`${E.chip} !flex-row text-sm font-semibold`}>
            Ver o pedido nº {naoMuda.numero}
          </Link>
          <button type="button" className={`${E.chip} text-sm font-semibold`} onClick={fazerPedidoNovo}>
            Mandar como pedido novo
          </button>
        </div>
      )}

      {total.unidades > 0 && (
        <div className="fixed inset-x-0 bottom-0 border-t border-neutral-200 bg-white/95 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
          <div className="mx-auto max-w-lg">
            <p className={`mb-2 text-center text-sm ${E.suave}`}>
              {total.unidades} {total.unidades === 1 ? "item" : "itens"} · <strong className={E.texto}>{brl(total.valor + taxaConhecida)}</strong>
              {taxaConhecida > 0 && <span> (com {brl(taxaConhecida)} de entrega)</span>}
            </p>
            {abrirForm ? (
              <button type="button" className={E.botaoEscuro} style={{ backgroundColor: corCardapio, color: textoNaCor }} disabled={enviando} onClick={enviar}>
                {enviando ? "Mandando…" : enviado ? "Mandar o pedido mudado" : "Mandar pedido"}
              </button>
            ) : (
              <button type="button" className={E.botaoEscuro} style={{ backgroundColor: corCardapio, color: textoNaCor }} onClick={irParaDados}>
                Ver carrinho e continuar
              </button>
            )}
          </div>
        </div>
      )}
    </main>
    </div>
  );
}
