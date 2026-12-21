"use client";

import { useState } from "react";
import Link from "next/link";
import { botaoPrimario } from "../_components/ui";
import { NICHOS_DA_LANDING, linkDeCadastro, type PerfilDaLanding } from "../../lib/landing";

// Abas com os tipos de negócio: cada uma mostra o que aquele tipo recebe ao criar a conta.
export default function SeletorDeNicho() {
  // Abre no primeiro tipo da lista (em ordem alfabética), sem dar destaque a nenhum ramo.
  const [perfil, setPerfil] = useState<PerfilDaLanding>(NICHOS_DA_LANDING[0].perfil);
  const nicho = NICHOS_DA_LANDING.find((n) => n.perfil === perfil) ?? NICHOS_DA_LANDING[0];

  return (
    <div>
      <div role="tablist" aria-label="Tipo de negócio" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0">
        {NICHOS_DA_LANDING.map((n) => {
          const ativo = n.perfil === perfil;
          return (
            <button
              key={n.perfil}
              type="button"
              role="tab"
              id={`aba-${n.parametro}`}
              aria-selected={ativo}
              aria-controls="painel-nicho"
              onClick={() => setPerfil(n.perfil)}
              className={`inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
                ativo
                  ? "bg-violet-200 text-violet-950 ring-2 ring-violet-300 dark:bg-violet-300/25 dark:text-violet-50 dark:ring-violet-300/30"
                  : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-700"
              }`}
            >
              <span aria-hidden="true">{n.icone}</span>
              {n.nome}
            </button>
          );
        })}
      </div>

      <div id="painel-nicho" role="tabpanel" aria-labelledby={`aba-${nicho.parametro}`} className="mt-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold text-violet-700 dark:text-violet-300">{nicho.publico}</p>
          <p className="mt-2 text-lg text-slate-600 dark:text-slate-300">{nicho.resumo}</p>
        </div>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {nicho.recursos.map((r) => (
            <li key={r.titulo} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-800">
              <span className="text-2xl" aria-hidden="true">
                {r.icone}
              </span>
              <div className="min-w-0">
                <h3 className="text-base font-semibold">{r.titulo}</h3>
                <p className="mt-1 text-base leading-relaxed text-slate-600 dark:text-slate-300">{r.texto}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-8 flex flex-col items-center gap-2">
          <Link href={linkDeCadastro(nicho.perfil)} className={`${botaoPrimario} h-12 w-full justify-center px-6 text-base sm:w-auto`}>
            Começar o teste grátis
          </Link>
          <p className="text-xs text-slate-500 dark:text-slate-400">No cadastro, esse tipo já vem marcado.</p>
        </div>
      </div>
    </div>
  );
}
