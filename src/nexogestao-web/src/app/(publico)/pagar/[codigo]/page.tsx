"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { brl } from "../../../../lib/chic";
import { copiarTexto } from "../../../../lib/copiar";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { criarLinkWhatsAppComTexto } from "../../../../lib/whatsapp";
import { E } from "../../_estilo";
import { abrirLinkDePagar, type PagamentoPorLink } from "../../_pedidoOnline";

// Página do link de pagamento que a loja mandou no WhatsApp: o valor, o QR Code e o Pix copia e cola.
// Não mostra nada do cliente nem da venda: só a loja, o valor e quem recebe (o mesmo nome que o banco mostra).
export default function PagarPage() {
  const params = useParams();
  const codigo = String(params.codigo ?? "");
  const [pagamento, setPagamento] = useState<PagamentoPorLink | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    abrirLinkDePagar(codigo).then((r) => {
      if (!vivo) return;
      if (r.ok) setPagamento(r.dados);
      else setErro(r.mensagem);
    });
    return () => {
      vivo = false;
    };
  }, [codigo]);

  const copiaECola = pagamento && !pagamento.vencido ? pagamento.pix?.copiaECola ?? null : null;
  useEffect(() => {
    if (!copiaECola) return;
    import("qrcode")
      .then((m) => m.default.toDataURL(copiaECola, { margin: 1, width: 280 }))
      .then(setQr)
      .catch(() => setQr(null));
  }, [copiaECola]);

  if (!pagamento)
    return (
      <main className="mx-auto max-w-lg px-5 py-12">
        <p className={erro ? E.erro : `text-center ${E.suave}`}>{erro ?? "Abrindo o pagamento…"}</p>
      </main>
    );

  const { nome: nomeLoja } = separarNomeEslogan(pagamento.loja.nome);
  const whatsapp = criarLinkWhatsAppComTexto(pagamento.loja.whatsApp, `Olá! Paguei o Pix de ${brl(pagamento.valor)}. Segue o comprovante.`);

  async function copiar() {
    if (!copiaECola) return;
    const ok = await copiarTexto(copiaECola);
    setCopiado(ok);
    if (ok) setTimeout(() => setCopiado(false), 3000);
  }

  return (
    <main className="mx-auto max-w-lg space-y-4 px-5 py-8">
      <header className="text-center">
        <p className={E.suave}>{nomeLoja}</p>
        <h1 className={`${E.titulo} mt-1 text-4xl ${E.texto}`}>{brl(pagamento.valor)}</h1>
      </header>

      {pagamento.vencido ? (
        <p className={E.erro}>Este link de pagamento venceu. Peça um novo para a loja.</p>
      ) : !pagamento.pix ? (
        <p className={E.erro}>A loja não está recebendo Pix por aqui agora. Fale com a loja para pagar.</p>
      ) : (
        <section className={`${E.cartao} space-y-3 p-5 text-center`}>
          <h2 className={`${E.titulo} text-xl ${E.texto}`}>Pague com Pix</h2>
          <ol className={`space-y-1 text-left text-sm ${E.suave}`}>
            <li>1. Toque em Copiar Pix copia e cola.</li>
            <li>2. Abra o app do seu banco, escolha Pix e depois Pix copia e cola.</li>
            <li>
              3. Cole, confira o valor e se quem recebe é <strong className={E.texto}>{pagamento.pix.recebedor}</strong>.
            </li>
          </ol>
          <button type="button" className={E.botaoEscuro} onClick={copiar}>
            {copiado ? "Copiado!" : "Copiar Pix copia e cola"}
          </button>
          {qr && (
            <>
              <p className={`text-sm ${E.suave}`}>Ou leia o QR Code com o app do banco em outro aparelho:</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt={`QR Code do Pix de ${brl(pagamento.valor)}`} className="mx-auto h-56 w-56" />
            </>
          )}
        </section>
      )}

      {whatsapp && !pagamento.vencido && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={E.botaoVerde}>
          Mandar o comprovante no WhatsApp
        </a>
      )}
    </main>
  );
}
