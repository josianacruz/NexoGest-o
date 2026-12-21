"use client";

import { digitarDinheiro, textoDeDinheiro } from "../../../lib/caixa";
import { SUAVE } from "../tokens";

// Campo de valor em reais: o teclado numérico do celular abre sozinho e a vírgula se ajusta enquanto digita.
export default function CampoDinheiro({ id, rotulo, valor, aoMudar, autoFocus, ajuda }: { id: string; rotulo: string; valor: number; aoMudar: (v: number) => void; autoFocus?: boolean; ajuda?: string }) {
  return (
    <div data-ajuda={ajuda}>
      <label htmlFor={id} className={SUAVE.rotulo}>
        {rotulo}
      </label>
      <div className="relative">
        <span className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base font-semibold ${SUAVE.textoFraco}`}>R$</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          autoFocus={autoFocus}
          className={`${SUAVE.campo} w-full !pl-12 text-lg font-semibold`}
          value={textoDeDinheiro(valor)}
          onChange={(e) => aoMudar(digitarDinheiro(e.target.value).valor)}
        />
      </div>
    </div>
  );
}
