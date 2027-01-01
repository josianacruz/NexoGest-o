"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { brl } from "../../../../lib/chic";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { CHAVE_VEIO_DO_CARDAPIO, DADOS_VAZIOS, NOMES_DOS_MODOS, chaveDaMensagem, chaveDoRascunho, chaveDoWhatsEnviado, marcaDoPedidoEnviado, fraseDoPagamento, guardarRascunho, lerRascunho, linkDoCardapioDaMesa, linkDoPedido, mensagemDoPedidoParaALoja, previsaoDeChegada, type Quantidades } from "../../../../lib/pedidoOnline";
import { iniciarAtualizacao } from "../../../../lib/atualizarSozinho";
import { etapaJaPassou, etapasDoModo, fraseParaOCliente, nomeDaEtapa } from "../../../../lib/entregas";
import { criarLinkWhatsAppComTexto } from "../../../../lib/whatsapp";
import { A as E, FONTE_DO_CARDAPIO } from "../../_estiloCardapio";
import SetaVoltar from "../../_SetaVoltar";
import { acompanharPedido, avisarQuePagou, chamarNaMesa, type PedidoAcompanhado } from "../../_pedidoOnline";

// Página do cliente depois de mandar o pedido: as etapas (Recebido, Preparando, Saiu para entrega, Entregue), itens,
// total e, se escolheu Pix, o QR Code com o valor certo. Atualiza sozinha a cada 30 s com a tela à vista.
export default function PedidoPage() {
  const router = useRouter();
  const params = useParams();
  const codigo = String(params.codigo ?? "");
  const [pedido, setPedido] = useState<PedidoAcompanhado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [avisando, setAvisando] = useState(false);
  const [chamando, setChamando] = useState<"Garcom" | "Conta" | null>(null);
  // Endereço e observação que só este aparelho sabe (guardados ao mandar), para a mensagem do WhatsApp da loja.
  const [extras] = useState<{ endereco?: string | null; observacao?: string | null }>(() => {
    if (typeof window === "undefined") return {};
    try {
      const guardado = JSON.parse(sessionStorage.getItem(chaveDaMensagem(codigo)) ?? "{}");
      return {
        endereco: typeof guardado?.endereco === "string" ? guardado.endereco.slice(0, 300) : null,
        observacao: typeof guardado?.observacao === "string" ? guardado.observacao.slice(0, 200) : null,
      };
    } catch {
      return {}; // nada guardado nesta aba
    }
  });

  // Já tocou em "Mandar pedido no WhatsApp" neste aparelho: a tela não pede de novo como se fosse o último passo.
  const [marcaGuardada, setMarcaGuardada] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      return localStorage.getItem(chaveDoWhatsEnviado(codigo));
    } catch {
      return null;
    }
  });

  const carregar = useCallback(async () => {
    const r = await acompanharPedido(codigo);
    if (r.ok) {
      setPedido(r.dados);
      setErro(null);
    } else setErro(r.mensagem);
  }, [codigo]);

  useEffect(() => {
    const primeira = setTimeout(carregar, 0);
    const parar = iniciarAtualizacao(carregar, 30_000);
    return () => {
      clearTimeout(primeira);
      parar();
    };
  }, [carregar]);

  const copiaECola = pedido?.pix?.copiaECola ?? null;
  useEffect(() => {
    if (!copiaECola) return;
    import("qrcode")
      .then((m) => m.default.toDataURL(copiaECola, { margin: 1, width: 260 }))
      .then(setQr)
      .catch(() => setQr(null));
  }, [copiaECola]);

  if (!pedido)
    return (
      <main className="mx-auto min-h-dvh max-w-lg bg-white px-5 py-12" style={{ fontFamily: FONTE_DO_CARDAPIO }}>
        <p className={erro ? E.erro : `text-center ${E.suave}`}>{erro ?? "Abrindo o seu pedido…"}</p>
      </main>
    );

  const { nome: nomeLoja } = separarNomeEslogan(pedido.loja.nome);
  const empresaId = pedido.empresaId;
  const podeMudar = !!pedido.podeMudar && !!empresaId;
  const contaDaMesa = !!pedido.contaDaMesa;
  const mesaDoLink = contaDaMesa ? pedido.mesa : null; // volta ao cardápio da mesma mesa

  // "← Mudar o pedido": volta para o "Quase lá" com tudo como estava (itens, receber, pagar) e, ao mandar, troca este
  // mesmo pedido. Em outro aparelho (sem o rascunho), monta o carrinho a partir do pedido.
  // "← Voltar ao cardápio": o pedido já não muda (a loja começou ou já pagou): abre o cardápio para um pedido novo.
  function voltar() {
    if (!empresaId) return;
    let veioDaqui = false;
    try {
      veioDaqui = sessionStorage.getItem(CHAVE_VEIO_DO_CARDAPIO) === codigo;
      const chave = chaveDoRascunho(empresaId);
      const atual = lerRascunho(localStorage.getItem(chave), Date.now());
      if (!podeMudar) {
        if (atual?.enviado?.codigo === codigo) localStorage.removeItem(chave);
      } else if (atual?.enviado?.codigo !== codigo && pedido) {
        const qtd: Quantidades = {};
        const geladas: Record<number, boolean> = {};
        for (const i of pedido.itens)
          if (i.produtoId) {
            qtd[i.produtoId] = (qtd[i.produtoId] ?? 0) + i.quantidade; // gelada e natural do mesmo produto somam
            if (i.gelada === false) geladas[i.produtoId] = false;
          }
        let cliente: { celular?: unknown; endereco?: unknown } = {};
        try {
          cliente = JSON.parse(localStorage.getItem("nexo_cliente_pedido") ?? "{}") ?? {};
        } catch {
          /* nada guardado */
        }
        const dados = {
          ...DADOS_VAZIOS,
          nome: pedido.nomeCliente ?? "",
          celular: typeof cliente.celular === "string" ? cliente.celular.slice(0, 20) : "",
          endereco: typeof cliente.endereco === "string" ? cliente.endereco.slice(0, 200) : "",
          modo: pedido.modo,
          mesa: pedido.mesa ?? "",
          pagarPorPix: pedido.pagarPorPix,
        };
        localStorage.setItem(chave, guardarRascunho({ qtd, dados, enviado: { codigo, numero: pedido.numero, em: Date.now() }, geladas }, Date.now()));
      }
    } catch {
      /* aparelho sem armazenamento: abre o cardápio do jeito que der */
    }
    if (podeMudar && veioDaqui) router.back();
    else router.push(linkDoCardapioDaMesa(empresaId, mesaDoLink, podeMudar));
  }
  const concluido = pedido.status === "Concluido";
  const etapa = pedido.etapa ?? (concluido ? "Entregue" : "Recebido");
  const hora = (d: Date) => d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const chegada = !concluido && etapa !== "Entregue" && pedido.modo === "Entrega" && pedido.tempoEntrega && pedido.pedidoEm ? previsaoDeChegada(pedido.pedidoEm, pedido.tempoEntrega) : null;
  const previsao = chegada ? { de: hora(chegada.de), ate: hora(chegada.ate) } : null;
  const whatsapp = criarLinkWhatsAppComTexto(pedido.loja.whatsApp, `Olá! Sobre o meu pedido nº ${pedido.numero} pelo site.`);
  // Igual aos apps de delivery: logo depois de pedir, o cliente manda o pedido pronto no WhatsApp da loja.
  const mandarNoWhatsApp =
    !concluido && !contaDaMesa && etapa === "Recebido"
      ? criarLinkWhatsAppComTexto(
          pedido.loja.whatsApp,
          mensagemDoPedidoParaALoja({
            numero: pedido.numero,
            nomeCliente: pedido.nomeCliente,
            modo: pedido.modo,
            mesa: pedido.mesa,
            endereco: extras.endereco,
            observacao: extras.observacao,
            itens: pedido.itens,
            taxaEntrega: pedido.taxaEntrega,
            descontoFidelidade: pedido.descontoFidelidade,
            total: pedido.total,
            pagamento: fraseDoPagamento(pedido.pagarPorPix, pedido.modo).replace(/^Pagamento: /, ""),
            link: typeof window !== "undefined" ? linkDoPedido(window.location.origin, codigo) : null,
          })
        )
      : null;

  const marcaDoPedido = marcaDoPedidoEnviado(pedido);
  const jaMandou = marcaGuardada === marcaDoPedido;
  function marcarQueMandou() {
    setMarcaGuardada(marcaDoPedido);
    try {
      localStorage.setItem(chaveDoWhatsEnviado(codigo), marcaDoPedido);
    } catch {
      // sem espaço ou modo privado: vale só enquanto a tela estiver aberta
    }
  }

  async function copiar() {
    if (!copiaECola) return;
    try {
      await navigator.clipboard.writeText(copiaECola);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 3000);
    } catch {
      setCopiado(false);
    }
  }

  async function chamarAMesa(tipo: "Garcom" | "Conta") {
    setChamando(tipo);
    const r = await chamarNaMesa(codigo, tipo);
    setChamando(null);
    if (r.ok) carregar();
    else setErro(r.mensagem);
  }

  async function paguei() {
    setAvisando(true);
    const r = await avisarQuePagou(codigo);
    setAvisando(false);
    if (r.ok) carregar();
    else setErro(r.mensagem);
  }

  return (
    <div className="min-h-dvh bg-neutral-50" style={{ fontFamily: FONTE_DO_CARDAPIO }}>
    <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
      {empresaId ? <SetaVoltar texto={podeMudar ? "Mudar o pedido" : "Voltar ao cardápio"} aoVoltar={voltar} /> : null}
      <header className="text-center">
        <p className={E.suave}>{nomeLoja}</p>
        <h1 className={`${E.titulo} mt-1 text-3xl ${E.texto}`}>{contaDaMesa ? `Mesa ${pedido.mesa}` : `Pedido nº ${pedido.numero}`}</h1>
        {contaDaMesa && <p className={`mt-1 text-sm ${E.suave}`}>Conta nº {pedido.numero} · tudo o que a mesa pediu</p>}
      </header>

      {mandarNoWhatsApp && !jaMandou && (
        <section className={`${E.cartao} space-y-3 p-5 text-center`} aria-label="Mandar o pedido no WhatsApp">
          <p className={`font-semibold ${E.texto}`}>Último passo: mande o pedido no WhatsApp da loja</p>
          <p className={`text-sm ${E.suave}`}>A mensagem já vai pronta, com os itens, o total e o endereço. É só tocar em enviar.</p>
          <a href={mandarNoWhatsApp} target="_blank" rel="noopener noreferrer" className={E.botaoVerde} onClick={marcarQueMandou}>
            Mandar pedido no WhatsApp
          </a>
        </section>
      )}
      {mandarNoWhatsApp && jaMandou && (
        <section className={`${E.cartao} p-4 text-center`} aria-label="Pedido mandado no WhatsApp">
          <p className={`font-semibold ${E.ok}`}>✓ Pedido mandado no WhatsApp da loja</p>
          <p className={`mt-1 text-sm ${E.suave}`}>
            Não chegou?{" "}
            <a href={mandarNoWhatsApp} target="_blank" rel="noopener noreferrer" className="underline">
              Mandar de novo
            </a>
          </p>
        </section>
      )}

      {contaDaMesa && !concluido && (
        <section className={`${E.cartao} space-y-3 p-5`} aria-label="Mesa">
          {pedido.aguardandoAceite && <p className={E.texto}>O atendente vai confirmar o pedido da mesa em instantes.</p>}
          {empresaId ? (
            <Link href={linkDoCardapioDaMesa(empresaId, pedido.mesa)} className={E.botaoEscuro}>
              Pedir mais
            </Link>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={E.botaoContorno} disabled={chamando !== null || !!pedido.garcomChamado} onClick={() => chamarAMesa("Garcom")}>
              {pedido.garcomChamado ? "Garçom chamado" : chamando === "Garcom" ? "Chamando…" : "Chamar o garçom"}
            </button>
            <button type="button" className={E.botaoContorno} disabled={chamando !== null || !!pedido.contaPedida} onClick={() => chamarAMesa("Conta")}>
              {pedido.contaPedida ? "Conta pedida" : chamando === "Conta" ? "Pedindo…" : "Pedir a conta"}
            </button>
          </div>
          {pedido.garcomChamado && <p className={`text-sm ${E.ok}`}>Chamamos o garçom. Ele já vem.</p>}
          {pedido.contaPedida && (
            <p className={`text-sm ${E.ok}`}>
              Conta pedida. O total da mesa é {brl(pedido.total)}.{pedido.pix ? " Dá para pagar com Pix aqui embaixo ou com o atendente." : " O atendente vem trazer a conta."}
            </p>
          )}
        </section>
      )}

      <section className={`${E.cartao} p-5`} aria-label="Etapas do pedido">
        <ol className="grid grid-cols-4 gap-1">
          {etapasDoModo(pedido.modo).map((e, n) => {
            const feita = etapaJaPassou(e, etapa);
            const atual = e === etapa;
            return (
              <li key={e} className="flex flex-col items-center gap-1.5 text-center" aria-current={atual ? "step" : undefined}>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold ${
                    feita ? "bg-[#1F6B4A] text-white" : "border border-neutral-300 bg-white text-neutral-400"
                  } ${atual ? "ring-4 ring-[#BFD9CB]" : ""}`}
                >
                  {feita ? "✓" : n + 1}
                </span>
                <span className={`text-xs leading-tight ${feita ? `font-semibold ${E.texto}` : E.suave}`}>{nomeDaEtapa(e, pedido.modo, pedido.deposito)}</span>
              </li>
            );
          })}
        </ol>
        <p className={`mt-4 text-center ${etapa === "Entregue" ? E.ok : E.texto}`}>{fraseParaOCliente(etapa, pedido.modo, pedido.motoboy, pedido.deposito)}</p>
        {/* Entrega com tempo da loja: a previsão de chegada, sem o cliente precisar chamar no WhatsApp. */}
        {previsao && (
          <p className={`mt-2 text-center text-sm font-semibold ${E.texto}`}>
            🕒 Previsão de chegada: {previsao.de === previsao.ate ? `até ${previsao.ate}` : `entre ${previsao.de} e ${previsao.ate}`}
          </p>
        )}
      </section>

      <section className={`${E.cartao} p-5`}>
        <ul className="space-y-1">
          {pedido.itens.map((i, n) => (
            <li key={n} className={`flex justify-between gap-3 ${E.texto}`}>
              <span>
                {i.quantidade}x {i.nome}
              </span>
              <span>{brl(i.subtotal)}</span>
            </li>
          ))}
          {!!pedido.taxaEntrega && pedido.taxaEntrega > 0 && (
            <li className={`flex justify-between gap-3 ${E.texto}`}>
              <span>Taxa de entrega{pedido.bairro ? ` (${pedido.bairro})` : ""}</span>
              <span>{brl(pedido.taxaEntrega)}</span>
            </li>
          )}
          {!!pedido.descontoFidelidade && pedido.descontoFidelidade > 0 && (
            <li className={`flex justify-between gap-3 font-semibold text-emerald-700`}>
              <span>🎁 Desconto da fidelidade</span>
              <span>−{brl(pedido.descontoFidelidade)}</span>
            </li>
          )}
        </ul>
        <p className={`mt-3 flex justify-between border-t border-neutral-200 pt-3 text-lg font-semibold ${E.texto}`}>
          <span>Total</span>
          <span>{brl(pedido.total)}</span>
        </p>
        {pedido.modo && (
          <p className={`mt-2 text-sm ${E.suave}`}>
            {NOMES_DOS_MODOS[pedido.modo]}
            {pedido.mesa ? ` · mesa ${pedido.mesa}` : ""}
          </p>
        )}
        {!concluido && <p className={`mt-1 text-sm ${E.suave}`}>{fraseDoPagamento(pedido.pagarPorPix, pedido.modo, contaDaMesa)}</p>}
        {pedido.fidelidade && !pedido.descontoFidelidade && (
          <p className={`mt-3 text-sm ${E.texto}`}>
            🎁 Cartão fidelidade: {pedido.fidelidade.noCartao} de {pedido.fidelidade.pedidos}.{" "}
            {pedido.fidelidade.faltam === 0
              ? `O seu próximo pedido ganha ${brl(pedido.fidelidade.desconto)} de desconto.`
              : `Faltam ${pedido.fidelidade.faltam} ${pedido.fidelidade.faltam === 1 ? "pedido" : "pedidos"} para ganhar ${brl(pedido.fidelidade.desconto)} de desconto.`}
          </p>
        )}
        {podeMudar && <p className={`mt-3 text-sm ${E.suave}`}>Quer trocar alguma coisa, até a forma de pagar? Toque em Mudar o pedido enquanto a loja não começa a preparar.</p>}
      </section>

      {!concluido && pedido.pix && (
        <section className={`${E.cartao} space-y-3 p-5 text-center`}>
          <h2 className={`${E.titulo} text-xl ${E.texto}`}>{contaDaMesa ? "Pague a conta da mesa com Pix" : "Pague com Pix"}</h2>
          <p className={`text-sm ${E.suave}`}>Abra o app do seu banco, escolha Pix e leia o código ou use o copia e cola. Confira se quem recebe é {pedido.pix.recebedor}.</p>
          {qr && copiaECola && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="QR Code do Pix" className="mx-auto h-56 w-56" />
          )}
          <button type="button" className={E.botaoContorno} onClick={copiar}>
            {copiado ? "Copiado!" : "Copiar Pix copia e cola"}
          </button>
          {pedido.clienteAvisouPix ? (
            <p className={E.ok}>Você avisou que pagou. A loja confere e confirma o seu pedido.</p>
          ) : (
            <button type="button" className={E.botaoEscuro} disabled={avisando} onClick={paguei}>
              {avisando ? "Avisando…" : "Já paguei"}
            </button>
          )}
        </section>
      )}

      {!concluido && !pedido.pix && !contaDaMesa && <p className={`text-center text-sm ${E.suave}`}>O pagamento é feito direto com a loja, na hora.</p>}
      {erro && <p className={E.erro}>{erro}</p>}

      {whatsapp && !mandarNoWhatsApp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={E.botaoVerde}>
          Falar com a loja no WhatsApp
        </a>
      )}
      <p className={`text-center text-xs ${E.suave}`}>Guarde este link para ver o seu pedido de novo.</p>
    </main>
    </div>
  );
}
