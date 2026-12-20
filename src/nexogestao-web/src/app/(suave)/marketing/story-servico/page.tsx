"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { brl, linkCurto, type ServicoPublico } from "../../../../lib/chic";
import { artePng, baixarPng, compartilharImagem, podeCompartilharImagem } from "../../../../lib/exportarArte";
import { separarNomeEslogan } from "../../../../lib/modulos";
import ArteStoryChic from "../../../_suave/arte-chic/ArteStoryChic";
import { PreviewEscalado, useLinksDaLoja, useQr } from "../../../_suave/arte-chic/comum";
import BibliotecaRapida from "../../../_suave/BibliotecaRapida";
import { useLogoDaLoja } from "../../../_suave/arte-chic/useLogoDaLoja";
import { useEmpresa } from "../../../_suave/EmpresaContext";
import { SUAVE } from "../../../_suave/tokens";
import { descontoPct, lerPreco } from "../../../../lib/promocao";

const CHAMADAS = ["Promoção da semana", "Novidade", "Agenda aberta", "Últimas vagas"];
const ACOES = ["Agende pelo link", "Chame no WhatsApp", "Reserve seu horário"];
const DURACOES = [3, 7, 14, 30];

interface PromocaoNoPainel {
  id: number;
  servicoNome: string;
  precoNormal: number;
  precoPromocional: number;
  titulo: string;
  fimEm: string;
  noAr: boolean;
}

// Promoção e Story de um serviço: escolhe o serviço, põe o preço promocional e (1) baixa o Story 1080 x 1920 pronto e/ou
// (2) publica a promoção no link de agendamento, onde a cliente vê o preço especial e agenda direto.
export default function StoryServicoPage() {
  const { empresa, api } = useEmpresa();
  const links = useLinksDaLoja();
  const [servicos, setServicos] = useState<(ServicoPublico & { permiteAutoagendamento?: boolean })[]>([]);
  const [promocoes, setPromocoes] = useState<PromocaoNoPainel[]>([]);
  const [dias, setDias] = useState(7);
  const [publicando, setPublicando] = useState(false);
  const [carregando, setCarregando] = useState(true);
  const [servicoId, setServicoId] = useState<number | null>(null);
  const [chamada, setChamada] = useState(CHAMADAS[0]);
  const [acao, setAcao] = useState(ACOES[0]);
  const [descricao, setDescricao] = useState("");
  const [promo, setPromo] = useState("");
  const [instagram, setInstagram] = useState("");
  const { logo, escolher: escolherLogo } = useLogoDaLoja();
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [podeCompartilhar, setPodeCompartilhar] = useState(false);
  const arteRef = useRef<HTMLDivElement>(null);
  const qr = useQr(links.agendar || "https://nexogestao");

  useEffect(() => {
    if (!empresa) return;
    (async () => {
      try {
        const r = await api("/servicos");
        if (r.ok) {
          const lista: (ServicoPublico & { ativo?: boolean })[] = (await r.json()).filter((s: { ativo?: boolean }) => s.ativo !== false);
          setServicos(lista);
          setServicoId(lista[0]?.id ?? null);
        }
      } finally {
        setCarregando(false);
      }
    })();
  }, [empresa?.id]);

  async function carregarPromocoes() {
    try {
      const r = await api("/promocoes");
      if (r.ok) setPromocoes((await r.json()).filter((p: PromocaoNoPainel) => p.noAr));
    } catch {
      /* a lista é só informativa */
    }
  }

  useEffect(() => {
    if (empresa) carregarPromocoes();
  }, [empresa?.id]);

  async function publicar() {
    if (!servico || !promoValida || promoMaiorQueNormal || publicando) return;
    setPublicando(true);
    setErro(null);
    setAviso(null);
    try {
      const r = await api("/promocoes", { method: "POST", body: JSON.stringify({ servicoId: servico.id, precoPromocional: precoPromo, dias, titulo: chamada, descricao: descricao.trim() || null }) });
      const d = await r.json().catch(() => null);
      if (r.status === 403) setErro("Só a dona da loja pode publicar promoções.");
      else if (!r.ok) setErro(d?.mensagem ?? "Não consegui publicar a promoção.");
      else {
        setAviso(`Promoção no ar por ${dias} dias. As clientes já veem no link de agendamento.`);
        await carregarPromocoes();
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui publicar a promoção.");
    } finally {
      setPublicando(false);
    }
  }

  async function encerrar(id: number) {
    setErro(null);
    setAviso(null);
    const r = await api(`/promocoes/${id}/encerrar`, { method: "PUT" });
    if (r.ok) {
      setAviso("Promoção encerrada. Ela saiu do link de agendamento.");
      await carregarPromocoes();
    } else setErro(r.status === 403 ? "Só a dona da loja pode encerrar promoções." : "Não consegui encerrar a promoção.");
  }

  useEffect(() => {
    setPodeCompartilhar(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const servico = servicos.find((s) => s.id === servicoId) ?? null;
  const precoPromo = lerPreco(promo);
  const promoValida = precoPromo !== null && Number.isFinite(precoPromo) && precoPromo >= 0;
  const promoMaiorQueNormal = promoValida && servico ? (precoPromo as number) >= servico.preco : false;
  const nome = useMemo(() => separarNomeEslogan(empresa?.nome ?? ""), [empresa?.nome]);

  async function gerar(modo: "baixar" | "compartilhar") {
    if (!arteRef.current || !servico) return;
    setGerando(true);
    setErro(null);
    setAviso(null);
    try {
      const blob = await artePng(arteRef.current, 1080);
      const arquivo = `story-${servico.nome.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "servico"}`;
      if (modo === "compartilhar" && podeCompartilharImagem(blob, `${arquivo}.png`)) {
        const texto = `${servico.nome}${promoValida && !promoMaiorQueNormal ? ` por ${brl(precoPromo as number)}` : ""}

Para agendar o seu horário: ${links.agendar}`;
        await compartilharImagem(blob, arquivo, texto);
      } else {
        baixarPng(blob, arquivo);
        setAviso("Imagem baixada (1080 x 1920). Agora é só postar no Story.");
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) setErro(e instanceof Error ? e.message : "Não consegui gerar a imagem.");
    } finally {
      setGerando(false);
    }
  }

  function copiar() {
    navigator.clipboard?.writeText(links.agendar).then(() => setAviso("Link de agendamento copiado."));
  }

  if (!empresa) return null;

  const desconto = servico && promoValida ? descontoPct(servico.preco, precoPromo as number) : null;
  const chipPequeno = (ativo: boolean) => `${ativo ? SUAVE.chipAtivo : SUAVE.chip} !min-h-9 !py-1 text-sm`;
  const aplicarDesconto = (pct: number) => servico && setPromo((Math.round(servico.preco * (100 - pct)) / 100).toFixed(2).replace(".", ","));

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <Link href="/marketing" className="text-sm font-semibold text-violet-800 hover:underline dark:text-violet-200">
        ← Marketing
      </Link>
      <h1 className="mb-1 mt-2 text-2xl font-bold tracking-tight">Criar promoção</h1>
      <p className={`mb-6 text-sm ${SUAVE.textoSuave}`}>Escolha o serviço e o preço especial. A arte fica pronta na hora.</p>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        {/* 1. O essencial: serviço e preço. */}
        <section className={`${SUAVE.cartao} grid min-w-0 content-start gap-4 p-5`}>
          <div>
            <p className={SUAVE.rotulo}>Serviço</p>
            {carregando ? (
              <p className={`text-sm ${SUAVE.textoFraco}`}>Carregando…</p>
            ) : servicos.length === 0 ? (
              <p className={`text-sm ${SUAVE.textoSuave}`}>
                Você ainda não tem serviços cadastrados. <Link href="/servicos" className="font-semibold underline">Cadastrar serviços</Link>
              </p>
            ) : servicos.length <= 6 ? (
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Serviço">
                {servicos.map((s) => (
                  <button key={s.id} type="button" role="radio" aria-checked={servicoId === s.id} onClick={() => setServicoId(s.id)} className={chipPequeno(servicoId === s.id)}>
                    {s.nome} · {brl(s.preco)}
                  </button>
                ))}
              </div>
            ) : (
              <select id="servico" aria-label="Serviço" className={SUAVE.campo} value={servicoId ?? ""} onChange={(e) => setServicoId(Number(e.target.value))}>
                {servicos.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nome} — {brl(s.preco)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="min-w-0">
            <label htmlFor="promo" className={SUAVE.rotulo}>
              Preço especial
            </label>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <input id="promo" className={`${SUAVE.campo} !w-32 min-w-0`} inputMode="decimal" placeholder="R$" value={promo} onChange={(e) => setPromo(e.target.value.replace(/[^\d,.]/g, ""))} />
              {servico &&
                [10, 15, 20].map((pct) => (
                  <button key={pct} type="button" onClick={() => aplicarDesconto(pct)} className={chipPequeno(desconto === pct)}>
                    -{pct}%
                  </button>
                ))}
            </div>
            {servico && desconto !== null && <p className={`mt-1 text-xs ${SUAVE.textoSuave}`}>De {brl(servico.preco)} por {brl(precoPromo as number)} ({desconto}% off).</p>}
            {servico && promoMaiorQueNormal && <p className={`mt-1 text-xs ${SUAVE.textoSuave}`}>Igual ou maior que o preço normal ({brl(servico.preco)}): a arte mostra só esse valor.</p>}
          </div>

          <div>
            <p className={SUAVE.rotulo}>Chamada</p>
            <div className="flex flex-wrap gap-2">
              {CHAMADAS.map((c) => (
                <button key={c} type="button" aria-pressed={chamada === c} onClick={() => setChamada(c)} className={chipPequeno(chamada === c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 2. A arte e o botão principal (no computador fica na coluna da direita). */}
        <div className="grid min-w-0 content-start gap-4 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <PreviewEscalado larguraArte={360}>
            <ArteStoryChic
              ref={arteRef}
              d={{
                nomeSalao: nome.nome || "Seu salão",
                slogan: nome.slogan,
                logoUrl: logo?.url,
                chamadaTopo: chamada,
                servicoNome: servico?.nome ?? "Escolha um serviço",
                descricao: descricao.trim() || undefined,
                // Preço especial igual ou maior que o normal: mostra só o valor especial (sem "de … por …").
                precoNormal: promoMaiorQueNormal ? null : (servico?.preco ?? null),
                precoPromo: promoValida ? precoPromo : null,
                duracaoMinutos: servico?.duracaoMinutos ?? null,
                chamadaAcao: acao,
                link: linkCurto(links.agendar),
                qrDataUrl: qr,
                instagram: instagram.trim() || undefined,
              }}
            />
          </PreviewEscalado>

          <button type="button" disabled={gerando || !servico} onClick={() => gerar(podeCompartilhar ? "compartilhar" : "baixar")} className={`${SUAVE.botaoPrimario} text-base`}>
            {gerando ? "Gerando…" : podeCompartilhar ? "📲 Compartilhar a arte" : "⬇️ Baixar a arte"}
          </button>
          <div className="grid grid-cols-2 gap-2">
            {podeCompartilhar && (
              <button type="button" disabled={gerando || !servico} onClick={() => gerar("baixar")} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm`}>
                ⬇️ Baixar
              </button>
            )}
            <button type="button" onClick={copiar} disabled={!links.agendar} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2.5 text-sm ${podeCompartilhar ? "" : "col-span-2"}`}>
              🔗 Copiar link
            </button>
          </div>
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

        {/* 3. Mostrar a promoção no link de agendamento. */}
        <section className={`${SUAVE.cartao} grid min-w-0 content-start gap-3 p-5`}>
          <h2 className="font-semibold">Mostrar no link de agendamento</h2>
          <p className={`text-sm ${SUAVE.textoSuave}`}>A cliente vê o preço especial e já agenda com ele. Termina sozinha.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Duração da promoção">
            {DURACOES.map((n) => (
              <button key={n} type="button" aria-pressed={dias === n} onClick={() => setDias(n)} className={chipPequeno(dias === n)}>
                {n} dias
              </button>
            ))}
          </div>
          {servico && servico.permiteAutoagendamento === false && <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>Esse serviço não aceita agendamento pelo link. Ligue “As clientes podem agendar pelo link” no cadastro do serviço.</p>}
          <button type="button" onClick={publicar} disabled={publicando || !servico || !promoValida || promoMaiorQueNormal || servico.permiteAutoagendamento === false} className={SUAVE.botaoSecundario}>
            {publicando ? "Publicando…" : !promoValida ? "Coloque o preço especial para publicar" : `Publicar por ${dias} dias`}
          </button>

          {promocoes.length > 0 && (
            <ul className="mt-1 grid gap-2">
              {promocoes.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-700/40">
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="break-words font-semibold">{p.servicoNome}</p>
                    <p className={SUAVE.textoSuave}>
                      <span className="line-through">{brl(p.precoNormal)}</span> <strong>{brl(p.precoPromocional)}</strong> · até {new Date(p.fimEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}
                    </p>
                  </div>
                  <button type="button" onClick={() => encerrar(p.id)} className={`${SUAVE.botaoSecundario} !min-h-0 !py-2 text-sm`}>
                    Encerrar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 4. O resto fica guardado até ela querer. */}
        <details className={`${SUAVE.cartao} group min-w-0 p-5`}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-semibold">
            <span>Mais detalhes (opcional){logo ? " · logo ✓" : ""}</span>
            <span aria-hidden="true" className="transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="mt-4 grid gap-4">
            <div>
              <p className={SUAVE.rotulo}>Chamada para ação</p>
              <div className="flex flex-wrap gap-2">
                {ACOES.map((c) => (
                  <button key={c} type="button" aria-pressed={acao === c} onClick={() => setAcao(c)} className={chipPequeno(acao === c)}>
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="desc" className={SUAVE.rotulo}>
                Frase curta
              </label>
              <input id="desc" className={SUAVE.campo} maxLength={80} placeholder="Ex.: válido até sexta-feira" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
            </div>
            <div>
              <label htmlFor="insta" className={SUAVE.rotulo}>
                Seu @ do Instagram
              </label>
              <input id="insta" className={SUAVE.campo} maxLength={30} placeholder="@seusalao" value={instagram} onChange={(e) => setInstagram(e.target.value.replace(/\s/g, ""))} />
            </div>
            <div className="grid gap-2">
              <p className={SUAVE.rotulo}>Logo (vale para todas as artes): toque em uma foto ou envie a sua</p>
              <BibliotecaRapida
                selecionadaId={logo?.id ?? null}
                aoEscolher={(m, d) => escolherLogo(m, d).catch((e) => setErro(e instanceof Error ? e.message : "Não consegui carregar a foto."))}
              />
            </div>
          </div>
        </details>
      </div>
    </main>
  );
}
