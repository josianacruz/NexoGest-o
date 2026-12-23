"use client";

import { forwardRef } from "react";
import { familiaCorpo, familiaScript, familiaTitulo, fonteCorpo, fonteScript, fonteTitulo } from "../../lib/chic";
import { MARGEM_SEGURA_STORY, ladoDaFotoNoStory, precoBr, tamanhoDoNomePromo, textoDaOferta, type Oferta, type PaletaPromocao } from "../../lib/storyProduto";

export interface DadosArtePromocao {
  formato: "quadrado" | "story";
  nome: string;
  descricao?: string;
  ehCombo?: boolean;
  frase?: string;
  precoDe?: number | null; // preço normal (riscado), quando é maior que o da promoção
  precoPor: number | null;
  ofertas: Oferta[]; // "2 por R$ 25"
  foto: string | null;
  paleta: PaletaPromocao;
}

// Arte de promoção: post quadrado (360 x 360, sai 1080 x 1080) ou Story/Status (360 x 640, sai 1080 x 1920).
// Cores vivas tiradas da foto, chamada em letra cursiva, selo de desconto e as ofertas do tipo "2 por R$ 25".
const ArtePromocao = forwardRef<HTMLDivElement, { d: DadosArtePromocao }>(function ArtePromocao({ d }, ref) {
  const p = d.paleta;
  const story = d.formato === "story";
  const desconto = d.precoDe && d.precoPor != null && d.precoDe > d.precoPor ? Math.round((1 - d.precoPor / d.precoDe) * 100) : null;
  const lado = story ? ladoDaFotoNoStory({ nome: d.nome || "Nome do produto", descricao: d.descricao, ofertas: d.ofertas.length }) : 150;

  const textoDaFaixa = d.frase?.trim() || (story ? "Promoção" : "");
  const faixa = textoDaFaixa ? (
    <div
      style={{
        fontFamily: familiaScript,
        fontWeight: 700,
        fontSize: story ? 30 : 22,
        lineHeight: 1,
        background: p.faixa,
        color: p.textoNaFaixa,
        padding: story ? "8px 20px 10px" : "6px 14px 8px",
        borderRadius: 14,
        transform: "rotate(-4deg)",
        boxShadow: "0 6px 16px rgba(0,0,0,0.25)",
        whiteSpace: "nowrap",
      }}
    >
      {textoDaFaixa}
    </div>
  ) : null;

  const selo = desconto ? (
    <div
      style={{
        width: story ? 74 : 58,
        height: story ? 74 : 58,
        borderRadius: 999,
        background: p.faixa,
        color: p.textoNaFaixa,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 800,
        lineHeight: 1,
        boxShadow: "0 6px 16px rgba(0,0,0,0.3)",
        transform: "rotate(10deg)",
      }}
    >
      <span style={{ fontSize: story ? 22 : 17 }}>-{desconto}%</span>
      <span style={{ fontSize: story ? 11 : 9, letterSpacing: "0.12em", marginTop: 2 }}>OFF</span>
    </div>
  ) : null;

  const foto = (
    <div
      style={{
        width: lado,
        height: lado,
        flexShrink: 0,
        borderRadius: story ? 30 : 22,
        overflow: "hidden",
        border: "4px solid rgba(255,255,255,0.92)",
        boxShadow: "0 16px 40px rgba(0,0,0,0.35)",
        background: `linear-gradient(160deg, ${p.preco}55, ${p.fundoEscuro})`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {d.foto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={d.foto} alt="" data-foto-desenhada data-raio={story ? 26 : 18} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <span style={{ fontSize: story ? 90 : 56 }}>{d.ehCombo ? "🎁" : "🛍️"}</span>
      )}
    </div>
  );

  const nome = (
    <div
      style={{
        fontFamily: familiaTitulo,
        fontWeight: 600,
        fontSize: tamanhoDoNomePromo(d.nome || "Nome do produto", d.formato),
        // Sem corte: no iPhone, a imagem salva cortava a parte de baixo das letras.
        lineHeight: 1.2,
        paddingBottom: 2,
        overflowWrap: "anywhere",
      }}
    >
      {d.nome || "Nome do produto"}
    </div>
  );

  const descricao = d.descricao?.trim() ? (
    <div style={{ fontSize: story ? 15 : 12, lineHeight: 1.3, color: p.textoSuave, overflowWrap: "anywhere" }}>
      {d.ehCombo ? "🎁 " : ""}
      {d.descricao.trim()}
    </div>
  ) : null;

  const preco = (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", justifyContent: story ? "center" : "flex-start" }}>
      {desconto && d.precoDe ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: story ? "center" : "flex-start", lineHeight: 1.1 }}>
          {/* Preço antigo riscado, mas bem legível: na cor do texto, com o risco na cor do selo. */}
          <span
            style={{
              fontSize: story ? 17 : 13,
              fontWeight: 600,
              color: p.texto,
              textDecoration: "line-through",
              textDecorationColor: p.faixa,
              textDecorationThickness: 2,
              whiteSpace: "nowrap",
            }}
          >
            de {precoBr(d.precoDe)}
          </span>
          <span style={{ fontSize: story ? 15 : 12, fontWeight: 700, color: p.texto }}>por</span>
        </div>
      ) : null}
      <div
        style={{
          background: p.preco,
          color: p.textoNoPreco,
          fontWeight: 800,
          fontSize: story ? 38 : 28,
          lineHeight: 1,
          padding: story ? "12px 22px" : "9px 16px",
          borderRadius: 999,
          boxShadow: "0 10px 26px rgba(0,0,0,0.28)",
          whiteSpace: "nowrap",
        }}
      >
        {d.precoPor != null ? precoBr(d.precoPor) : "R$ --,--"}
      </div>
    </div>
  );

  // Story: o preço vem num "cupom" amarelo, com cara de promoção: de/por em cima e o valor grande embaixo.
  const cupom = (
    <div
      style={{
        position: "relative",
        background: p.faixa,
        color: p.textoNaFaixa,
        borderRadius: 22,
        padding: 6,
        transform: "rotate(-2deg)",
        boxShadow: "0 14px 30px rgba(0,0,0,0.35)",
      }}
    >
      <div style={{ border: "2px dashed rgba(0,0,0,0.28)", borderRadius: 17, padding: "6px 22px 8px", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 6, fontSize: 15, fontWeight: 700, lineHeight: 1.2 }}>
          {desconto && d.precoDe ? (
            <span style={{ textDecoration: "line-through", textDecorationThickness: 2, opacity: 0.85, whiteSpace: "nowrap" }}>de {precoBr(d.precoDe)}</span>
          ) : null}
          <span style={{ textTransform: "uppercase", letterSpacing: "0.08em", fontSize: 13 }}>por apenas</span>
        </div>
        <div style={{ fontSize: 42, fontWeight: 800, lineHeight: 1.05, whiteSpace: "nowrap" }}>{d.precoPor != null ? precoBr(d.precoPor) : "R$ --,--"}</div>
      </div>
    </div>
  );

  // Brilhos (losangos) espalhados em volta da foto, só no Story.
  const brilho = (top: number, left: number, tam: number) => (
    <div
      key={`${top}-${left}`}
      aria-hidden="true"
      style={{ position: "absolute", top, left, width: tam, height: tam, background: p.faixa, transform: "rotate(45deg)", borderRadius: 2, opacity: 0.9 }}
    />
  );

  const ofertas = d.ofertas.length ? (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: story ? "center" : "flex-start" }}>
      {d.ofertas.map((o) => (
        <span
          key={o.quantidade}
          style={{
            fontSize: story ? 14 : 12,
            fontWeight: 700,
            padding: story ? "6px 12px" : "5px 10px",
            borderRadius: 999,
            border: `2px solid ${p.faixa}`,
            color: p.texto,
            background: "rgba(255,255,255,0.12)",
            whiteSpace: "nowrap",
          }}
        >
          Leve {textoDaOferta(o)}
        </span>
      ))}
    </div>
  ) : null;

  const fundo = story
    ? `radial-gradient(70% 40% at 50% 36%, rgba(255,255,255,0.22) 0%, transparent 70%), repeating-linear-gradient(135deg, rgba(255,255,255,0.045) 0 14px, transparent 14px 28px), linear-gradient(165deg, ${p.fundo} 0%, ${p.fundoEscuro} 100%)`
    : `radial-gradient(80% 50% at 50% 28%, rgba(255,255,255,0.18) 0%, transparent 70%), linear-gradient(165deg, ${p.fundo} 0%, ${p.fundoEscuro} 100%)`;

  return (
    <div
      ref={ref}
      data-arte
      className={`${fonteTitulo.variable} ${fonteCorpo.variable} ${fonteScript.variable}`}
      style={{ width: 360, height: story ? 640 : 360, position: "relative", overflow: "hidden", fontFamily: familiaCorpo, color: p.texto, background: fundo }}
    >
      {story ? (
        // Em cima e embaixo ficam os botões do Instagram e do WhatsApp: o conteúdo mora só no miolo.
        <div
          style={{
            height: "100%",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            padding: `${MARGEM_SEGURA_STORY.topo}px 26px ${MARGEM_SEGURA_STORY.base}px`,
          }}
        >
          {faixa && <div style={{ display: "flex", alignItems: "center", paddingBottom: 2 }}>{faixa}</div>}
          <div style={{ position: "relative", marginTop: 14 }}>
            {brilho(10, -26, 9)}
            {brilho(lado * 0.55, -18, 6)}
            {brilho(lado - 8, lado + 14, 8)}
            {brilho(lado * 0.3, lado + 20, 6)}
            {foto}
            {selo && (
              <div data-por-cima-da-foto style={{ position: "absolute", top: -22, right: -28, padding: 6 }}>
                {selo}
              </div>
            )}
          </div>
          <div style={{ marginTop: 10 }}>{nome}</div>
          {descricao && <div style={{ marginTop: 4, maxWidth: 296 }}>{descricao}</div>}
          <div style={{ marginTop: 14 }}>{cupom}</div>
          {ofertas && <div style={{ marginTop: 12 }}>{ofertas}</div>}
          <div style={{ marginTop: 14, fontSize: 13.5, fontWeight: 600, color: p.texto, border: `1.5px solid ${p.faixa}`, borderRadius: 999, padding: "6px 14px" }}>
            Toque no link e garanta o seu{"\u00a0"}↓
          </div>
        </div>
      ) : (
        <div style={{ height: "100%", display: "flex", flexDirection: "column", padding: 22, gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 44 }}>
            {faixa ?? <span />}
          </div>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flex: 1, minHeight: 0 }}>
            <div style={{ position: "relative" }}>
              {foto}
              {selo && (
                <div data-por-cima-da-foto style={{ position: "absolute", top: -20, right: -22, padding: 6 }}>
                  {selo}
                </div>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
              {nome}
              {descricao}
            </div>
          </div>
          {preco}
          {ofertas}
        </div>
      )}
    </div>
  );
});

export default ArtePromocao;
