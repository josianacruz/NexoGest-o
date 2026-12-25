"use client";
import { useState } from "react";

// X para fechar qualquer tela pública aberta por link (cardápio, agendamento, pedido, acompanhamento).
// No iPhone o navegador não deixa a página fechar a própria aba, então o toque mostra
// uma tela final limpa ("Pode fechar") em vez de parecer que nada aconteceu.
export default function BotaoFechar() {
  const [fechado, setFechado] = useState(false);
  function fechar() {
    setFechado(true);
    window.close();
  }
  if (fechado) {
    return (
      <div role="status" style={{ position: "fixed", inset: 0, zIndex: 70, background: "#faf7f2", color: "#333", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: 24, textAlign: "center" }}>
        <div style={{ fontSize: 44, lineHeight: 1 }}>✓</div>
        <div style={{ fontSize: 26, fontWeight: 700 }}>Pode fechar</div>
        <div style={{ fontSize: 16, maxWidth: 320 }}>Feche esta aba no navegador para sair.</div>
        <button type="button" onClick={() => setFechado(false)}
          style={{ marginTop: 8, minHeight: 48, padding: "12px 28px", borderRadius: 999, border: "1px solid rgba(0,0,0,.18)", background: "#fff", color: "#333", fontSize: 16, cursor: "pointer" }}>
          Voltar
        </button>
      </div>
    );
  }
  return (
    <button type="button" aria-label="Fechar" onClick={fechar}
      style={{ position: "fixed", top: "max(12px, env(safe-area-inset-top))", right: 12, zIndex: 60, width: 44, height: 44, borderRadius: 999, border: "1px solid rgba(0,0,0,.12)", background: "rgba(255,255,255,.92)", color: "#333", fontSize: 22, lineHeight: 1, boxShadow: "0 2px 10px rgba(0,0,0,.12)", cursor: "pointer" }}>
      ×
    </button>
  );
}
