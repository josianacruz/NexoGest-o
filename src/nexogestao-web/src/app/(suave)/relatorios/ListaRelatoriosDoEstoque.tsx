"use client";

import Link from "next/link";
import { useEmpresaOpcional } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";
import { relatoriosDaLoja } from "../../../lib/relatoriosDoEstoque";

// Os relatórios do estoque como botões: cada um abre a sua tela, onde ela escolhe produto e datas e toca em Buscar.
// base: "/relatorios" (tela de Relatórios) ou "/deposito/relatorios" (dentro do Depósito).
export default function ListaRelatoriosDoEstoque({ base, titulo }: { base: string; titulo?: string }) {
  const ctx = useEmpresaOpcional();
  const empresa = ctx?.empresa;
  if (!empresa) return null;
  const lista = relatoriosDaLoja(empresa.modulos, empresa.papel);
  if (lista.length === 0) return null;
  return (
    <section className="space-y-3" data-ajuda="rel-estoque">
      {titulo && <h2 className="text-sm font-semibold">{titulo}</h2>}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {lista.map((r) => (
          <Link key={r.tipo} href={`${base}/${r.tipo}`} className={`${SUAVE.cartao} flex min-w-0 items-center gap-3 p-4 transition hover:bg-slate-50 dark:hover:bg-slate-700`}>
            <span aria-hidden className="text-2xl">{r.icone}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{r.nome}</span>
              <span className={`block text-sm ${SUAVE.textoSuave}`}>{r.descricao}</span>
            </span>
            <span aria-hidden className={SUAVE.textoSuave}>›</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
