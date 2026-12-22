"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { copiarTexto } from "../../../lib/copiar";
import { gerarPix } from "../../../lib/pix";
import { useEmpresa } from "../EmpresaContext";
import { SUAVE, brl } from "../tokens";
import { usePixDaLoja } from "./usePixDaLoja";

// O QR Code do Pix da loja com o valor certo, para o cliente pagar na hora (no balcão, na mesa, no salão).
// É como a maquininha mostrando o valor: o cliente lê com o app do banco e o dinheiro cai direto na conta da loja.
// O sistema não vê sozinho que caiu, por isso o aviso para conferir no banco antes de confirmar.
export default function PixNaHora({ valor, referencia, abertoDeInicio = false }: { valor: number; referencia: string; abertoDeInicio?: boolean }) {
  const { empresa } = useEmpresa();
  const pix = usePixDaLoja();
  const [aberto, setAberto] = useState(abertoDeInicio);
  // O QR e o "Copiado!" valem só para o código (valor) em que foram feitos: mudou o valor, somem sozinhos.
  const [desenho, setDesenho] = useState<{ codigo: string; url: string } | null>(null);
  const [copiadoDe, setCopiadoDe] = useState<string | null>(null);
  const codigo = useMemo(() => gerarPix(pix ?? null, valor, referencia), [pix, valor, referencia]);
  const qr = desenho && desenho.codigo === codigo ? desenho.url : null;
  const copiado = !!codigo && copiadoDe === codigo;

  useEffect(() => {
    if (!aberto || !codigo) return;
    let vivo = true;
    import("qrcode")
      .then((m) => m.default.toDataURL(codigo, { margin: 1, width: 320 }))
      .then((url) => vivo && setDesenho({ codigo, url }))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [aberto, codigo]);

  if (pix === undefined || pix === null) return null; // carregando ou sem rede: a tela segue igual
  if (!pix.temPix)
    return empresa?.podeAdministrar ? (
      <p className={`w-full text-xs ${SUAVE.textoFraco}`}>
        Quer que o cliente pague lendo um QR Code do Pix? Cadastre a chave Pix da loja em{" "}
        <Link href="/configuracoes#pix" className="underline">
          Configurações
        </Link>
        . O dinheiro cai direto na sua conta, sem taxa.
      </p>
    ) : null;
  if (!codigo) return null; // valor ainda zerado

  async function copiar() {
    setCopiadoDe((await copiarTexto(codigo!)) ? codigo : null); // no iPhone cai no jeito antigo se o novo falhar
  }

  if (!aberto)
    return (
      <span className="inline-flex flex-col items-start gap-0.5">
        <button type="button" className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`} onClick={() => setAberto(true)}>
          Mostrar QR Code do Pix
        </button>
        <span className={`text-xs ${SUAVE.textoFraco}`}>O cliente paga lendo o QR com o app do banco.</span>
      </span>
    );

  return (
    <div className={`w-full ${SUAVE.cartao} grid justify-items-center gap-2 p-4 text-center`}>
      <p className="text-sm font-semibold">Pix de {brl(Math.round(valor * 100) / 100)}</p>
      {qr ? <img src={qr} alt={`QR Code do Pix de ${brl(valor)}`} className="h-52 w-52 rounded-xl bg-white p-1" /> : <div className="h-52 w-52" aria-hidden="true" />}
      <ol className={`grid gap-0.5 text-left text-xs ${SUAVE.textoSuave}`}>
        <li>1. Mostre esta tela para o cliente.</li>
        <li>2. Ele abre o app do banco, escolhe Pix e lê o QR Code (ou usa o copia e cola).</li>
        <li>
          3. No app dele vai aparecer quem recebe: <strong>{pix.nomeRecebedor}</strong>.
        </li>
      </ol>
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`} onClick={copiar}>
          {copiado ? "Copiado!" : "Copiar Pix copia e cola"}
        </button>
        {!abertoDeInicio && (
          <button type="button" className={`${SUAVE.botaoPequeno} ${SUAVE.textoFraco}`} onClick={() => setAberto(false)}>
            Esconder
          </button>
        )}
      </div>
      <p className={`text-xs ${SUAVE.textoFraco}`}>O dinheiro cai direto na sua conta. Confira no app do seu banco se o Pix caiu antes de confirmar o pagamento aqui.</p>
    </div>
  );
}
