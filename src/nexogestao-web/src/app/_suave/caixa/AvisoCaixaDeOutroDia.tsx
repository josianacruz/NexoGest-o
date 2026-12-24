"use client";

import Link from "next/link";
import { abertoDeOutroDia, quandoAbriu } from "../../../lib/caixa";
import { useCaixa } from "./useCaixa";

// Faixa bem visível quando o caixa ficou aberto de outro dia (esqueceram de fechar): o dinheiro de hoje se mistura
// com o de ontem. Aparece no Caixa, em Vendas, Comandas e Contas.
export default function AvisoCaixaDeOutroDia({ naTelaDoCaixa = false, aoFechar }: { naTelaDoCaixa?: boolean; aoFechar?: () => void }) {
  const { estado } = useCaixa();
  const aberto = estado?.aberto;
  if (!aberto || !abertoDeOutroDia(aberto.abertoEm)) return null;
  return (
    <div role="alert" className="mb-4 rounded-2xl border-2 border-amber-400 bg-amber-100 p-4 text-amber-950 sm:flex sm:items-center sm:gap-3 dark:border-amber-300/60 dark:bg-amber-400/20 dark:text-amber-50">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span aria-hidden="true" className="text-2xl leading-none">
          ⚠️
        </span>
        <div className="min-w-0">
          <p className="font-bold">O caixa está aberto desde {quandoAbriu(aberto.abertoEm)}</p>
          <p className="text-sm">Parece que ele não foi fechado. Feche, conte o dinheiro da gaveta e abra de novo para hoje, assim o dinheiro de um dia não se mistura com o do outro.</p>
        </div>
      </div>
      <div className="mt-3 sm:mt-0">
        {naTelaDoCaixa && aoFechar ? (
          <button type="button" onClick={aoFechar} className="inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-amber-300 px-5 py-3 text-sm font-semibold text-amber-950 hover:bg-amber-400 sm:w-auto">
            Fechar o caixa agora
          </button>
        ) : (
          <Link href="/caixa" className="inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-amber-300 px-5 py-3 text-sm font-semibold text-amber-950 hover:bg-amber-400 sm:w-auto">
            Ir para o Caixa
          </Link>
        )}
      </div>
    </div>
  );
}
