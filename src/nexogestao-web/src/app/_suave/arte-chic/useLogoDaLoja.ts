"use client";

import { useEffect, useState } from "react";
import { chaveDoLogo, lerIdDoLogo } from "../../../lib/logoDaLoja";
import { useEmpresa } from "../EmpresaContext";
import type { MidiaResumo } from "../BibliotecaRapida";
import { fotoDaBiblioteca } from "./comum";

// Logo da loja num lugar só: a mesma em todas as artes (Cardápio, Promoção).
export function useLogoDaLoja() {
  const { empresa, api } = useEmpresa();
  const [logo, setLogo] = useState<{ id: number; url: string } | null>(null);

  useEffect(() => {
    if (!empresa) return;
    let id: number | null = null;
    try {
      id = lerIdDoLogo(localStorage.getItem(chaveDoLogo(empresa.id)));
    } catch {
      /* sem armazenamento */
    }
    if (!id) return;
    let vivo = true;
    fotoDaBiblioteca(api, { id } as MidiaResumo)
      .then((url) => vivo && setLogo({ id: id!, url }))
      .catch(() => {
        // A foto foi apagada da biblioteca: esquece.
        try {
          localStorage.removeItem(chaveDoLogo(empresa.id));
        } catch {
          /* ignora */
        }
      });
    return () => {
      vivo = false;
    };
  }, [empresa?.id]);

  function guardar(id: number | null) {
    if (!empresa) return;
    try {
      if (id) localStorage.setItem(chaveDoLogo(empresa.id), String(id));
      else localStorage.removeItem(chaveDoLogo(empresa.id));
    } catch {
      /* sem armazenamento: vale só nesta tela */
    }
  }

  // Toque na foto escolhida tira a logo; em outra, troca.
  async function escolher(m: MidiaResumo, dataUrl?: string) {
    if (logo?.id === m.id) {
      setLogo(null);
      guardar(null);
      return;
    }
    const url = await fotoDaBiblioteca(api, m, dataUrl);
    setLogo({ id: m.id, url });
    guardar(m.id);
  }

  return { logo, escolher };
}
