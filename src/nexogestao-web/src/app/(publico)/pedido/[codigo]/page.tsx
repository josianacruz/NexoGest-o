"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { brl } from "../../../../lib/chic";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { NOMES_DOS_MODOS } from "../../../../lib/pedidoOnline";
import { iniciarAtualizacao } from "../../../../lib/atualizarSozinho";
import { ORDEM_DAS_ETAPAS, etapaJaPassou, fraseParaOCliente, nomeDaEtapa } from "../../../../lib/entregas";
import { criarLinkWhatsAppComTexto } from "../../../../lib/whatsapp";
import { E } from "../../_estilo";
import { acompanharPedido, avisarQuePagou, type PedidoAcompanhado } from "../../_pedidoOnline";

// Página do cliente depois de mandar o pedido: as etapas (Recebido, Preparando, Saiu para entrega, Entregue), itens,
// total e, se escolheu Pix, o QR Code com o valor certo. Atualiza sozinha a cada 30 s com a tela à vista.
export default function PedidoPage() {
  const params = useParams();
  const codigo = String(params.codigo ?? "");
  const [pedido, setPedido] = useState<PedidoAcompanhado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [avisando, setAvisando] = useState(false);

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
      <main className="mx-auto max-w-lg px-5 py-12">
        <p className={erro ? E.erro : `text-center ${E.suave}`}>{erro ?? "Abrindo o seu pedido…"}</p>
      </main>
    );

  const { nome: nomeLoja } = separarNomeEslogan(pedido.loja.nome);
  const concluido = pedido.status === "Concluido";
  const etapa = pedido.etapa ?? (concluido ? "Entregue" : "Recebido");
  const whatsapp = criarLinkWhatsAppComTexto(pedido.loja.whatsApp, `Olá! Sobre o meu pedido nº ${pedido.numero} pelo site.`);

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

  async function paguei() {
    setAvisando(true);
    const r = await avisarQuePagou(codigo);
    setAvisando(false);
    if (r.ok) carregar();
    else setErro(r.mensagem);
  }

  return (
    <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
      <header className="text-center">
        <p className={E.suave}>{nomeLoja}</p>
        <h1 className={`${E.titulo} mt-1 text-3xl ${E.texto}`}>Pedido nº {pedido.numero}</h1>
      </header>

      <section className={`${E.cartao} p-5`} aria-label="Etapas do pedido">
        <ol className="grid grid-cols-4 gap-1">
          {ORDEM_DAS_ETAPAS.map((e) => {
            const feita = etapaJaPassou(e, etapa);
            const atual = e === etapa;
            return (
              <li key={e} className="flex flex-col items-center gap-1.5 text-center" aria-current={atual ? "step" : undefined}>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold ${
                    feita ? "bg-[#1F6B4A] text-white" : "border border-[#DCCDBF] bg-white text-[#8a8a92]"
                  } ${atual ? "ring-4 ring-[#BFD9CB]" : ""}`}
                >
                  {feita ? "✓" : ORDEM_DAS_ETAPAS.indexOf(e) + 1}
                </span>
                <span className={`text-xs leading-tight ${feita ? `font-semibold ${E.texto}` : E.suave}`}>{nomeDaEtapa(e, pedido.modo)}</span>
              </li>
            );
          })}
        </ol>
        <p className={`mt-4 text-center ${etapa === "Entregue" ? E.ok : E.texto}`}>{fraseParaOCliente(etapa, pedido.modo, pedido.motoboy)}</p>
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
        </ul>
        <p className={`mt-3 flex justify-between border-t border-[#EADFD6] pt-3 text-lg font-semibold ${E.texto}`}>
          <span>Total</span>
          <span>{brl(pedido.total)}</span>
        </p>
        {pedido.modo && (
          <p className={`mt-2 text-sm ${E.suave}`}>
            {NOMES_DOS_MODOS[pedido.modo]}
            {pedido.mesa ? ` · mesa ${pedido.mesa}` : ""}
          </p>
        )}
      </section>

      {!concluido && pedido.pix && (
        <section className={`${E.cartao} space-y-3 p-5 text-center`}>
          <h2 className={`${E.titulo} text-xl ${E.texto}`}>Pague com Pix</h2>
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

      {!concluido && !pedido.pix && <p className={`text-center text-sm ${E.suave}`}>O pagamento é feito direto com a loja.</p>}
      {erro && <p className={E.erro}>{erro}</p>}

      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={E.botaoVerde}>
          Falar com a loja no WhatsApp
        </a>
      )}
      <p className={`text-center text-xs ${E.suave}`}>Guarde este link para ver o seu pedido de novo.</p>
    </main>
  );
}
