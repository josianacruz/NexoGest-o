"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { artePng, baixarPng, compartilharImagem, podeCompartilharImagem, salvarImagem } from "../../../../lib/exportarArte";
import { lerPreco, rotaDaPromocao } from "../../../../lib/promocao";
import { precoSeparado, resumoDoCombo, type FaixaPreco, type ItemDoCombo } from "../../../../lib/combos";
import {
  FRASES_DE_PROMOCAO,
  exemplosDaPromocao,
  linkDoProduto,
  linkDoWhatsApp,
  mensagemDaPromocao,
  ofertasValidas,
  paletaDaPromocao,
} from "../../../../lib/storyProduto";
import ArtePromocao from "../../../_suave/ArtePromocao";
import BibliotecaRapida from "../../../_suave/BibliotecaRapida";
import { PreviewEscalado, fotoDaBiblioteca } from "../../../_suave/arte-chic/comum";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { useCoresDaFoto } from "../../../_suave/useCoresDaFoto";

interface Produto {
  id: number;
  nome: string;
  preco: number;
  fotoUrl?: string | null;
  linkStoryToken?: string | null;
  linkStoryAtivo?: boolean;
  ehCombo?: boolean;
  itensCombo?: ItemDoCombo[] | null;
  faixasPreco?: FaixaPreco[] | null; // preço por quantidade ("2 por R$ 25")
  mostrarItensCombo?: boolean; // a dona pode esconder o que vem dentro do combo
}

type Formato = "quadrado" | "story";

const precoTexto = (n: number) => n.toFixed(2).replace(".", ",");
const soPreco = (t: string) => t.replace(/[^\d,.]/g, "");

// Promoção de produto ou combo: escolhe o produto, a arte pega as cores da foto, e dá para postar no Story/Status,
// mandar no WhatsApp ou baixar. Salão (serviços) vai para a promoção do serviço.
export default function CriarPromocaoPage() {
  const { empresa, api } = useEmpresa();
  const router = useRouter();
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [produtoId, setProdutoId] = useState("");
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [precoDe, setPrecoDe] = useState("");
  const [precoPor, setPrecoPor] = useState("");
  const [ofertas, setOfertas] = useState<{ quantidade: string; preco: string }[]>([]);
  const [frase, setFrase] = useState("Só hoje!");
  const [foto, setFoto] = useState<string | null>(null);
  const [fotoId, setFotoId] = useState<number | null>(null);
  const [formato, setFormato] = useState<Formato>("story");
  const [origem, setOrigem] = useState("");
  const [imagem, setImagem] = useState<Blob | null>(null);
  const [gerando, setGerando] = useState(false);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const arteRef = useRef<HTMLDivElement>(null);

  const vendeProdutos = !!empresa?.modulos.includes("Produtos");
  const exemplos = exemplosDaPromocao(empresa?.nicho, vendeProdutos);

  useEffect(() => {
    setOrigem(window.location.origin);
    setPodeCompartilhar(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    if (!empresa) return;
    const destino = rotaDaPromocao(empresa.modulos);
    if (destino !== "/marketing/promocao") {
      router.replace(destino);
      return;
    }
    if (!empresa.modulos.includes("Produtos")) return;
    (async () => {
      try {
        const r = await api("/produtos");
        if (r.ok) setProdutos(await r.json());
      } catch {
        /* sem a lista, dá para digitar à mão */
      }
    })();
  }, [empresa?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const produto = produtos.find((p) => p.id === Number(produtoId)) ?? null;

  function escolherProduto(id: string) {
    setProdutoId(id);
    const p = produtos.find((x) => x.id === Number(id));
    if (!p) return;
    setNome(p.nome);
    setPrecoPor(precoTexto(p.preco));
    if (p.ehCombo && p.itensCombo?.length) {
      // Combo: a descrição diz o que vem dentro, e o "de" mostra quanto sairia comprando separado.
      setDescricao(p.mostrarItensCombo === false ? "" : resumoDoCombo(p.itensCombo, new Map(produtos.map((x) => [x.id, x.nome]))));
      const separado = precoSeparado(p.itensCombo, new Map(produtos.map((x) => [x.id, x.preco])));
      setPrecoDe(separado > p.preco ? precoTexto(separado) : "");
    } else {
      setDescricao("");
      setPrecoDe("");
    }
    // Preço por quantidade cadastrado no produto vira as ofertas da arte ("Leve 2 por R$ 25").
    setOfertas(
      [...(p.faixasPreco ?? [])]
        .filter((f) => f.quantidade >= 2)
        .sort((a, b) => a.quantidade - b.quantidade)
        .slice(0, 3)
        .map((f) => ({ quantidade: String(f.quantidade), preco: precoTexto(f.preco) }))
    );
    if (p.fotoUrl) {
      setFoto(p.fotoUrl);
      setFotoId(null);
    }
  }

  const cores = useCoresDaFoto(foto);
  const paleta = useMemo(() => paletaDaPromocao(cores), [cores]);
  const valorPor = lerPreco(precoPor);
  const valorDe = lerPreco(precoDe);
  const listaDeOfertas = useMemo(
    () => ofertasValidas(ofertas.map((o) => ({ quantidade: Number(o.quantidade) || null, preco: lerPreco(o.preco) }))),
    [ofertas]
  );
  const link = produto?.linkStoryToken && produto.linkStoryAtivo && origem ? linkDoProduto(origem, produto.linkStoryToken, produto.nome) : null;
  const pronto = !!nome.trim() && valorPor != null;
  const mensagem = pronto && valorPor != null ? mensagemDaPromocao({ nome, preco: valorPor, frase, ofertas: listaDeOfertas, link }) : "";
  const nomeArquivo = `promocao-${nome.trim().replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "arte"}.png`;

  // A imagem fica pronta logo que a arte muda: no toque, o celular abre a lista de apps na hora.
  useEffect(() => {
    setImagem(null);
    if (!pronto) return;
    let vivo = true;
    const espera = setTimeout(async () => {
      if (!arteRef.current) return;
      try {
        const blob = await artePng(arteRef.current, 1080, "jpeg");
        if (vivo) setImagem(blob);
      } catch {
        /* gera de novo no toque */
      }
    }, 800);
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [pronto, nome, descricao, precoDe, precoPor, listaDeOfertas, frase, foto, paleta, formato]);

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
        if (copiou) setAviso("O link já está copiado. No Instagram, toque no adesivo Link e cole. No WhatsApp, ele vai na legenda.");
      } else {
        baixarPng(blob, nomeArquivo);
        setAviso(copiou ? "Imagem baixada e link copiado." : "Imagem baixada.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      try {
        baixarPng(await pegarImagem(), nomeArquivo);
        setAviso("Imagem baixada.");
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

  if (!empresa) return null;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Link href="/marketing" className="text-sm font-semibold text-violet-800 hover:underline dark:text-violet-200">
        ← Divulgação
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold tracking-tight">Criar promoção</h1>
      <p className={`mb-6 text-sm ${SUAVE.textoSuave}`}>Escolha o produto ou combo. A arte pega as cores da foto, e você posta no Story, no Status ou manda no WhatsApp.</p>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className={`${SUAVE.cartao} grid content-start gap-4 p-5`}>
          {vendeProdutos && (
            <div>
              <label htmlFor="promo-produto" className={SUAVE.rotulo}>
                Produto ou combo (opcional)
              </label>
              <select id="promo-produto" className={SUAVE.campo} value={produtoId} onChange={(e) => escolherProduto(e.target.value)}>
                <option value="">Digitar à mão</option>
                {produtos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.ehCombo ? "🎁 " : ""}
                    {p.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="promo-nome" className={SUAVE.rotulo}>
              Nome
            </label>
            <input id="promo-nome" className={SUAVE.campo} maxLength={60} value={nome} onChange={(e) => setNome(e.target.value)} placeholder={exemplos.nome} />
          </div>

          <div>
            <label htmlFor="promo-desc" className={SUAVE.rotulo}>
              Descrição (opcional)
            </label>
            <input id="promo-desc" className={SUAVE.campo} maxLength={90} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder={exemplos.descricao} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="promo-de" className={SUAVE.rotulo}>
                Preço normal (opcional)
              </label>
              <input id="promo-de" className={SUAVE.campo} inputMode="decimal" placeholder="R$" value={precoDe} onChange={(e) => setPrecoDe(soPreco(e.target.value))} />
            </div>
            <div className="min-w-0">
              <label htmlFor="promo-por" className={SUAVE.rotulo}>
                Preço da promoção
              </label>
              <input id="promo-por" className={SUAVE.campo} inputMode="decimal" placeholder="R$" value={precoPor} onChange={(e) => setPrecoPor(soPreco(e.target.value))} />
            </div>
          </div>

          <div className="grid gap-2">
            <p className={SUAVE.rotulo}>Leve mais, pague menos (opcional)</p>
            {ofertas.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-sm">Leve</span>
                <input
                  aria-label="Quantidade"
                  className={`${SUAVE.campo} !w-20`}
                  inputMode="numeric"
                  placeholder="2"
                  value={o.quantidade}
                  onChange={(e) => setOfertas((l) => l.map((x, j) => (j === i ? { ...x, quantidade: e.target.value.replace(/\D/g, "").slice(0, 3) } : x)))}
                />
                <span className="text-sm">por</span>
                <input
                  aria-label="Preço"
                  className={`${SUAVE.campo} min-w-0 flex-1`}
                  inputMode="decimal"
                  placeholder="R$ 25,00"
                  value={o.preco}
                  onChange={(e) => setOfertas((l) => l.map((x, j) => (j === i ? { ...x, preco: soPreco(e.target.value) } : x)))}
                />
                <button type="button" aria-label="Tirar oferta" className="min-h-11 px-2 text-sm font-semibold text-red-700 dark:text-red-300" onClick={() => setOfertas((l) => l.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </div>
            ))}
            {ofertas.length < 3 && (
              <button type="button" className={`${SUAVE.botaoSecundario} !min-h-0 w-fit !py-2 text-sm`} onClick={() => setOfertas((l) => [...l, { quantidade: String(l.length + 2), preco: "" }])}>
                + Oferta (ex.: 2 por R$ 25)
              </button>
            )}
          </div>

          <div>
            <label htmlFor="promo-frase" className={SUAVE.rotulo}>
              Chamada
            </label>
            <div className="mb-2 flex flex-wrap gap-2">
              {FRASES_DE_PROMOCAO.map((f) => (
                <button key={f} type="button" onClick={() => setFrase(f)} className={frase === f ? SUAVE.chipAtivo : SUAVE.chip}>
                  {f}
                </button>
              ))}
            </div>
            <input id="promo-frase" className={SUAVE.campo} maxLength={28} value={frase} onChange={(e) => setFrase(e.target.value)} placeholder="Escreva a sua chamada" />
          </div>

          <div className="grid gap-2">
            <p className={SUAVE.rotulo}>Foto — toque em uma recente ou envie outra</p>
            <BibliotecaRapida
              selecionadaId={fotoId}
              aoEscolher={async (m, d) => {
                try {
                  setFoto(await fotoDaBiblioteca(api, m, d));
                  setFotoId(m.id);
                } catch (e) {
                  setErro(e instanceof Error ? e.message : "Não consegui carregar essa foto.");
                }
              }}
            />
          </div>

          <div>
            <p className={SUAVE.rotulo}>Formato</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setFormato("story")} className={formato === "story" ? SUAVE.chipAtivo : SUAVE.chip}>
                Story/Status
              </button>
              <button type="button" onClick={() => setFormato("quadrado")} className={formato === "quadrado" ? SUAVE.chipAtivo : SUAVE.chip}>
                Post quadrado
              </button>
            </div>
          </div>
        </section>

        <div className="order-first grid content-start gap-3 lg:order-none">
          <div className={`mx-auto w-full ${formato === "story" ? "max-w-[260px]" : "max-w-[340px]"}`}>
            <PreviewEscalado larguraArte={360}>
              <ArtePromocao
                ref={arteRef}
                d={{
                  formato,
                  nome,
                  descricao,
                  ehCombo: !!produto?.ehCombo,
                  frase,
                  precoDe: valorDe,
                  precoPor: valorPor,
                  ofertas: listaDeOfertas,
                  foto,
                  paleta,
                }}
              />
            </PreviewEscalado>
          </div>

          <button type="button" disabled={!pronto || gerando} onClick={compartilhar} className={`${SUAVE.botaoPrimario} w-full text-base`}>
            {gerando ? "Gerando imagem…" : podeCompartilhar ? "📲 Postar no Story ou Status" : "📲 Baixar para postar"}
          </button>
          {pronto && podeCompartilhar ? (
            <button type="button" disabled={gerando} onClick={mandarNoWhatsApp} className={`${SUAVE.botaoSucesso} w-full text-base`}>
              💬 Mandar no WhatsApp com a foto
            </button>
          ) : pronto ? (
            <a href={linkDoWhatsApp(mensagem)} target="_blank" rel="noopener noreferrer" className={`${SUAVE.botaoSucesso} w-full text-base`}>
              💬 Mandar no WhatsApp
            </a>
          ) : (
            <button type="button" disabled className={`${SUAVE.botaoSucesso} w-full text-base`}>
              💬 Mandar no WhatsApp
            </button>
          )}
          <div className={`grid gap-2 ${link ? "grid-cols-2" : "grid-cols-1"}`}>
            <button type="button" disabled={!pronto || gerando} onClick={baixar} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}>
              🖼️ Baixar imagem
            </button>
            {link && (
              <button
                type="button"
                onClick={() => {
                  if (copiarLink()) setAviso("Link copiado. Cole no adesivo Link do Instagram ou na legenda.");
                }}
                className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}
              >
                🔗 Copiar link
              </button>
            )}
          </div>
          {!pronto && <p className={`text-xs ${SUAVE.textoSuave}`}>Escreva o nome e o preço da promoção para liberar os botões.</p>}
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
        </div>
      </div>
    </main>
  );
}
