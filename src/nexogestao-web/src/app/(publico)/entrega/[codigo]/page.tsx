"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { pagamentoParaOMotoboy } from "../../../../lib/entregas";
import { criarLinkWhatsAppComTexto } from "../../../../lib/whatsapp";
import { E } from "../../_estilo";
import { marcarEntregue, verEntrega, type EntregaDoMotoboy } from "../../_pedidoOnline";
import MostrarOndeEstou from "./MostrarOndeEstou";

// Página do motoboy: a loja manda este link quando o pedido sai. Sem login: mostra só o que ele precisa para
// entregar (cliente, celular, endereço, itens e se cobra) e o botão "Entreguei", que avisa a loja e o cliente.
// Depois de entregue, a página não mostra mais os dados do cliente.
export default function EntregaPage() {
  const params = useParams();
  const codigo = String(params.codigo ?? "");
  const [e, setE] = useState<EntregaDoMotoboy | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    const r = await verEntrega(codigo);
    if (r.ok) {
      setE(r.dados);
      setErro(null);
    } else setErro(r.mensagem);
  }, [codigo]);

  useEffect(() => {
    const t = setTimeout(carregar, 0);
    return () => clearTimeout(t);
  }, [carregar]);

  async function entreguei() {
    setEnviando(true);
    const r = await marcarEntregue(codigo);
    setEnviando(false);
    setConfirmando(false);
    if (r.ok) carregar();
    else setErro(r.mensagem);
  }

  if (!e)
    return (
      <main className="mx-auto max-w-lg px-5 py-12">
        <p className={erro ? E.erro : `text-center ${E.suave}`}>{erro ?? "Abrindo a entrega…"}</p>
      </main>
    );

  const { nome: nomeLoja } = separarNomeEslogan(e.loja.nome);
  const falarComLoja = criarLinkWhatsAppComTexto(e.loja.whatsApp, `Oi! Sou o motoboy do pedido nº ${e.numero}.`);

  if (e.encerrado)
    return (
      <main className="mx-auto max-w-lg space-y-4 px-5 py-10 text-center">
        <p className={E.suave}>{nomeLoja}</p>
        <h1 className={`${E.titulo} text-3xl ${E.texto}`}>Pedido nº {e.numero}</h1>
        <p className={e.entregue ? E.ok : E.erro}>
          {e.entregue ? "Entrega concluída. Obrigado!" : "Este link de entrega venceu. Se ainda falta entregar, peça um novo para a loja."}
        </p>
        {falarComLoja && (
          <a href={falarComLoja} target="_blank" rel="noopener noreferrer" className={E.botaoVerde}>
            Falar com a loja no WhatsApp
          </a>
        )}
      </main>
    );

  const falarComCliente = criarLinkWhatsAppComTexto(e.celular, `Oi, ${e.nomeCliente?.split(" ")[0] ?? ""}! Sou o motoboy da ${nomeLoja} com o seu pedido nº ${e.numero}.`);
  const mapa = e.endereco ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.endereco)}` : null;

  return (
    <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
      <header className="text-center">
        <p className={E.suave}>{nomeLoja}</p>
        <h1 className={`${E.titulo} mt-1 text-3xl ${E.texto}`}>Entrega do pedido nº {e.numero}</h1>
        {e.entregador && <p className={`mt-2 text-sm ${E.suave}`}>Para {e.entregador}</p>}
      </header>

      <section className={`${E.cartao} space-y-3 p-5`}>
        <div>
          <p className={`text-sm ${E.suave}`}>Entregar para</p>
          <p className={`text-lg font-semibold ${E.texto}`}>{e.nomeCliente}</p>
        </div>
        <div>
          <p className={`text-sm ${E.suave}`}>Endereço</p>
          <p className={`text-lg ${E.texto}`}>{e.endereco}</p>
          {e.bairro && !e.endereco?.toLowerCase().includes(e.bairro.toLowerCase()) && <p className={`text-sm ${E.texto}`}>Bairro: {e.bairro}</p>}
          {e.observacao && <p className={`mt-1 text-sm ${E.texto}`}>Obs.: {e.observacao}</p>}
        </div>
        {mapa && (
          <a href={mapa} target="_blank" rel="noopener noreferrer" className={E.botaoContorno}>
            Abrir no mapa
          </a>
        )}
        {falarComCliente && (
          <a href={falarComCliente} target="_blank" rel="noopener noreferrer" className={E.botaoVerde}>
            Falar com o cliente no WhatsApp
          </a>
        )}
      </section>

      <section className={`${E.cartao} p-5`}>
        <ul className="space-y-1">
          {(e.itens ?? []).map((i, n) => (
            <li key={n} className={E.texto}>
              {i.quantidade}x {i.nome}
            </li>
          ))}
          {!!e.taxaEntrega && e.taxaEntrega > 0 && <li className={`text-sm ${E.suave}`}>+ taxa de entrega (já está no total)</li>}
        </ul>
        <p className={`mt-3 border-t border-[#EADFD6] pt-3 font-semibold ${E.texto}`}>
          {pagamentoParaOMotoboy({ pagarPorPix: !!e.pagarPorPix, clienteAvisouPix: !!e.clienteAvisouPix, jaPago: !!e.jaPago, total: e.total ?? 0 })}
        </p>
      </section>

      <MostrarOndeEstou codigo={codigo} jaMostrava={!!e.mostrandoLocal} encerrar={enviando} />

      {erro && <p className={E.erro}>{erro}</p>}

      {confirmando ? (
        <div className={`${E.cartao} space-y-3 p-5 text-center`}>
          <p className={E.texto}>Confirma que entregou o pedido nº {e.numero} para {e.nomeCliente}?</p>
          <button type="button" className={E.botaoEscuro} disabled={enviando} onClick={entreguei}>
            {enviando ? "Avisando…" : "Sim, entreguei"}
          </button>
          <button type="button" className={E.botaoContorno} disabled={enviando} onClick={() => setConfirmando(false)}>
            Ainda não
          </button>
        </div>
      ) : (
        <button type="button" className={E.botaoEscuro} onClick={() => setConfirmando(true)}>
          Entreguei
        </button>
      )}
      <p className={`text-center text-xs ${E.suave}`}>Toque em Entreguei só depois de entregar. A loja e o cliente ficam sabendo na hora.</p>
    </main>
  );
}
