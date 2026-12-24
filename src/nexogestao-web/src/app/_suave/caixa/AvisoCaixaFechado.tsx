"use client";

import { useState } from "react";
import Link from "next/link";
import { SUAVE } from "../tokens";
import AbrirCaixaFolha from "./AbrirCaixaFolha";
import AvisoCaixaDeOutroDia from "./AvisoCaixaDeOutroDia";

// Faixa que aparece em Vendas, Comandas e Contas quando o caixa está fechado: venda só com o caixa aberto.
export default function AvisoCaixaFechado({ mostrar, oQue = "vender" }: { mostrar: boolean; oQue?: string }) {
  const [abrindo, setAbrindo] = useState(false);
  if (!mostrar) return <AvisoCaixaDeOutroDia />;
  return (
    <>
      <div role="status" className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-950 sm:flex sm:items-center sm:gap-3 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-50">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span aria-hidden="true" className="text-2xl leading-none">
            🔒
          </span>
          <div className="min-w-0">
            <p className="font-semibold">Caixa fechado</p>
            <p className="text-sm">Para {oQue}, abra o caixa primeiro.</p>
          </div>
        </div>
        <div className="mt-3 flex gap-2 sm:mt-0">
          <button type="button" onClick={() => setAbrindo(true)} className={`${SUAVE.botaoPrimario} flex-1 sm:flex-none`}>
            Abrir caixa agora
          </button>
          <Link href="/caixa" className={SUAVE.botaoSecundario}>
            Ver caixa
          </Link>
        </div>
      </div>
      {abrindo && <AbrirCaixaFolha aoFechar={() => setAbrindo(false)} />}
    </>
  );
}
