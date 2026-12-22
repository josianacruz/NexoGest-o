"use client";

import { useEffect, useState } from "react";
import type { PixDaLoja } from "../../../lib/pix";
import { useEmpresa } from "../EmpresaContext";

// A chave Pix da loja é lida uma vez por empresa e guardada enquanto o app está aberto:
// abrir várias telas de pagamento não vai ao servidor de novo. Quem salva a chave chama esquecerPixDaLoja().
const lidos = new Map<number, Promise<PixDaLoja | null>>();
const OUVINTE = "nexo:pix-da-loja";

export function esquecerPixDaLoja(empresaId: number) {
  lidos.delete(empresaId);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(OUVINTE));
}

// undefined = carregando; null = não deu para ler (sem rede); { temPix: false } = a loja não cadastrou.
export function usePixDaLoja(): PixDaLoja | null | undefined {
  const { empresa, api } = useEmpresa();
  const [pix, setPix] = useState<PixDaLoja | null | undefined>(undefined);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    const mudou = () => setVersao((v) => v + 1);
    window.addEventListener(OUVINTE, mudou);
    return () => window.removeEventListener(OUVINTE, mudou);
  }, []);

  useEffect(() => {
    if (!empresa) return;
    let vivo = true;
    let leitura = lidos.get(empresa.id);
    if (!leitura) {
      leitura = api("/pix")
        .then((r) => (r.ok ? (r.json() as Promise<PixDaLoja>) : null))
        .catch(() => null);
      lidos.set(empresa.id, leitura);
      // Se falhou (sem rede), tenta de novo na próxima vez que uma tela pedir.
      const id = empresa.id;
      leitura.then((p) => p === null && lidos.delete(id));
    }
    leitura.then((p) => vivo && setPix(p));
    return () => {
      vivo = false;
    };
  }, [empresa?.id, versao]);

  return pix;
}
