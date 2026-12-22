"use client";

import { oQueALojaUsa } from "../../lib/textosDoRamo";

import { avisoDoTeste, linkParaContratar, tituloDaTelaParada, type AcessoDaLoja } from "../../lib/testeGratis";
import { SUAVE } from "./tokens";

// Linha fina no topo enquanto a loja está no teste grátis, com o atalho para contratar pelo WhatsApp.
export function AvisoDoTeste({ acesso, nomeLoja }: { acesso: AcessoDaLoja | null; nomeLoja: string }) {
  const aviso = avisoDoTeste(acesso);
  if (!aviso || !acesso) return null;
  return (
    <div role="status" className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm sm:px-6 ${aviso.urgente ? SUAVE.seloAviso : "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"}`}>
      <span>{aviso.texto}</span>
      <a href={linkParaContratar(acesso.whatsAppSuporte, nomeLoja)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
        Contratar pelo WhatsApp
      </a>
    </div>
  );
}

// Tela no lugar do sistema quando o teste acaba ou a loja foi pausada. Nada é apagado.
export function TelaDeContratar({ acesso, nomeLoja, modulos = [], aoSair }: { acesso: AcessoDaLoja; nomeLoja: string; modulos?: string[]; aoSair: () => void }) {
  return (
    <main className="mx-auto grid max-w-lg gap-4 px-4 py-10">
      <section className={`${SUAVE.cartao} grid gap-3 p-6`}>
        <h1 className="text-xl font-bold">{tituloDaTelaParada(acesso)}</h1>
        <p className={SUAVE.textoSuave}>
          Tudo o que você cadastrou na {nomeLoja} continua guardado: {oQueALojaUsa(modulos)}. Para voltar a usar, é só contratar o NexoGestão.
        </p>
        <a href={linkParaContratar(acesso.whatsAppSuporte, nomeLoja)} target="_blank" rel="noopener noreferrer" className={SUAVE.botaoPrimario}>
          Contratar pelo WhatsApp
        </a>
        <button type="button" onClick={aoSair} className={SUAVE.botaoSecundario}>
          Sair
        </button>
      </section>
    </main>
  );
}
