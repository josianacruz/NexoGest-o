"use client";

import { useState } from "react";
import CardapioDeComidas from "../../_suave/cardapio/CardapioDeComidas";
import CardapioDeServicos from "../../_suave/cardapio/CardapioDeServicos";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { SUAVE } from "../../_suave/tokens";

// Aba Cardápio do salão: os serviços e as comidas e bebidas num lugar só, cada um com a sua arte para mandar.
export default function CardapioPage() {
  const { empresa } = useEmpresa();
  const temComidas = empresa?.tipoNegocio === "Beleza";
  const [aba, setAba] = useState<"servicos" | "comidas">("servicos");

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-bold tracking-tight">Cardápio</h1>
      <p className={`mb-4 text-sm ${SUAVE.textoSuave}`}>Seus preços prontos para mandar às clientes.</p>
      {temComidas && (
        <div data-ajuda="cardapio-abas" className="mb-5 flex gap-2" role="tablist" aria-label="Cardápio">
          <button type="button" role="tab" aria-selected={aba === "servicos"} onClick={() => setAba("servicos")} className={aba === "servicos" ? SUAVE.chipAtivo : SUAVE.chip}>
            ✂️ Serviços
          </button>
          <button type="button" role="tab" aria-selected={aba === "comidas"} onClick={() => setAba("comidas")} className={aba === "comidas" ? SUAVE.chipAtivo : SUAVE.chip}>
            🥤 Comidas e bebidas
          </button>
        </div>
      )}
      {temComidas && aba === "comidas" ? <CardapioDeComidas /> : <CardapioDeServicos />}
    </main>
  );
}
