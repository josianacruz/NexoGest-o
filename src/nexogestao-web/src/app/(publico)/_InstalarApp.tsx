"use client";

import { useEffect, useState } from "react";
import { A as E } from "./_estiloCardapio";

// O evento que o Android (Chrome) manda quando o site pode ser instalado como app.
interface PedidoDeInstalar extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const CHAVE_FECHOU = "nexo_app_loja_fechou";

// "Instalar o app da loja": no Android, um toque instala; no iPhone, mostra como pôr na tela de início.
// Só aparece no link com o nome da loja (que tem o manifesto) e quando o site ainda não está instalado.
export default function InstalarApp({ nomeLoja, cor, textoNaCor }: { nomeLoja: string; cor: string; textoNaCor: string }) {
  const [pedido, setPedido] = useState<PedidoDeInstalar | null>(null);
  const [iphone, setIphone] = useState(false);
  const [mostrarComo, setMostrarComo] = useState(false);
  const [escondido, setEscondido] = useState(true);

  useEffect(() => {
    const instalado = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    let fechou = false;
    try {
      fechou = localStorage.getItem(CHAVE_FECHOU) === "1";
    } catch {
      /* sem armazenamento */
    }
    if (instalado || fechou) return;
    const ua = navigator.userAgent;
    setIphone(/iPhone|iPad|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua));
    setEscondido(false);
    const guardar = (e: Event) => {
      e.preventDefault();
      setPedido(e as PedidoDeInstalar);
    };
    const instalou = () => setEscondido(true);
    window.addEventListener("beforeinstallprompt", guardar);
    window.addEventListener("appinstalled", instalou);
    return () => {
      window.removeEventListener("beforeinstallprompt", guardar);
      window.removeEventListener("appinstalled", instalou);
    };
  }, []);

  if (escondido || (!pedido && !iphone)) return null;

  function fechar() {
    setEscondido(true);
    try {
      localStorage.setItem(CHAVE_FECHOU, "1");
    } catch {
      /* sem armazenamento */
    }
  }

  async function instalar() {
    if (pedido) {
      await pedido.prompt();
      const escolha = await pedido.userChoice.catch(() => null);
      if (escolha?.outcome === "accepted") setEscondido(true);
      setPedido(null);
      return;
    }
    setMostrarComo(true);
  }

  return (
    <div className={`${E.cartao} mt-3 space-y-2 p-3`} role="region" aria-label="Instalar o app da loja">
      <div className="flex items-center gap-3">
        <span className="text-2xl" aria-hidden>📲</span>
        <p className={`min-w-0 flex-1 text-sm ${E.texto}`}>
          Ponha a <strong>{nomeLoja}</strong> na tela do celular e peça com um toque.
        </p>
        <button type="button" aria-label="Fechar" className={`h-9 w-9 shrink-0 rounded-full ${E.suave}`} onClick={fechar}>
          ✕
        </button>
      </div>
      {mostrarComo ? (
        <p className={`text-sm ${E.texto}`}>
          No Safari, toque em <strong>Compartilhar</strong> (o quadrado com a seta para cima) e depois em <strong>Adicionar à Tela de Início</strong>.
        </p>
      ) : (
        <button type="button" className="min-h-11 w-full rounded-full px-5 font-semibold" style={{ backgroundColor: cor, color: textoNaCor }} onClick={instalar}>
          Instalar o app
        </button>
      )}
    </div>
  );
}
