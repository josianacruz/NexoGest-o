"use client";

import { useCallback, useEffect, useState } from "react";
import { MODULO_INDISPONIVEL_MSG, moduloIndisponivel, textoDoErro } from "../../../lib/api";
import { ROTULO_STATUS, type StatusAfiliado, ganhoPorVenda, numeroDigitado, temLinkDoTikTok, vendasDigitadas } from "../../../lib/afiliadosTikTok";
import { useEmpresa } from "../../_suave/EmpresaContext";
import Folha from "../../_suave/Folha";
import { SUAVE, brl } from "../../_suave/tokens";

interface Produto {
  id: number;
  nome: string;
  link: string;
  produtoTikTokId: string | null;
  imagemUrl: string | null;
  nicho: string;
  preco: number | null;
  comissaoPercentual: number | null;
  vendas: number | null;
  caracteristicas: string | null;
  status: StatusAfiliado;
  postadoEm: string | null;
  ganhoPorVenda: number | null;
}

interface Conteudo {
  versao: number;
  totalVersoes: number;
  gancho: string;
  desenvolvimento: string;
  cta: string;
  promptCenaA: string;
  promptCenaB: string;
  legenda: string;
  hashtags: string;
  avisos: string[];
}

const SELO: Record<StatusAfiliado, string> = { Ideia: SUAVE.seloNeutro, VideoFeito: SUAVE.seloInfo, Postado: SUAVE.seloOk };

const formVazio = { link: "", nome: "", nicho: "Moda feminina", preco: "", comissao: "", vendas: "", imagemUrl: "", caracteristicas: "" };
type Form = typeof formVazio;

const numeroParaCampo = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}
      onClick={() => {
        navigator.clipboard?.writeText(texto).then(
          () => {
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          },
          () => {}
        );
      }}
      aria-label={`Copiar ${rotulo}`}
    >
      {ok ? "Copiado ✓" : "Copiar"}
    </button>
  );
}

function Bloco({ titulo, texto, copiar = true }: { titulo: string; texto: string; copiar?: boolean }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-900/40">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{titulo}</p>
        {copiar && <Copiar texto={texto} rotulo={titulo} />}
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{texto}</p>
    </div>
  );
}

// Afiliada do TikTok Shop: guarda os produtos por nicho, mostra os campeões (mais vendas, mais ganho por venda)
// e entrega o roteiro (gancho, desenvolvimento e carrinho laranja) com os prompts prontos para colar no Flow.
export default function AfiliadosPage() {
  const { empresa, api } = useEmpresa();
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [nichos, setNichos] = useState<string[]>([]);
  const [postadosHoje, setPostadosHoje] = useState(0);
  const [nicho, setNicho] = useState("");
  const [ordem, setOrdem] = useState("vendas");
  const [carregando, setCarregando] = useState(true);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [bloqueado, setBloqueado] = useState(false);

  const [editando, setEditando] = useState<Produto | "novo" | null>(null);
  const [form, setForm] = useState<Form>(formVazio);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [roteiroDe, setRoteiroDe] = useState<Produto | null>(null);
  const [conteudo, setConteudo] = useState<Conteudo | null>(null);
  const [erroRoteiro, setErroRoteiro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!empresa) return;
    setErroGeral(null);
    try {
      const busca = new URLSearchParams({ ordem });
      if (nicho) busca.set("nicho", nicho);
      const [rp, rr] = await Promise.all([api(`/afiliados/produtos?${busca}`), api("/afiliados/resumo")]);
      if (moduloIndisponivel(rp, rr)) return setBloqueado(true);
      if (!rp.ok || !rr.ok) return setErroGeral("Não consegui carregar seus produtos. Tente de novo.");
      setProdutos(await rp.json());
      const resumo = await rr.json();
      setNichos(resumo.nichos ?? []);
      setPostadosHoje(resumo.postadosHoje ?? 0);
    } catch (e) {
      setErroGeral(textoDoErro(e, "Não consegui carregar seus produtos."));
    } finally {
      setCarregando(false);
    }
  }, [empresa, api, nicho, ordem]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  function abrirNovo() {
    setForm({ ...formVazio, nicho: nicho || formVazio.nicho });
    setErroForm(null);
    setEditando("novo");
  }

  function abrirEdicao(p: Produto) {
    setForm({
      link: p.link,
      nome: p.nome,
      nicho: p.nicho,
      preco: numeroParaCampo(p.preco),
      comissao: numeroParaCampo(p.comissaoPercentual),
      vendas: p.vendas === null ? "" : String(p.vendas),
      imagemUrl: p.imagemUrl ?? "",
      caracteristicas: p.caracteristicas ?? "",
    });
    setErroForm(null);
    setEditando(p);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (salvando || !editando) return;
    if (!temLinkDoTikTok(form.link)) return setErroForm("Cole o link do produto do TikTok Shop (botão Compartilhar > Copiar link).");
    if (!form.nome.trim()) return setErroForm("Escreva o nome do produto.");
    const preco = numeroDigitado(form.preco);
    const comissao = numeroDigitado(form.comissao);
    const vendas = vendasDigitadas(form.vendas);
    if (Number.isNaN(preco)) return setErroForm("Preço: use só números, como 39,90.");
    if (Number.isNaN(comissao) || (comissao ?? 0) > 100) return setErroForm("Comissão: use um número de 0 a 100, como 12.");
    if (Number.isNaN(vendas)) return setErroForm("Vendas: use um número, como 1500 ou 1,5 mil.");

    setSalvando(true);
    setErroForm(null);
    try {
      const corpo = JSON.stringify({
        link: form.link.trim(),
        nome: form.nome.trim(),
        nicho: form.nicho,
        preco,
        comissaoPercentual: comissao,
        vendas,
        imagemUrl: form.imagemUrl.trim() || null,
        caracteristicas: form.caracteristicas.trim() || null,
      });
      const res =
        editando === "novo"
          ? await api("/afiliados/produtos", { method: "POST", body: corpo })
          : await api(`/afiliados/produtos/${editando.id}`, { method: "PUT", body: corpo });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        return setErroForm(d?.mensagem ?? "Não consegui salvar. Tente de novo.");
      }
      setEditando(null);
      await carregar();
    } catch (err) {
      setErroForm(textoDoErro(err, "Não consegui salvar. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  async function mudarStatus(p: Produto, status: StatusAfiliado) {
    try {
      const res = await api(`/afiliados/produtos/${p.id}/status`, { method: "PUT", body: JSON.stringify({ status }) });
      if (!res.ok) return setErroGeral("Não consegui mudar a situação. Tente de novo.");
      await carregar();
    } catch (e) {
      setErroGeral(textoDoErro(e, "Não consegui mudar a situação."));
    }
  }

  async function excluir(p: Produto) {
    if (!window.confirm(`Tirar "${p.nome}" da sua lista?`)) return;
    try {
      const res = await api(`/afiliados/produtos/${p.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) return setErroGeral("Não consegui tirar o produto. Tente de novo.");
      await carregar();
    } catch (e) {
      setErroGeral(textoDoErro(e, "Não consegui tirar o produto."));
    }
  }

  async function abrirRoteiro(p: Produto, versao = 0) {
    setRoteiroDe(p);
    setErroRoteiro(null);
    if (versao === 0) setConteudo(null);
    try {
      const res = await api(`/afiliados/produtos/${p.id}/conteudo?versao=${versao}`);
      if (!res.ok) return setErroRoteiro("Não consegui montar o roteiro. Tente de novo.");
      setConteudo(await res.json());
    } catch (e) {
      setErroRoteiro(textoDoErro(e, "Não consegui montar o roteiro."));
    }
  }

  if (!empresa) return null;

  if (bloqueado)
    return (
      <main className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-bold tracking-tight">Afiliados TikTok Shop</h1>
        <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>{MODULO_INDISPONIVEL_MSG}</p>
      </main>
    );

  const campo = (k: keyof Form) => ({ value: form[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <main className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Afiliados TikTok Shop</h1>
          <p className={`text-sm ${SUAVE.textoSuave}`}>Seus produtos por nicho, os campeões primeiro, e o roteiro do vídeo pronto para o Flow.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`${SUAVE.selo} ${postadosHoje > 0 ? SUAVE.seloOk : SUAVE.seloNeutro}`}>Postados hoje: {postadosHoje}</span>
          <button type="button" onClick={abrirNovo} className={SUAVE.botaoPrimario}>
            + Adicionar produto
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setNicho("")} className={nicho === "" ? SUAVE.chipAtivo : SUAVE.chip}>
          Todos
        </button>
        {nichos.map((n) => (
          <button key={n} type="button" onClick={() => setNicho(n)} className={nicho === n ? SUAVE.chipAtivo : SUAVE.chip}>
            {n}
          </button>
        ))}
      </div>
      <div className="max-w-xs">
        <label htmlFor="af-ordem" className={SUAVE.rotulo}>
          Mostrar primeiro
        </label>
        <select id="af-ordem" className={SUAVE.campo} value={ordem} onChange={(e) => setOrdem(e.target.value)}>
          <option value="vendas">Mais vendidos</option>
          <option value="ganho">Maior ganho por venda</option>
          <option value="recentes">Adicionados por último</option>
        </select>
      </div>

      {erroGeral && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erroGeral}
        </p>
      )}

      {carregando ? (
        <p className={SUAVE.textoSuave}>Carregando…</p>
      ) : produtos.length === 0 && !erroGeral ? (
        <div className={`${SUAVE.cartaoLivre} space-y-2 p-5 text-sm`}>
          <p className="font-semibold">{nicho ? `Nenhum produto em ${nicho} ainda.` : "Nenhum produto ainda."}</p>
          <p className={SUAVE.textoSuave}>Como achar um produto campeão, de graça:</p>
          <ol className={`list-decimal space-y-1 pl-5 ${SUAVE.textoSuave}`}>
            <li>No app do TikTok, abra a Central de Afiliados e entre na vitrine de produtos.</li>
            <li>Escolha a categoria do seu nicho e ordene por vendas. Repare também na comissão.</li>
            <li>Abra o produto, toque em Compartilhar e em Copiar link.</li>
            <li>Aqui, toque em Adicionar produto, cole o link e copie nome, preço, comissão e vendas da página.</li>
          </ol>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {produtos.map((p) => {
            const ganho = p.ganhoPorVenda ?? ganhoPorVenda(p.preco, p.comissaoPercentual);
            return (
              <li key={p.id} className={`${SUAVE.cartao} flex flex-col gap-3 p-4`}>
                <div className="flex items-start gap-3">
                  {p.imagemUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imagemUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" referrerPolicy="no-referrer" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 font-semibold">{p.nome}</p>
                    <p className={`text-xs ${SUAVE.textoFraco}`}>{p.nicho}</p>
                  </div>
                  <span className={`${SUAVE.selo} shrink-0 ${SELO[p.status]}`}>{ROTULO_STATUS[p.status]}</span>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/40">
                    <dt className={SUAVE.textoFraco}>Preço</dt>
                    <dd className="font-semibold">{p.preco !== null ? brl(p.preco) : "—"}</dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/40">
                    <dt className={SUAVE.textoFraco}>Vendas</dt>
                    <dd className="font-semibold">{p.vendas !== null ? p.vendas.toLocaleString("pt-BR") : "—"}</dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-2 dark:bg-slate-900/40">
                    <dt className={SUAVE.textoFraco}>Você ganha</dt>
                    <dd className="font-semibold">{ganho !== null ? brl(ganho) : "—"}</dd>
                  </div>
                </dl>
                <div className="mt-auto flex flex-wrap gap-2">
                  <button type="button" onClick={() => abrirRoteiro(p)} className={`${SUAVE.botaoPrimario} !min-h-11 !py-2`}>
                    🎬 Roteiro e prompt
                  </button>
                  {p.status !== "VideoFeito" && (
                    <button type="button" onClick={() => mudarStatus(p, "VideoFeito")} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
                      Vídeo feito
                    </button>
                  )}
                  {p.status !== "Postado" && (
                    <button type="button" onClick={() => mudarStatus(p, "Postado")} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSucesso}`}>
                      Postei
                    </button>
                  )}
                  {p.status !== "Ideia" && (
                    <button type="button" onClick={() => mudarStatus(p, "Ideia")} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
                      Voltar para ideia
                    </button>
                  )}
                  <a href={p.link} target="_blank" rel="noopener noreferrer" className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
                    Abrir no TikTok
                  </a>
                  <button type="button" onClick={() => abrirEdicao(p)} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
                    Editar
                  </button>
                  <button type="button" onClick={() => excluir(p)} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
                    Tirar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {editando && (
        <Folha titulo={editando === "novo" ? "Adicionar produto" : "Editar produto"} subtitulo="Os dados estão na página do produto no TikTok" aoFechar={() => setEditando(null)}>
          <form onSubmit={salvar} className="grid gap-4">
            <div>
              <label htmlFor="af-link" className={SUAVE.rotulo}>
                Link do produto (Compartilhar &gt; Copiar link)
              </label>
              <input id="af-link" className={SUAVE.campo} {...campo("link")} placeholder="https://vt.tiktok.com/..." autoComplete="off" inputMode="url" />
            </div>
            <div>
              <label htmlFor="af-nome" className={SUAVE.rotulo}>
                Nome do produto
              </label>
              <input id="af-nome" className={SUAVE.campo} {...campo("nome")} maxLength={200} placeholder="Calça jeans wide leg cintura alta" />
            </div>
            <div>
              <label htmlFor="af-nicho" className={SUAVE.rotulo}>
                Nicho
              </label>
              <select id="af-nicho" className={SUAVE.campo} {...campo("nicho")}>
                {nichos.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="af-preco" className={SUAVE.rotulo}>
                  Preço (R$)
                </label>
                <input id="af-preco" className={SUAVE.campo} {...campo("preco")} inputMode="decimal" placeholder="39,90" />
              </div>
              <div>
                <label htmlFor="af-comissao" className={SUAVE.rotulo}>
                  Comissão (%)
                </label>
                <input id="af-comissao" className={SUAVE.campo} {...campo("comissao")} inputMode="decimal" placeholder="12" />
              </div>
              <div>
                <label htmlFor="af-vendas" className={SUAVE.rotulo}>
                  Vendas
                </label>
                <input id="af-vendas" className={SUAVE.campo} {...campo("vendas")} placeholder="1,2 mil" />
              </div>
            </div>
            <div>
              <label htmlFor="af-pontos" className={SUAVE.rotulo}>
                O que o anúncio mostra (um por linha)
              </label>
              <textarea
                id="af-pontos"
                className={`${SUAVE.campo} h-24 py-3`}
                {...campo("caracteristicas")}
                maxLength={2000}
                placeholder={"Cintura alta\nPerna larga\nTecido com elastano"}
              />
              <p className={`mt-1 text-xs ${SUAVE.textoFraco}`}>Só o que o anúncio diz de verdade. Isso vira a fala do vídeo.</p>
            </div>
            <div>
              <label htmlFor="af-foto" className={SUAVE.rotulo}>
                Endereço da foto (opcional)
              </label>
              <input id="af-foto" className={SUAVE.campo} {...campo("imagemUrl")} inputMode="url" placeholder="https://..." autoComplete="off" />
            </div>
            {erroForm && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erroForm}
              </p>
            )}
            <button type="submit" disabled={salvando} className={SUAVE.botaoPrimario}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>
          </form>
        </Folha>
      )}

      {roteiroDe && (
        <Folha titulo="Roteiro e prompt" subtitulo={roteiroDe.nome} aoFechar={() => setRoteiroDe(null)}>
          {erroRoteiro && (
            <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
              {erroRoteiro}
            </p>
          )}
          {!conteudo ? (
            !erroRoteiro && <p className={SUAVE.textoSuave}>Montando…</p>
          ) : (
            <div className="grid gap-3">
              <div className="flex items-center justify-between gap-2">
                <p className={`text-sm ${SUAVE.textoSuave}`}>
                  Versão {conteudo.versao + 1} de {conteudo.totalVersoes}
                </p>
                <button type="button" onClick={() => abrirRoteiro(roteiroDe, conteudo.versao + 1)} className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}>
                  Outro gancho ↻
                </button>
              </div>
              <Bloco titulo="Gancho (cena A)" texto={conteudo.gancho} copiar={false} />
              <Bloco titulo="Desenvolvimento e CTA (cena B)" texto={`${conteudo.desenvolvimento} ${conteudo.cta}`} copiar={false} />
              <Bloco titulo="Prompt da cena A para o Flow" texto={conteudo.promptCenaA} />
              <Bloco titulo="Prompt da cena B para o Flow" texto={conteudo.promptCenaB} />
              <Bloco titulo="Legenda" texto={conteudo.legenda} />
              <Bloco titulo="Hashtags" texto={conteudo.hashtags} />
              <ul className={`list-disc space-y-1 pl-5 text-xs ${SUAVE.textoSuave}`}>
                {conteudo.avisos.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}
        </Folha>
      )}
    </main>
  );
}
