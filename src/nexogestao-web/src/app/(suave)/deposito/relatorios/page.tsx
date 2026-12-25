"use client";

import Link from "next/link";
import { SUAVE } from "../../../_suave/tokens";
import ListaRelatoriosDoEstoque from "../../relatorios/ListaRelatoriosDoEstoque";

// Os relatórios do depósito: cada um abre a sua tela, com os filtros primeiro e o resultado depois de Buscar.
export default function RelatoriosDoDeposito() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-4 px-4 py-6 sm:px-6">
      <Link href="/deposito" className={`text-sm ${SUAVE.textoSuave}`}>← Depósito</Link>
      <header>
        <h1 className="font-serif text-2xl font-semibold tracking-wide">Relatórios do depósito</h1>
        <div className="mt-2 h-px w-10 bg-[#C9A96E]" />
      </header>
      <ListaRelatoriosDoEstoque base="/deposito/relatorios" />
    </main>
  );
}
