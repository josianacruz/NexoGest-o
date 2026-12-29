"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import Folha from "./Folha";
import { useEmpresa } from "./EmpresaContext";
import { useTour } from "./TourGuiado";
import { SUAVE } from "./tokens";
import { AJUDA_DAS_TELAS } from "../../lib/ajuda";
import { gruposVisiveis } from "../../lib/menuDoSistema";
import {
  acharConsulta,
  buscarDuvida,
  consultasDaLoja,
  enderecoDaConsulta,
  lerConsulta,
  manualParaIa,
  ramoDaLoja,
  respostasDaLoja,
  sugestoesDaLoja,
  type Consulta,
  type Ramo,
  type RespostaDaAjudaIa,
  type RespostaDaDuvida,
  type ResultadoDaConsulta,
} from "../../lib/buscaDeDuvidas";

// Botão "Tirar dúvida" do cabeçalho, em todos os ramos.
//  - Dúvida de como usar: o sistema procura no próprio manual (perguntas frequentes, tour e dicas do "?"), sem IA.
//    A pergunta não sai do aparelho e não fica guardada.
//  - Consulta dos dados da loja (quanto vendi, quem me deve...): só quando a pessoa toca em Consultar, pela API da
//    própria loja, com o login dela. A API confere a empresa e o módulo; o resultado só aparece na tela.
//  - Com IA (quando existe DeepSeek__ApiKey no servidor): ao tocar em Perguntar, a pergunta vai para o servidor,
//    que tira CPF, telefone, e-mail e nomes de clientes e pergunta à IA usando só este manual. Sem a chave, nada muda.
export function BotaoTirarDuvida() {
  const { empresa } = useEmpresa();
  const { aberto: tourAberto } = useTour();
  const [aberta, setAberta] = useState(false);
  if (!empresa) return null;
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} disabled={tourAberto} aria-label="Tirar dúvida" title="Tirar dúvida" className={`${SUAVE.botaoSecundario} min-h-11 min-w-11 !px-3 !py-2 text-sm font-semibold`}>
        <span aria-hidden="true">🔎</span>
        <span className="hidden sm:inline">Dúvida</span>
      </button>
      {aberta && <JanelaDeDuvida aoFechar={() => setAberta(false)} />}
    </>
  );
}

function hojeNoAparelho(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function JanelaDeDuvida({ aoFechar }: { aoFechar: () => void }) {
  const { empresa, api } = useEmpresa();
  const { passos } = useTour();
  const [texto, setTexto] = useState("");
  const [ia, setIa] = useState<{ ligada: boolean | null; pensando: boolean; pergunta: string; resposta: RespostaDaAjudaIa | null; historico: { pergunta: string; resposta: string }[] }>({
    ligada: null,
    pensando: false,
    pergunta: "",
    resposta: null,
    historico: [],
  });

  const ramo: Ramo = empresa ? ramoDaLoja(empresa.tipoNegocio, empresa.modulos) : "outro";
  const menu = useMemo(() => (empresa ? gruposVisiveis(empresa).flatMap((g) => g.itens.map((i) => ({ href: i.href, rotulo: i.rotulo }))) : []), [empresa]);
  const respostas = useMemo(() => respostasDaLoja(menu, passos, ramo, AJUDA_DAS_TELAS), [menu, passos, ramo]);
  const consultas = useMemo(() => consultasDaLoja(menu), [menu]);
  const achadas = useMemo(() => buscarDuvida(texto, respostas), [texto, respostas]);
  const consultaPedida = useMemo(() => acharConsulta(texto, consultas), [texto, consultas]);
  const sugestoes = useMemo(() => sugestoesDaLoja(ramo, respostas), [ramo, respostas]);

  const digitou = texto.trim().length > 0;
  const respostaDaIa = ia.resposta && ia.pergunta === texto.trim() ? ia.resposta : null;
  const consultaDaIa = respostaDaIa?.consulta ? consultas.find((c) => c.id === respostaDaIa.consulta) ?? null : null;
  const consultaMostrada = consultaDaIa ?? consultaPedida;
  const cartoesDaIa = respostaDaIa?.texto ? (respostaDaIa.ids ?? []).map((id) => respostas.find((r) => r.id === id)).filter((r): r is NonNullable<typeof r> => !!r) : [];

  async function perguntarAIa(e: React.FormEvent) {
    e.preventDefault();
    const pergunta = texto.trim();
    if (!pergunta || ia.ligada === false || ia.pensando) return;
    setIa((atual) => ({ ...atual, pensando: true, pergunta, resposta: null }));
    try {
      const r = await api("/ajuda/perguntar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta, manual: manualParaIa(respostas), consultas: consultas.map((c) => c.id), historico: ia.historico }),
      });
      const dados: RespostaDaAjudaIa = r.ok ? await r.json() : { ligada: true, erro: true };
      setIa((atual) => ({
        ligada: dados.ligada,
        pensando: false,
        pergunta,
        resposta: dados.ligada ? dados : null,
        historico: dados.texto ? [...atual.historico, { pergunta, resposta: dados.texto }].slice(-2) : atual.historico,
      }));
    } catch {
      setIa((atual) => ({ ...atual, pensando: false, pergunta, resposta: { ligada: true, erro: true } }));
    }
  }

  return (
    <Folha titulo="Tirar dúvida" subtitulo="Escreva do seu jeito. A resposta vem do manual do sistema." aoFechar={aoFechar}>
      <form onSubmit={perguntarAIa}>
      <label htmlFor="campo-duvida" className={SUAVE.rotulo}>
        Qual é a sua dúvida?
      </label>
      <div className="flex gap-2">
      <input
        id="campo-duvida"
        type="search"
        autoFocus
        autoComplete="off"
        enterKeyHint="search"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder={ramo === "salao" ? "Ex.: como fecho a conta?" : "Ex.: como cadastro um produto?"}
        className={SUAVE.campo}
      />
      {ia.ligada !== false && (
        <button type="submit" disabled={!digitou || ia.pensando} className={`${SUAVE.botaoPrimario} min-h-11 shrink-0 !px-4 text-sm`}>
          {ia.pensando ? "Pensando…" : "Perguntar"}
        </button>
      )}
      </div>
      {ia.ligada === true && <p className={`mt-1 text-xs ${SUAVE.textoFraco}`}>Respostas com IA. A pergunta vai sem dados dos seus clientes.</p>}
      </form>

      {!digitou && (
        <>
          {consultas.length > 0 && (
            <div className="mt-4">
              <p className={`mb-2 text-xs font-semibold ${SUAVE.textoFraco}`}>Consultar minha loja</p>
              <div className="flex flex-wrap gap-2">
                {consultas.map((c) => (
                  <button key={c.id} type="button" className={SUAVE.chip} onClick={() => setTexto(c.titulo)}>
                    {c.titulo}
                  </button>
                ))}
              </div>
            </div>
          )}
          {sugestoes.length > 0 && (
            <div className="mt-4">
              <p className={`mb-2 text-xs font-semibold ${SUAVE.textoFraco}`}>Perguntas mais comuns</p>
              <div className="flex flex-wrap gap-2">
                {sugestoes.map((s) => (
                  <button key={s.id} type="button" className={SUAVE.chip} onClick={() => setTexto(s.pergunta)}>
                    {s.pergunta}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {digitou && (
        <div className="mt-4 space-y-3" aria-live="polite">
          {respostaDaIa?.texto && (
            <article className="rounded-2xl border border-violet-300 bg-violet-50 p-4 dark:border-violet-300/40 dark:bg-violet-300/10">
              <p className={`mb-1 text-xs font-semibold ${SUAVE.textoFraco}`}>Resposta</p>
              <p className="text-[15px] leading-relaxed">{respostaDaIa.texto}</p>
            </article>
          )}
          {respostaDaIa?.limite && <p className={`rounded-2xl bg-slate-100 p-3 text-sm dark:bg-slate-700/60 ${SUAVE.textoSuave}`}>As perguntas com IA de hoje acabaram. A busca no manual continua funcionando aqui embaixo.</p>}
          {respostaDaIa?.erro && <p className={`rounded-2xl bg-slate-100 p-3 text-sm dark:bg-slate-700/60 ${SUAVE.textoSuave}`}>A IA não respondeu agora. Veja as respostas do manual aqui embaixo.</p>}
          {consultaMostrada && (
            <CartaoDeConsulta key={consultaMostrada.id} consulta={consultaMostrada} rotuloDaTela={menu.find((t) => t.href === consultaMostrada.tela)?.rotulo ?? "a tela"} aoAbrir={aoFechar} api={api} ramo={ramo} />
          )}
          {cartoesDaIa.map((r) => <CartaoDeResposta key={`ia-${r.id}`} resposta={r} principal={false} aoAbrir={aoFechar} />)}
          {respostaDaIa?.texto ? null : achadas.length === 0 && !consultaMostrada ? (
            <p className={`rounded-2xl bg-slate-100 p-4 text-sm dark:bg-slate-700/60 ${SUAVE.textoSuave}`}>
              Não achei isso no manual. Tente com outras palavras, como o nome da tela ou do botão. Você também pode tocar em Tutorial, lá em cima, para ver o passo a passo.
            </p>
          ) : (
            achadas.map((r, i) => <CartaoDeResposta key={r.id} resposta={r} principal={i === 0 && !consultaMostrada} aoAbrir={aoFechar} />)
          )}
        </div>
      )}
    </Folha>
  );
}

type EstadoDaConsulta = { tipo: "parada" } | { tipo: "consultando" } | { tipo: "pronta"; resultado: ResultadoDaConsulta } | { tipo: "erro"; mensagem: string };

function CartaoDeConsulta({
  consulta,
  rotuloDaTela,
  aoAbrir,
  api,
  ramo,
}: {
  consulta: Consulta;
  rotuloDaTela: string;
  aoAbrir: () => void;
  api: (caminho: string, init?: RequestInit) => Promise<Response>;
  ramo: Ramo;
}) {
  const [estado, setEstado] = useState<EstadoDaConsulta>({ tipo: "parada" });

  async function consultar() {
    setEstado({ tipo: "consultando" });
    try {
      const r = await api(enderecoDaConsulta(consulta.id, hojeNoAparelho()));
      if (r.status === 401 || r.status === 403) {
        setEstado({ tipo: "erro", mensagem: "Esta consulta não está liberada para o seu acesso. Peça para a dona da loja." });
        return;
      }
      if (!r.ok) throw new Error(String(r.status));
      setEstado({ tipo: "pronta", resultado: lerConsulta(consulta.id, await r.json(), ramo) });
    } catch {
      setEstado({ tipo: "erro", mensagem: "Não consegui consultar agora. Tente de novo daqui a pouco." });
    }
  }

  return (
    <article className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-300/40 dark:bg-emerald-400/10">
      <p className={`mb-1 text-xs font-semibold ${SUAVE.textoFraco}`}>Consulta dos dados da sua loja</p>
      <h3 className="font-bold leading-snug">{consulta.titulo}</h3>
      {estado.tipo === "parada" && (
        <button type="button" onClick={consultar} className={`${SUAVE.botaoSucesso} mt-3 min-h-11 !py-2 text-sm`}>
          Consultar
        </button>
      )}
      {estado.tipo === "consultando" && <p className={`mt-2 text-sm ${SUAVE.textoSuave}`}>Consultando… A primeira consulta do dia pode levar até 1 minuto.</p>}
      {estado.tipo === "erro" && (
        <>
          <p role="alert" className={`mt-2 text-sm ${SUAVE.textoSuave}`}>
            {estado.mensagem}
          </p>
          <button type="button" onClick={consultar} className={`${SUAVE.botaoSecundario} mt-3 min-h-11 !py-2 text-sm`}>
            Tentar de novo
          </button>
        </>
      )}
      {estado.tipo === "pronta" && (
        <>
          <ul className={`mt-2 space-y-1 text-[15px] leading-relaxed ${SUAVE.textoSuave}`}>
            {estado.resultado.linhas.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          <Link href={consulta.tela} onClick={aoAbrir} className={`${SUAVE.botaoSecundario} mt-3 min-h-11 !py-2 text-sm`}>
            Ver em {rotuloDaTela}
          </Link>
        </>
      )}
    </article>
  );
}

function CartaoDeResposta({ resposta, principal, aoAbrir }: { resposta: RespostaDaDuvida; principal: boolean; aoAbrir: () => void }) {
  return (
    <article className={`rounded-2xl border p-4 ${principal ? "border-violet-300 bg-violet-50 dark:border-violet-300/40 dark:bg-violet-300/10" : "border-slate-200 dark:border-slate-700"}`}>
      {!principal && <p className={`mb-1 text-xs font-semibold ${SUAVE.textoFraco}`}>Talvez seja isto:</p>}
      <h3 className="font-bold leading-snug">{resposta.pergunta}</h3>
      <p className={`mt-1 text-[15px] leading-relaxed ${SUAVE.textoSuave}`}>{resposta.resposta}</p>
      <p className="mt-3 flex flex-wrap items-center gap-1 text-xs font-semibold text-violet-800 dark:text-violet-200" aria-label={`Caminho: ${resposta.caminho.join(", depois ")}`}>
        {resposta.caminho.map((c, i) => (
          <span key={`${c}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden="true">›</span>}
            <span className="rounded-full bg-violet-100 px-2 py-1 dark:bg-violet-300/20">{c}</span>
          </span>
        ))}
      </p>
      <Link href={resposta.href} onClick={aoAbrir} className={`${principal ? SUAVE.botaoPrimario : SUAVE.botaoSecundario} mt-3 min-h-11 !py-2 text-sm`}>
        Ir para a tela
      </Link>
    </article>
  );
}
