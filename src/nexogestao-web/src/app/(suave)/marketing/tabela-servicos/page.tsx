"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { brl, linkCurto, type ServicoPublico } from "../../../../lib/chic";
import { artePng, baixarPng, compartilharImagem, podeCompartilharImagem } from "../../../../lib/exportarArte";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { baixarBlob, gerarPdfCardapio } from "../../../../lib/pdfCardapio";
import ArteCardapioChic from "../../../_suave/arte-chic/ArteCardapioChic";
import { PreviewEscalado, fotoDaBiblioteca, useLinksDaLoja, useQr } from "../../../_suave/arte-chic/comum";
import BibliotecaRapida from "../../../_suave/BibliotecaRapida";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { ROTULO_ACAO, maisOpcoes, type AcaoCardapio } from "../../../../lib/acoesDoCardapio";

// Cardápio digital de serviços e preços: imagem para o feed/WhatsApp, PDF vertical para celular e link público.
export default function TabelaServicosPage() {
  const { empresa, api } = useEmpresa();
  const links = useLinksDaLoja();
  const [servicos, setServicos] = useState<ServicoPublico[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [selecionados, setSelecionados] = useState<number[]>([]);
  const [mostrarDuracao, setMostrarDuracao] = useState(true);
  const [mostrarQr, setMostrarQr] = useState(true);
  const [instagram, setInstagram] = useState("");
  const [logo, setLogo] = useState<{ id: number; url: string } | null>(null);
  const [ocupado, setOcupado] = useState<null | "imagem" | "pdf">(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const arteRef = useRef<HTMLDivElement>(null);
  const qr = useQr(links.agendar || "https://nexogestao");
  const nome = useMemo(() => separarNomeEslogan(empresa?.nome ?? ""), [empresa?.nome]);

  useEffect(() => {
    if (!empresa) return;
    (async () => {
      try {
        const r = await api("/servicos");
        if (r.ok) {
          const lista: ServicoPublico[] = await r.json();
          setServicos(lista);
          setSelecionados(lista.map((s) => s.id));
        }
      } finally {
        setCarregando(false);
      }
    })();
  }, [empresa?.id]);

  useEffect(() => {
    setPodeCompartilhar(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const escolhidos = servicos.filter((s) => selecionados.includes(s.id));
  const alternar = (id: number) => setSelecionados((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]));

  // Texto que acompanha a imagem e o botão de WhatsApp: a tabela e o link para agendar.
  // O link de agendamento já mostra os serviços e os valores: a cliente vê a tabela e já agenda, no mesmo link.
  const mensagem = () =>
    `Oi! Veja a nossa tabela de serviços e já agende o seu horário ✨${
      links.agendar
        ? `
${links.agendar}`
        : ""
    }`;

  async function baixarImagem(compartilhar = false) {
    if (!arteRef.current) return;
    setOcupado("imagem");
    setErro(null);
    setAviso(null);
    try {
      const blob = await artePng(arteRef.current, 1080);
      if (compartilhar && podeCompartilharImagem(blob, "tabela-de-servicos.png")) {
        await compartilharImagem(blob, "tabela-de-servicos", mensagem());
      } else {
        baixarPng(blob, "tabela-de-servicos");
        setAviso("Imagem baixada. É só postar ou mandar para as clientes.");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setErro(e instanceof Error ? e.message : "Não consegui gerar a imagem.");
    } finally {
      setOcupado(null);
    }
  }

  async function baixarPdf() {
    setOcupado("pdf");
    setErro(null);
    setAviso(null);
    try {
      const blob = await gerarPdfCardapio({
        nomeSalao: nome.nome || "Tabela de serviços",
        slogan: nome.slogan,
        servicos: escolhidos,
        link: links.agendar,
        instagram: instagram.trim() || null,
        mostrarDuracao,
      });
      baixarBlob(blob, "tabela-de-servicos.pdf");
      setAviso("PDF baixado. Ele é vertical, feito para ler no celular.");
    } catch {
      setErro("Não consegui gerar o PDF. Tente de novo.");
    } finally {
      setOcupado(null);
    }
  }

  function copiarLink() {
    navigator.clipboard?.writeText(links.agendar).then(() => setAviso("Link copiado. Quem abrir já vê os serviços e os valores e agenda no mesmo link. Cole no WhatsApp ou na bio do Instagram."));
  }

  function fazer(acao: AcaoCardapio) {
    if (acao === "imagem") return baixarImagem(false);
    if (acao === "pdf") return baixarPdf();
    if (acao === "compartilhar") return baixarImagem(true);
    copiarLink();
  }

  if (!empresa) return null;

  const linkZap = links.agendar ? `https://wa.me/?text=${encodeURIComponent(mensagem())}` : "#";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Link href="/marketing" className="text-sm font-semibold text-violet-800 hover:underline dark:text-violet-200">
        ← Marketing
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold tracking-tight">Cardápio de serviços</h1>
      <p className={`mb-6 text-sm ${SUAVE.textoSuave}`}>Seus serviços e valores prontos para mandar às clientes.</p>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="grid content-start gap-5">
          <section className={`${SUAVE.cartao} p-5`}>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-semibold">Serviços na arte</h2>
              <button
                type="button"
                className="text-sm font-semibold text-violet-800 hover:underline dark:text-violet-200"
                onClick={() => setSelecionados(selecionados.length === servicos.length ? [] : servicos.map((s) => s.id))}
              >
                {selecionados.length === servicos.length ? "Desmarcar todos" : "Marcar todos"}
              </button>
            </div>
            {carregando ? (
              <p className={`text-sm ${SUAVE.textoFraco}`}>Carregando…</p>
            ) : servicos.length === 0 ? (
              <p className={`text-sm ${SUAVE.textoSuave}`}>
                Nenhum serviço cadastrado.{" "}
                <Link href="/servicos" className="font-semibold underline">
                  Cadastrar serviços
                </Link>
              </p>
            ) : (
              <ul className="grid max-h-80 gap-1 overflow-y-auto">
                {servicos.map((s) => (
                  <li key={s.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-2 text-sm hover:bg-slate-50 dark:hover:bg-slate-700/50">
                      <input type="checkbox" checked={selecionados.includes(s.id)} onChange={() => alternar(s.id)} className="h-5 w-5 accent-violet-500" />
                      <span className="flex-1">
                        {s.nome} <span className={`text-xs ${SUAVE.textoSuave}`}>{s.duracaoMinutos} min</span>
                      </span>
                      <span className="font-semibold">{brl(s.preco)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-4 grid gap-3 border-t border-slate-200 pt-4 dark:border-slate-700">
              <div className="flex flex-wrap gap-2" role="group" aria-label="Na arte">
                <button type="button" aria-pressed={mostrarDuracao} onClick={() => setMostrarDuracao((v) => !v)} className={`${mostrarDuracao ? SUAVE.chipAtivo : SUAVE.chip} !min-h-9 !py-1 text-sm`}>
                  {mostrarDuracao ? "✓ " : ""}Duração
                </button>
                <button type="button" aria-pressed={mostrarQr} onClick={() => setMostrarQr((v) => !v)} className={`${mostrarQr ? SUAVE.chipAtivo : SUAVE.chip} !min-h-9 !py-1 text-sm`}>
                  {mostrarQr ? "✓ " : ""}QR Code
                </button>
              </div>
              <details className="group rounded-2xl">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 text-sm font-semibold">
                  <span>
                    Logo e Instagram (opcional)
                    {logo ? " · logo escolhida ✓" : ""}
                  </span>
                  <span aria-hidden="true" className="transition-transform group-open:rotate-180">
                    ▾
                  </span>
                </summary>
                <div className="mt-3 grid gap-4">
                  <div>
                    <label htmlFor="insta" className={SUAVE.rotulo}>
                      Seu @ do Instagram (opcional)
                    </label>
                    <input id="insta" className={SUAVE.campo} maxLength={30} placeholder="@seusalao" value={instagram} onChange={(e) => setInstagram(e.target.value.replace(/\s/g, ""))} />
                  </div>
                  <div className="grid gap-2">
                    <p className={SUAVE.rotulo}>Logo: toque em uma foto ou envie a sua</p>
                    <BibliotecaRapida
                      selecionadaId={logo?.id ?? null}
                      aoEscolher={async (m, d) => {
                        if (logo?.id === m.id) return setLogo(null);
                        try {
                          setLogo({
                            id: m.id,
                            url: await fotoDaBiblioteca(api, m, d),
                          });
                        } catch (e) {
                          setErro(e instanceof Error ? e.message : "Não consegui carregar a foto.");
                        }
                      }}
                    />
                  </div>
                </div>
              </details>
            </div>
          </section>
        </div>

        {/* No celular a arte e o botão de enviar vêm primeiro: abrir e mandar em um toque. */}
        <div className="order-first grid content-start gap-4 lg:order-none">
          <PreviewEscalado larguraArte={360}>
            <ArteCardapioChic
              ref={arteRef}
              d={{
                nomeSalao: nome.nome || "Seu salão",
                slogan: nome.slogan,
                logoUrl: logo?.url,
                servicos: escolhidos,
                mostrarDuracao,
                link: linkCurto(links.agendar),
                qrDataUrl: mostrarQr ? qr : null,
                instagram: instagram.trim() || undefined,
              }}
            />
          </PreviewEscalado>

          <a href={linkZap} target="_blank" rel="noopener noreferrer" aria-disabled={!links.agendar} className={`${SUAVE.botaoSucesso} text-base`}>
            💬 Enviar pelo WhatsApp
          </a>

          <div>
            <p className={`mb-2 text-xs font-semibold uppercase tracking-[0.14em] ${SUAVE.textoSuave}`}>Mais opções</p>
            <div className={`grid gap-2 ${podeCompartilhar ? "grid-cols-4" : "grid-cols-3"}`}>
              {maisOpcoes(podeCompartilhar).map((acao) => (
                <button
                  key={acao}
                  type="button"
                  disabled={ocupado !== null || (acao === "copiar" ? !links.agendar : escolhidos.length === 0)}
                  onClick={() => fazer(acao)}
                  className={`${SUAVE.botaoSecundario} !min-h-0 flex-col !gap-1 !px-1 !py-3 text-xs`}
                >
                  <span className="text-xl" aria-hidden="true">
                    {(acao === "imagem" && ocupado === "imagem") || (acao === "pdf" && ocupado === "pdf") ? "⏳" : ROTULO_ACAO[acao].icone}
                  </span>
                  {ROTULO_ACAO[acao].texto}
                </button>
              ))}
            </div>
          </div>
          <p className={`text-xs ${SUAVE.textoSuave}`}>O WhatsApp e o link levam a cliente para ver todos os serviços e agendar. A imagem e o PDF mostram só os serviços marcados.</p>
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
