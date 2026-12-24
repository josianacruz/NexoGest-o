"use client";
import { useState } from "react";

// X para fechar qualquer tela pública aberta por link (cardápio, agendamento, pedido, acompanhamento).
export default function BotaoFechar() {
  const [aviso, setAviso] = useState(false);
  function fechar() {
    window.close();
    setTimeout(() => {
      if (window.history.length > 1) window.history.back();
      else setAviso(true);
    }, 150);
  }
  return (
    <>
      <button type="button" aria-label="Fechar" onClick={fechar}
        style={{ position: "fixed", top: "max(12px, env(safe-area-inset-top))", right: 12, zIndex: 60, width: 44, height: 44, borderRadius: 999, border: "1px solid rgba(0,0,0,.12)", background: "rgba(255,255,255,.92)", color: "#333", fontSize: 22, lineHeight: 1, boxShadow: "0 2px 10px rgba(0,0,0,.12)", cursor: "pointer" }}>
        ×
      </button>
      {aviso && (
        <div role="status" style={{ position: "fixed", left: 16, right: 16, bottom: 16, zIndex: 60, background: "#333", color: "#fff", borderRadius: 14, padding: "12px 16px", textAlign: "center", fontSize: 15 }}>
          Pode fechar esta aba no X do navegador.
        </div>
      )}
    </>
  );
}
