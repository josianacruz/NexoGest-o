import { ImageResponse } from "next/og";

// Ícone do "app" da loja: a inicial da loja na cor do cardápio (os dois vêm no endereço, já conferidos aqui).
export function GET(req: Request) {
  const u = new URL(req.url);
  const tam = u.searchParams.get("t") === "512" ? 512 : 192;
  const cor = /^[0-9a-fA-F]{6}$/.test(u.searchParams.get("c") ?? "") ? `#${u.searchParams.get("c")}` : "#111827";
  const letra = (u.searchParams.get("l") ?? "").match(/^[A-Z0-9]$/) ? u.searchParams.get("l")! : "N";
  // Texto branco ou preto, o que aparecer melhor na cor.
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  const claro = 0.299 * r + 0.587 * g + 0.114 * b > 160;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: cor,
          color: claro ? "#111827" : "#ffffff",
          fontSize: Math.round(tam * 0.55),
          fontWeight: 800,
          fontFamily: "sans-serif",
        }}
      >
        {letra}
      </div>
    ),
    { width: tam, height: tam, headers: { "Cache-Control": "public, max-age=86400" } }
  );
}
