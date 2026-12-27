"use client";

import { useState } from "react";
import { textoDoErro } from "../../../lib/api";
import { SUAVE } from "../../_suave/tokens";

interface Campos {
  oQueE: string | null;
  paraQuem: string | null;
  problema: string | null;
  beneficio: string | null;
  experiencia: string | null;
  oferta: string | null;
}

interface Estilo {
  chave: string;
  nome: string;
  disponivel: boolean;
  faltaPreencher: string | null;
}

interface Sugestao {
  estilo: string;
  gancho: string;
  desenvolvimento: string;
  cta: string;
}

export interface ConteudoDoVideo {
  gancho: string;
  desenvolvimento: string;
  cta: string;
  editado: boolean;
  prompt: string;
  legenda: string;
  hashtags: string;
  avisos: string[];
  campos: Campos;
  estilos: Estilo[];
  sugestao: Sugestao;
}

const CAMPOS: { chave: keyof Campos; rotulo: string; exemplo: string }[] = [
  { chave: "oQueE", rotulo: "O que é (do jeito que você falaria)", exemplo: "essa regata básica de suplex" },
  { chave: "problema", rotulo: "Dor (complete: “Cansada de…”)", exemplo: "blusa que marca e perde a forma" },
  { chave: "beneficio", rotulo: "Conveniência (como facilita a vida)", exemplo: "não amassa e vai com tudo" },
  { chave: "experiencia", rotulo: "Experiência (como é usar)", exemplo: "o tecido é fresquinho no corpo" },
  { chave: "oferta", rotulo: "Oferta, sem preço (só se for verdade)", exemplo: "tem frete grátis" },
];

function Copiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`${SUAVE.botaoPequeno} ${SUAVE.botaoSecundario}`}
      onClick={() =>
        navigator.clipboard?.writeText(texto).then(
          () => {
            setOk(true);
            setTimeout(() => setOk(false), 1500);
          },
          () => {}
        )
      }
      aria-label={`Copiar ${rotulo}`}
    >
      {ok ? "Copiado ✓" : "Copiar"}
    </button>
  );
}

function Bloco({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-900/40">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{titulo}</p>
        <Copiar texto={texto} rotulo={titulo} />
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{texto}</p>
    </div>
  );
}

function mexeu(i: ConteudoDoVideo, c: Record<keyof Campos, string>, g: string, d: string, t: string) {
  const igual = (a: string | null, b: string) => (a ?? "").trim() === b.trim();
  return !(igual(i.campos.oQueE, c.oQueE) && igual(i.campos.paraQuem, c.paraQuem) && igual(i.campos.problema, c.problema) && igual(i.campos.beneficio, c.beneficio) && igual(i.campos.experiencia, c.experiencia) && igual(i.campos.oferta, c.oferta) && igual(i.gancho, g) && igual(i.desenvolvimento, d) && igual(i.cta, t));
}

const palavras = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

// Roteiro do vídeo em 3 passos: 1) ela conta o produto com as palavras dela; 2) escolhe o estilo do gancho e ajusta
// gancho, desenvolvimento e CTA; 3) copia o prompt único do Flow (10 segundos), que segue exatamente a fala salva.
export default function RoteiroDoVideo({
  inicial,
  api,
  produtoId,
}: {
  inicial: ConteudoDoVideo;
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
  produtoId: number;
}) {
  const [conteudo, setConteudo] = useState(inicial);
  const [campos, setCampos] = useState<Record<keyof Campos, string>>({
    oQueE: inicial.campos.oQueE ?? "",
    paraQuem: inicial.campos.paraQuem ?? "",
    problema: inicial.campos.problema ?? "",
    beneficio: inicial.campos.beneficio ?? "",
    experiencia: inicial.campos.experiencia ?? "",
    oferta: inicial.campos.oferta ?? "",
  });
  const [gancho, setGancho] = useState(inicial.gancho);
  const [desenvolvimento, setDesenvolvimento] = useState(inicial.desenvolvimento);
  const [cta, setCta] = useState(inicial.cta);
  const [estilos, setEstilos] = useState(inicial.estilos);
  const [estilo, setEstilo] = useState(inicial.sugestao.estilo);
  const fotografia = (c: Record<string, string>, g: string, d: string, t: string) => JSON.stringify([c, g.trim(), d.trim(), t.trim()]);
  const [ultimoSalvo, setUltimoSalvo] = useState(() => "");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const atual = fotografia(campos, gancho, desenvolvimento, cta);
  // Na abertura, o que está na tela é o que está salvo (a fala salva ou a sugestão que o prompt já usa).
  const salvo = ultimoSalvo === "" ? !mexeu(inicial, campos, gancho, desenvolvimento, cta) : ultimoSalvo === atual;

  async function sugerir(chave: string) {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      const res = await api(`/afiliados/produtos/${produtoId}/roteiro/sugestao`, { method: "POST", body: JSON.stringify({ ...campos, estilo: chave }) });
      if (!res.ok) return setErro("Não consegui montar a sugestão. Tente de novo.");
      const d: { sugestao: Sugestao; estilos: Estilo[] } = await res.json();
      setEstilos(d.estilos);
      setEstilo(d.sugestao.estilo);
      setGancho(d.sugestao.gancho);
      setDesenvolvimento(d.sugestao.desenvolvimento);
      setCta(d.sugestao.cta);
      setAviso("Sugestão pronta. Ajuste o que quiser e toque em Salvar para atualizar o prompt.");
    } catch (e) {
      setErro(textoDoErro(e, "Não consegui montar a sugestão."));
    } finally {
      setOcupado(false);
    }
  }

  async function salvar() {
    if (ocupado) return;
    setOcupado(true);
    setErro(null);
    setAviso(null);
    try {
      const res = await api(`/afiliados/produtos/${produtoId}/roteiro`, { method: "PUT", body: JSON.stringify({ ...campos, gancho, desenvolvimento, cta }) });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        return setErro(d?.mensagem ?? "Não consegui salvar. Tente de novo.");
      }
      const novo: ConteudoDoVideo = await res.json();
      setConteudo(novo);
      setEstilos(novo.estilos);
      setUltimoSalvo(atual);
      setAviso("Salvo. O prompt abaixo já usa essa fala.");
    } catch (e) {
      setErro(textoDoErro(e, "Não consegui salvar."));
    } finally {
      setOcupado(false);
    }
  }

  const fala = `${gancho} ${desenvolvimento} ${cta}`.trim();
  const longo = palavras(fala) > 32;
  const temPreco = /R\$|\d+[.,]\d{2}\b|\d+\s*(reais|real|conto)\b|\bpor\s+\d/i.test(fala);

  return (
    <div className="grid gap-4">
      <section className="grid gap-3">
        <h3 className="text-sm font-bold">1. Sobre o produto</h3>
        <p className={`text-xs ${SUAVE.textoFraco}`}>Já preenchi pelo nome do anúncio. Mude o que não combinar e toque em Salvar.</p>
        {CAMPOS.map((c) => (
          <div key={c.chave}>
            <label htmlFor={`rt-${c.chave}`} className={SUAVE.rotulo}>
              {c.rotulo}
            </label>
            <input
              id={`rt-${c.chave}`}
              className={SUAVE.campo}
              value={campos[c.chave]}
              maxLength={200}
              onChange={(e) => setCampos({ ...campos, [c.chave]: e.target.value })}
              placeholder={`Ex.: ${c.exemplo}`}
            />
          </div>
        ))}
      </section>

      <section className="grid gap-2">
        <h3 className="text-sm font-bold">2. Escolha o gancho</h3>
        <p className={`text-xs ${SUAVE.textoFraco}`}>O gancho é a dor, nos 3 primeiros segundos, para a pessoa parar de rolar. Depois vem a conveniência e a experiência.</p>
        <div className="flex flex-wrap gap-2">
          {estilos.map((e) => (
            <button
              key={e.chave}
              type="button"
              disabled={ocupado}
              onClick={() => sugerir(e.chave)}
              className={estilo === e.chave ? SUAVE.chipAtivo : SUAVE.chip}
              title={e.disponivel ? undefined : `Preencha ${e.faltaPreencher}`}
            >
              {e.nome}
            </button>
          ))}
        </div>
        <p className={`text-xs ${SUAVE.textoFraco}`}>Tocar num estilo troca o texto abaixo por uma sugestão nova. Estilo sem dado usa o primeiro que tiver.</p>

        <label htmlFor="rt-gancho" className={SUAVE.rotulo}>
          Gancho (3 primeiros segundos)
        </label>
        <textarea id="rt-gancho" className={`${SUAVE.campo} h-20 py-3`} maxLength={400} value={gancho} onChange={(e) => setGancho(e.target.value)} />

        <label htmlFor="rt-desenv" className={SUAVE.rotulo}>
          Desenvolvimento (conveniência e experiência)
        </label>
        <textarea id="rt-desenv" className={`${SUAVE.campo} h-20 py-3`} maxLength={400} value={desenvolvimento} onChange={(e) => setDesenvolvimento(e.target.value)} />

        <label htmlFor="rt-cta" className={SUAVE.rotulo}>
          CTA (chamada para o carrinho)
        </label>
        <input id="rt-cta" className={SUAVE.campo} maxLength={200} value={cta} onChange={(e) => setCta(e.target.value)} />
        {longo && <p className={`text-xs ${SUAVE.seloAviso} rounded-xl p-2`}>A fala passou de 10 segundos (umas 32 palavras). Encurte o desenvolvimento.</p>}
        {temPreco && <p className={`text-xs ${SUAVE.seloAviso} rounded-xl p-2`}>Tire o preço da fala: ele muda no TikTok e o vídeo fica errado.</p>}

        {erro && (
          <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
            {erro}
          </p>
        )}
        {aviso && <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloInfo}`}>{aviso}</p>}
        <button type="button" onClick={salvar} disabled={ocupado} className={SUAVE.botaoPrimario}>
          {ocupado ? "Salvando…" : salvo ? "Salvo ✓" : "Salvar e atualizar o prompt"}
        </button>
      </section>

      <section className="grid gap-3">
        <h3 className="text-sm font-bold">3. Copie para o Flow</h3>
        {!salvo && <p className={`rounded-2xl p-3 text-xs ${SUAVE.seloAviso}`}>Você mudou o texto. Toque em Salvar para o prompt usar a fala nova.</p>}
        <Bloco titulo="Prompt do vídeo (10 segundos)" texto={conteudo.prompt} />
        <Bloco titulo="Legenda" texto={conteudo.legenda} />
        <Bloco titulo="Hashtags" texto={conteudo.hashtags} />
        <ul className={`list-disc space-y-1 pl-5 text-xs ${SUAVE.textoSuave}`}>
          {conteudo.avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
