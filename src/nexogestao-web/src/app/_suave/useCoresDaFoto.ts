"use client";

import { useEffect, useState } from "react";
import { coresDosPixels } from "../../lib/storyProduto";

export type CoresDaFoto = { escura: string | null; viva: string | null };

const SEM_COR: CoresDaFoto = { escura: null, viva: null };

// Lê a foto num quadradinho de 48 x 48 e tira dela a cor escura que mais aparece e a mais viva
// (tudo no celular, nada vai ao servidor). Sem foto ou com erro, devolve sem cor (a arte usa a paleta padrão).
export function useCoresDaFoto(foto: string | null): CoresDaFoto {
  const [cores, setCores] = useState<CoresDaFoto>(SEM_COR);
  useEffect(() => {
    if (!foto) {
      setCores(SEM_COR);
      return;
    }
    let vivo = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const lado = 48;
        const tela = document.createElement("canvas");
        tela.width = lado;
        tela.height = lado;
        const ctx = tela.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, lado, lado);
        const lidas = coresDosPixels(ctx.getImageData(0, 0, lado, lado).data);
        if (vivo) setCores(lidas);
      } catch {
        if (vivo) setCores(SEM_COR);
      }
    };
    img.onerror = () => {
      if (vivo) setCores(SEM_COR);
    };
    img.src = foto;
    return () => {
      vivo = false;
    };
  }, [foto]);
  return cores;
}
