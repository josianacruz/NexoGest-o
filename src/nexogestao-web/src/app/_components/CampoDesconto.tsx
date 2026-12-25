"use client";

import { reais } from "../../lib/dinheiro";
import { inputStyle, labelStyle, botaoPrimario, botaoSecundario } from "./ui";
import type { TipoDesconto } from "../../lib/desconto";

// Desconto no total, igual ao da Nova venda: em R$, em % ou "Valor final" (a dona digita quanto vai cobrar
// e o sistema calcula o desconto). Quem usa guarda o texto e o tipo e calcula com calcularDescontoNoTotal.
export default function CampoDesconto({
  id,
  texto,
  tipo,
  erro,
  desconto,
  aoMudarTexto,
  aoMudarTipo,
  classeBotao = botaoSecundario,
  classeBotaoAtivo = botaoPrimario,
}: {
  id: string;
  texto: string;
  tipo: TipoDesconto;
  erro: string | null;
  desconto: number;
  aoMudarTexto: (t: string) => void;
  aoMudarTipo: (t: TipoDesconto) => void;
  classeBotao?: string;
  classeBotaoAtivo?: string;
}) {
  const opcoes: { t: TipoDesconto; rotulo: string }[] = [
    { t: "R$", rotulo: "R$" },
    { t: "%", rotulo: "%" },
    { t: "final", rotulo: "Valor final" },
  ];
  return (
    <div className="flex flex-col gap-1">
      <label className={labelStyle} htmlFor={id}>
        {tipo === "final" ? "Valor que vai cobrar" : "Desconto (opcional)"}
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={id}
          inputMode="decimal"
          placeholder={tipo === "%" ? "Ex.: 10" : tipo === "final" ? "Ex.: 25,00" : "Ex.: 5,00"}
          value={texto}
          onChange={(e) => aoMudarTexto(e.target.value)}
          aria-invalid={!!erro}
          aria-describedby={`${id}-ajuda`}
          className={`${inputStyle} w-28`}
        />
        {opcoes.map(({ t, rotulo }) => (
          <button
            key={t}
            type="button"
            aria-pressed={tipo === t}
            onClick={() => {
              if (t !== tipo) aoMudarTexto("");
              aoMudarTipo(t);
            }}
            className={tipo === t ? classeBotaoAtivo : classeBotao}
          >
            {rotulo}
          </button>
        ))}
      </div>
      <p id={`${id}-ajuda`} className={`text-xs ${erro ? "text-red-600" : "text-black/50 dark:text-white/50"}`}>
        {erro ??
          (desconto > 0
            ? `Desconto: − ${reais(desconto)}`
            : tipo === "final"
              ? "Digite quanto vai cobrar. O sistema calcula o desconto sozinho."
              : "Ou toque em Valor final para digitar quanto vai cobrar.")}
      </p>
    </div>
  );
}
