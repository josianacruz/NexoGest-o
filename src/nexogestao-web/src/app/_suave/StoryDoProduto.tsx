"use client";

import { forwardRef, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { artePng, baixarPng, compartilharImagem, podeCompartilharImagem, salvarImagem } from "../../lib/exportarArte";
import { familiaCorpo, familiaTitulo, fonteCorpo, fonteTitulo } from "../../lib/chic";
import {
  FRASE_DO_STORY,
  MARGEM_SEGURA_STORY,
  ladoDaFotoDoProduto,
  linkDoWhatsApp,
  mensagemDoProduto,
  paletaDoStory,
  precoBr,
  precosDaArte,
  type PrecoDaArte,
  tamanhoDoNome,
  type PaletaStory,
} from "../../lib/storyProduto";
import { PreviewEscalado } from "../_comum/PreviewEscalado";
import { SUAVE } from "./tokens";
import { useCoresDaFoto } from "./useCoresDaFoto";

export interface DadosArteProduto {
  nome: string;
  preco: number;
  // Preço por quantidade ("1 por R$ 15 · 2 por R$ 25"). Vazio ou só 1 unidade: mostra o preço normal.
  precos?: PrecoDaArte[];
  // Combo: o que vem dentro ("Saquinho + Jesus + Folha").
  detalhe?: string;
  foto: string | null;
  paleta: PaletaStory;
}

// Story do produto em 360 x 640 (9:16), exportado em 1080 x 1920. Sem o nome da loja: só o produto, o preço e a chamada.
// Embaixo fica um espaço livre para o adesivo de link do Instagram.
export const ArteStoryProduto = forwardRef<HTMLDivElement, { d: DadosArteProduto }>(function ArteStoryProduto({ d }, ref) {
  const p = d.paleta;
  const lista = d.precos && (d.precos.length > 1 || d.precos[0]?.quantidade > 1) ? d.precos : null;
  const lado = ladoDaFotoDoProduto({ nome: d.nome, detalhe: d.detalhe, linhasDePreco: lista ? Math.ceil(lista.length / 2) + 1 : 1 });
  return (
    <div
      ref={ref}
      data-arte
      className={`${fonteTitulo.variable} ${fonteCorpo.variable}`}
      style={{
        width: 360,
        height: 640,
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        // Em cima e embaixo ficam os botões do Instagram e do WhatsApp: o conteúdo mora só no miolo.
        padding: `${MARGEM_SEGURA_STORY.topo}px 28px ${MARGEM_SEGURA_STORY.base}px`,
        boxSizing: "border-box",
        justifyContent: "center",
        fontFamily: familiaCorpo,
        color: p.texto,
        background: `radial-gradient(90% 45% at 50% 30%, ${p.destaque}40 0%, transparent 70%), linear-gradient(170deg, ${p.fundo} 0%, ${p.fundoEscuro} 100%)`,
      }}
    >
      <div
        style={{
          fontSize: 11,
          letterSpacing: "0.22em",
          textTransform: "uppercase",
          fontWeight: 600,
          color: p.destaque,
          border: `1px solid ${p.destaque}99`,
          borderRadius: 999,
          padding: "6px 14px",
        }}
      >
        Disponível agora
      </div>

      <div
        style={{
          marginTop: 14,
          width: lado,
          height: lado,
          borderRadius: 30,
          overflow: "hidden",
          flexShrink: 0,
          border: "3px solid rgba(255,255,255,0.85)",
          boxShadow: `0 18px 50px ${p.destaque}55, 0 6px 18px rgba(0,0,0,0.35)`,
          background: `linear-gradient(160deg, ${p.destaque}66, ${p.fundo})`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {d.foto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={d.foto} alt="" data-foto-desenhada data-raio={27} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <span style={{ fontSize: 84 }}>💎</span>
        )}
      </div>

      <div
        style={{
          marginTop: 14,
          fontFamily: familiaTitulo,
          fontWeight: 600,
          fontSize: tamanhoDoNome(d.nome),
          // Altura de linha folgada e sem corte: no iPhone, a imagem salva cortava a parte de baixo das letras.
          lineHeight: 1.25,
          paddingBottom: 2,
          overflowWrap: "anywhere",
        }}
      >
        {d.nome}
      </div>
      {d.detalhe && <div style={{ marginTop: 2, fontSize: 13.5, lineHeight: 1.3, color: p.textoSuave, maxWidth: 296 }}>{d.detalhe}</div>}

      {(() => {
        const pilula = (texto: string, chave: string | number, pequena: boolean) => (
          <div
            key={chave}
            style={{
              background: p.destaque,
              color: p.textoNoDestaque,
              fontWeight: 700,
              fontSize: pequena ? 16 : 26,
              lineHeight: 1,
              padding: pequena ? "9px 12px" : "11px 24px",
              borderRadius: 999,
              whiteSpace: "nowrap",
              boxShadow: `0 8px 24px ${p.destaque}55`,
            }}
          >
            {texto}
          </div>
        );
        if (!lista) return <div style={{ marginTop: 12 }}>{pilula(precoBr(d.preco), "preco", false)}</div>;
        // Os preços lado a lado (quebrando linha só se não couber), para a arte não ficar comprida.
        return (
          <div style={{ marginTop: 12, width: "100%", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 8 }}>
            {lista.map((f) => pilula(`${f.quantidade} por ${precoBr(f.preco)}`, f.quantidade, true))}
          </div>
        );
      })()}

      <div style={{ marginTop: 12, fontSize: 14, lineHeight: 1.3, color: p.textoSuave, maxWidth: 304 }}>{FRASE_DO_STORY}{"\u00a0↓"}</div>
      {/* daqui para baixo fica livre para o adesivo de link */}
    </div>
  );
});

// Tela de compartilhar o produto: prévia, foto, e os botões de Story/Status, WhatsApp, baixar e copiar link.
export default function StoryDoProduto({
  nome,
  preco,
  faixas,
  detalhe,
  foto,
  link,
  preparandoLink,
  linkAtivo,
  escolherFoto,
  aoAlternarLink,
}: {
  nome: string;
  preco: number;
  faixas?: PrecoDaArte[];
  detalhe?: string;
  foto: string | null;
  link: string | null;
  preparandoLink: boolean;
  linkAtivo: boolean;
  escolherFoto: ReactNode;
  aoAlternarLink: () => void;
}) {
  const cores = useCoresDaFoto(foto);
  const paleta = useMemo(() => paletaDoStory(cores), [cores]);
  const arteRef = useRef<HTMLDivElement>(null);
  const [imagem, setImagem] = useState<Blob | null>(null);
  const [gerando, setGerando] = useState(false);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const nomeArquivo = `story-${nome.trim().replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "produto"}.png`;
  // Com preço por quantidade, a dona escolhe se a arte mostra todos os preços ou só um.
  const [qualPreco, setQualPreco] = useState<"todos" | number>("todos");
  const temFaixas = (faixas ?? []).some((f) => f.quantidade >= 2);
  const precos = temFaixas ? precosDaArte(preco, faixas, qualPreco) : undefined;
  const chavePrecos = precos ? precos.map((f) => `${f.quantidade}:${f.preco}`).join("|") : "";
  const mensagem = link ? mensagemDoProduto(nome, preco, link, precos) : "";

  useEffect(() => {
    setPodeCompartilhar(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  // A imagem é preparada logo que a arte muda. Assim, no toque, o celular abre a lista de apps na hora
  // (o iPhone recusa abrir o compartilhar se a gente demora gerando a imagem depois do toque).
  useEffect(() => {
    setImagem(null);
    let vivo = true;
    const espera = setTimeout(async () => {
      if (!arteRef.current) return;
      try {
        const blob = await artePng(arteRef.current, 1080, "jpeg");
        if (vivo) setImagem(blob);
      } catch {
        /* gera de novo no toque */
      }
    }, 700);
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [foto, paleta, nome, preco, chavePrecos, detalhe]);

  async function pegarImagem() {
    if (imagem) return imagem;
    if (!arteRef.current) throw new Error("Não consegui gerar a imagem.");
    const blob = await artePng(arteRef.current, 1080, "jpeg");
    setImagem(blob);
    return blob;
  }

  function copiarLink() {
    if (!link) return false;
    navigator.clipboard?.writeText(link).catch(() => {});
    return true;
  }

  async function compartilhar() {
    setErro(null);
    setAviso(null);
    const copiou = copiarLink();
    setGerando(true);
    try {
      const blob = await pegarImagem();
      if (podeCompartilharImagem(blob, nomeArquivo)) {
        await compartilharImagem(blob, nomeArquivo, mensagem || undefined);
        setAviso(
          copiou
            ? "O link já está copiado. No Instagram, toque no adesivo Link e cole. No WhatsApp, ele vai junto na legenda; se não aparecer, é só colar."
            : "Pronto!"
        );
      } else {
        baixarPng(blob, nomeArquivo);
        setAviso(copiou ? "Imagem baixada e link copiado. Poste a imagem e cole o link no adesivo Link (ou na legenda)." : "Imagem baixada.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      try {
        baixarPng(await pegarImagem(), nomeArquivo);
        setAviso(copiou ? "Imagem baixada e link copiado. Poste a imagem e cole o link no adesivo Link (ou na legenda)." : "Imagem baixada.");
      } catch {
        setErro(e instanceof Error ? e.message : "Não consegui gerar a imagem.");
      }
    } finally {
      setGerando(false);
    }
  }

  // WhatsApp com a foto: no celular, abre a lista de compartilhar com a imagem e o texto (com o link) juntos;
  // a pessoa escolhe o WhatsApp e a conversa. O texto também fica copiado, caso o app não o coloque na legenda.
  async function mandarNoWhatsApp() {
    setErro(null);
    setAviso(null);
    if (mensagem) navigator.clipboard?.writeText(mensagem).catch(() => {});
    setGerando(true);
    try {
      const blob = await pegarImagem();
      if (podeCompartilharImagem(blob, nomeArquivo)) {
        await compartilharImagem(blob, nomeArquivo, mensagem || undefined);
        setAviso("Escolha o WhatsApp e a conversa. A foto vai com o texto e o link; se o texto não aparecer, é só colar, ele já está copiado.");
      } else {
        window.open(linkDoWhatsApp(mensagem), "_blank", "noopener,noreferrer");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      window.open(linkDoWhatsApp(mensagem), "_blank", "noopener,noreferrer");
    } finally {
      setGerando(false);
    }
  }

  async function baixar() {
    setErro(null);
    setAviso(null);
    setGerando(true);
    try {
      // No iPhone abre a lista de compartilhar: é lá que aparece "Salvar Imagem" (vai direto para as Fotos).
      const abriuLista = await salvarImagem(await pegarImagem(), nomeArquivo);
      setAviso(abriuLista ? "Se ainda não salvou, toque em Salvar Imagem para guardar nas suas fotos." : "Imagem baixada.");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setErro(e instanceof Error ? e.message : "Não consegui gerar a imagem.");
    } finally {
      setGerando(false);
    }
  }

  const semLink = preparandoLink || !link;

  return (
    <div className="flex flex-col gap-3">
      <div className="mx-auto w-full max-w-[250px]">
        <PreviewEscalado larguraArte={360}>
          <ArteStoryProduto ref={arteRef} d={{ nome, preco, precos, detalhe, foto, paleta }} />
        </PreviewEscalado>
      </div>

      {temFaixas && (
        <div className="flex flex-col gap-1">
          <span className="text-sm font-semibold">Preço na arte</span>
          <div className="flex flex-wrap gap-2">
            {(["todos", ...precosDaArte(preco, faixas, "todos").map((f) => f.quantidade)] as ("todos" | number)[]).map((op) => {
              const rotulo = op === "todos" ? "Todos" : `${op} por ${precoBr(precosDaArte(preco, faixas, op)[0].preco)}`;
              const ativo = qualPreco === op;
              return (
                <button
                  key={String(op)}
                  type="button"
                  aria-pressed={ativo}
                  onClick={() => setQualPreco(op)}
                  className={`${ativo ? SUAVE.botaoPrimario : SUAVE.botaoSecundario} !min-h-0 !py-2 text-sm`}
                >
                  {rotulo}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {escolherFoto}

      <button type="button" disabled={gerando || semLink} onClick={compartilhar} className={`${SUAVE.botaoPrimario} w-full text-base`}>
        {preparandoLink ? "Preparando link…" : gerando ? "Gerando imagem…" : podeCompartilhar ? "📲 Postar no Story ou Status" : "📲 Baixar para o Story"}
      </button>
      {link && podeCompartilhar ? (
        <button type="button" disabled={gerando} onClick={mandarNoWhatsApp} className={`${SUAVE.botaoSucesso} w-full text-base`}>
          💬 Mandar no WhatsApp com a foto
        </button>
      ) : link ? (
        <a href={linkDoWhatsApp(mensagem)} target="_blank" rel="noopener noreferrer" className={`${SUAVE.botaoSucesso} w-full text-base`}>
          💬 Mandar o link no WhatsApp
        </a>
      ) : (
        <button type="button" disabled className={`${SUAVE.botaoSucesso} w-full text-base`}>
          💬 Mandar o link no WhatsApp
        </button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={gerando} onClick={baixar} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}>
          🖼️ Baixar imagem
        </button>
        <button
          type="button"
          disabled={semLink}
          onClick={() => {
            if (copiarLink()) setAviso("Link copiado. Cole no adesivo Link do Instagram ou na legenda.");
          }}
          className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}
        >
          🔗 Copiar link
        </button>
      </div>
      <p className={`text-xs ${SUAVE.textoSuave}`}>
        Ao postar, o link do produto já fica copiado. No Instagram, use o adesivo Link e cole. No Status do WhatsApp, ele vai na legenda.
      </p>
      {erro && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erro}
        </p>
      )}
      {aviso && (
        <p role="status" className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
          {aviso}
        </p>
      )}
      <button type="button" onClick={aoAlternarLink} className="text-xs text-black/60 underline dark:text-white/55">
        {linkAtivo ? "Desativar este link" : "Ativar este link de novo"}
      </button>
    </div>
  );
}
