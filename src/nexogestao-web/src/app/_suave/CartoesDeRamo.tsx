"use client";

import { TIPOS_DE_NEGOCIO, type TipoDeNegocio } from "../../lib/tiposDeNegocio";
import { SUAVE } from "./tokens";

// Os cartões "O que você faz no seu negócio?", iguais no cadastro, no primeiro acesso e em Configurações.
export function CartoesDeRamo({ escolhido, aoEscolher, desligado = false }: { escolhido: string | null | undefined; aoEscolher: (t: TipoDeNegocio) => void; desligado?: boolean }) {
  return (
    <div role="radiogroup" aria-label="O que você faz no seu negócio" className="grid gap-2">
      {TIPOS_DE_NEGOCIO.map((t) => {
        const ativo = escolhido === t.perfil;
        return (
          <button
            key={t.perfil}
            type="button"
            role="radio"
            aria-checked={ativo}
            disabled={desligado}
            onClick={() => aoEscolher(t)}
            className={`flex min-h-16 items-center gap-3 rounded-2xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${ativo ? "border-violet-300 bg-violet-100 ring-2 ring-violet-300 dark:border-violet-300/40 dark:bg-violet-300/20" : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:hover:bg-slate-700"}`}
          >
            <span className="text-3xl" aria-hidden="true">
              {t.icone}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{t.acao}</span>
              <span className={`block text-xs ${SUAVE.textoSuave}`}>{t.exemplos}</span>
              {ativo && <span className={`mt-1 block text-xs ${SUAVE.textoFraco}`}>Vai mostrar: {t.mostra}.</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
