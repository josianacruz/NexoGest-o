"use client";

import { useCallback, useEffect, useState } from "react";
import { useEmpresa } from "../EmpresaContext";
import { vendaLiberada, type EstadoDoCaixa } from "../../../lib/caixa";
import { temCaixa } from "../../../lib/modulos";

// Quando um caixa abre ou fecha em qualquer parte da tela, as outras partes se atualizam.
export const EVENTO_CAIXA = "nexo:caixa";
export const avisarMudancaNoCaixa = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO_CAIXA));
};

// Estado do caixa da empresa em uso: aberto ou fechado, e se a venda está liberada.
export function useCaixa() {
  const { empresa, api } = useEmpresa();
  const usa = !!empresa && temCaixa(empresa.modulos);
  const [estado, setEstado] = useState<EstadoDoCaixa | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!usa) return;
    let vivo = true;
    const buscar = () =>
      api("/caixa")
        .then((r) => (r.ok ? r.json() : null))
        .then((e: EstadoDoCaixa | null) => {
          if (vivo && e) setEstado(e);
        })
        .catch(() => {
          /* sem rede: mantém o que já tinha (a API confere de novo na hora de vender) */
        })
        .finally(() => {
          if (vivo) setCarregando(false);
        });
    buscar();
    window.addEventListener(EVENTO_CAIXA, buscar);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_CAIXA, buscar);
    };
  }, [api, usa, empresa?.id]);

  const recarregar = useCallback(() => avisarMudancaNoCaixa(), []);

  return { estado, carregando: usa && carregando, recarregar, liberado: !usa || vendaLiberada(estado) };
}
