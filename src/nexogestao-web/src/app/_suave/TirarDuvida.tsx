"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Folha from "./Folha";
import { useEmpresa } from "./EmpresaContext";
import { useTour } from "./TourGuiado";
import { useGuia } from "./GuiaNaTela";
import { SUAVE } from "./tokens";
import { AJUDA_DAS_TELAS } from "../../lib/ajuda";
import { gruposVisiveis } from "../../lib/menuDoSistema";
import { obterNomeDoUsuario } from "../../lib/auth";
import { criarLinkWhatsAppComTexto } from "../../lib/whatsapp";
import {
  acharConsulta,
  buscarDuvida,
  consultasDaLoja,
  conversaSocial,
  enderecoDaConsulta,
  fala,
  lerConsulta,
  manualParaIa,
  mensagemParaOSuporte,
  perguntaSobreEstaTela,
  ramoDaLoja,
  respostasDaTela,
  respostasDaLoja,
  saudacao,
  sugestoesDaLoja,
  type Consulta,
  type PassoGuiado,
  type RespostaDaDuvida,
  type Ramo,
  type RespostaDaAjudaIa,
} from "../../lib/buscaDeDuvidas";

// "Tirar dúvida" do cabeçalho, em todos os ramos, como uma conversa: a pessoa escreve e a ajuda responde em balões.
//  - Com IA (quando existe DeepSeek__ApiKey no servidor): a pergunta vai para o servidor, que tira CPF, telefone,
//    e-mail e nomes de clientes e pergunta à IA usando só o manual do sistema. As duas últimas trocas vão junto,
//    para entender "e no Pix?".
//  - Sem a chave, sem saldo ou fora do ar: a resposta sai do manual, pela busca grátis que roda no aparelho.
//  - Números da loja (quanto vendi, quem me deve...): a consulta roda pela API da própria loja, com o login de quem
//    está usando, e a resposta só aparece na tela. Esses dados nunca vão para a IA.
//  - Jeito de falar: como uma atendente simpática, variando as palavras. Ela é a assistente do NexoGestão e nunca diz
//    que é uma pessoa. Quando não sabe, diz que não sabe (nunca inventa botão) e oferece o WhatsApp do suporte.
//  - Abre por cima da tela em que a pessoa está e sabe qual é ("como faço aqui?"). O botão "Me mostra na tela" fecha a
//    conversa e aponta os botões de verdade, um passo de cada vez (GuiaNaTela), para ela não precisar decorar.
//  - A conversa fica guardada na memória do aparelho enquanto o sistema está aberto (não vai para o servidor).
export function BotaoTirarDuvida() {
  const { empresa } = useEmpresa();
  const { aberto: tourAberto } = useTour();
  const [aberta, setAberta] = useState(false);
  if (!empresa) return null;
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} disabled={tourAberto} aria-label="Tirar dúvida" title="Tirar dúvida" className={`${SUAVE.botaoSecundario} min-h-11 min-w-11 !px-3 !py-2 text-sm font-semibold`}>
        <span aria-hidden="true">💬</span>
        <span className="hidden sm:inline">Dúvida</span>
      </button>
      {aberta && <ConversaDeAjuda aoFechar={() => setAberta(false)} />}
    </>
  );
}

function hojeNoAparelho(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Mensagem {
  id: number;
  quem: "voce" | "ajuda";
  texto: string;
  linhas?: string[]; // resultado de uma consulta da loja
  caminho?: string[]; // caminho dos botões
  ir?: { href: string; rotulo: string }; // botão para abrir a tela
  suporte?: string; // link do WhatsApp do suporte, com a pergunta escrita
  sugestoes?: string[]; // perguntas que a pessoa pode tocar para mandar
  guia?: { href: string; titulo: string; passos: PassoGuiado[] }; // "Me mostra na tela"
}

// Conversa guardada só na memória (por loja), para continuar de onde parou ao abrir de novo.
interface ConversaGuardada {
  mensagens: Mensagem[];
  historico: { pergunta: string; resposta: string }[];
  proximoId: number;
  tela: string;
}
const conversas = new Map<number, ConversaGuardada>();

function ConversaDeAjuda({ aoFechar }: { aoFechar: () => void }) {
  const { empresa, api } = useEmpresa();
  const { passos } = useTour();
  const { guiar } = useGuia();
  const tela = usePathname() ?? "";

  const ramo: Ramo = empresa ? ramoDaLoja(empresa.tipoNegocio, empresa.modulos) : "outro";
  const menu = useMemo(() => (empresa ? gruposVisiveis(empresa).flatMap((g) => g.itens.map((i) => ({ href: i.href, rotulo: i.rotulo }))) : []), [empresa]);
  const respostas = useMemo(() => respostasDaLoja(menu, passos, ramo, AJUDA_DAS_TELAS), [menu, passos, ramo]);
  const consultas = useMemo(() => consultasDaLoja(menu), [menu]);
  const rotuloDe = (href: string) => menu.find((t) => t.href === href)?.rotulo ?? "a tela";
  const daTela = useMemo(() => respostasDaTela(tela, respostas), [tela, respostas]);
  const nomeDaTela = menu.find((t) => t.href === tela)?.rotulo ?? null;

  const comeco = useMemo<Mensagem>(() => {
    const ola = saudacao(obterNomeDoUsuario(), new Date().getHours());
    // Numa tela com ajuda, as primeiras sugestões são dela.
    if (daTela.length > 0 && nomeDaTela)
      return { id: 0, quem: "ajuda", texto: `${ola}\n\nVocê está em ${nomeDaTela}. Quer que eu te mostre como fazer alguma destas coisas aqui?`, sugestoes: [...daTela.slice(0, 3).map((r) => r.pergunta), ...consultas.slice(0, 1).map((c) => c.titulo)] };
    const exemplos = [...consultas.slice(0, 2).map((c) => c.titulo), ...sugestoesDaLoja(ramo, respostas).slice(0, 2).map((s) => s.pergunta)];
    return { id: 0, quem: "ajuda", texto: ola, sugestoes: exemplos };
  }, [consultas, respostas, ramo, daTela, nomeDaTela]);
  const linkDoSuporte = (pergunta: string) => criarLinkWhatsAppComTexto(empresa?.acesso?.whatsAppSuporte, mensagemParaOSuporte(empresa?.nome, pergunta)) ?? undefined;

  const guardada = empresa ? conversas.get(empresa.id) : undefined;
  const [mensagens, setMensagens] = useState<Mensagem[]>(() => {
    const antigas = guardada?.mensagens ?? [];
    // Voltou para a conversa em outra tela: avisa onde está e o que dá para fazer nela.
    if (antigas.length > 0 && guardada!.tela !== tela && daTela.length > 0 && nomeDaTela)
      return [...antigas, { id: guardada!.proximoId++, quem: "ajuda", texto: `Agora você está em ${nomeDaTela}. Posso te mostrar:`, sugestoes: daTela.slice(0, 3).map((r) => r.pergunta) }];
    return antigas;
  });
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [iaLigada, setIaLigada] = useState<boolean | null>(null);
  const historico = useRef<{ pergunta: string; resposta: string }[]>(guardada?.historico ?? []);
  const proximoId = useRef(guardada?.proximoId ?? 1);
  const fim = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);

  const todas = [comeco, ...mensagens];

  // Guarda a conversa a cada mensagem, para continuar ao abrir de novo.
  useEffect(() => {
    if (empresa) conversas.set(empresa.id, { mensagens, historico: historico.current, proximoId: proximoId.current, tela });
  }, [empresa, mensagens, tela]);

  const guiaDe = (r: RespostaDaDuvida | undefined) => (r && r.passos && r.passos.length > 0 ? { href: r.href, titulo: r.pergunta, passos: r.passos } : undefined);
  const mostrarNaTela = (g: NonNullable<Mensagem["guia"]>) => {
    aoFechar();
    guiar(g);
  };
  useEffect(() => {
    fim.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [mensagens.length, pensando]);

  const novo = (m: Omit<Mensagem, "id">): Mensagem => ({ ...m, id: proximoId.current++ });

  // Roda a consulta pela API da própria loja e devolve a mensagem com o resultado (os números não vão para a IA).
  async function responderComConsulta(consulta: Consulta, frase?: string): Promise<Mensagem> {
    try {
      const r = await api(enderecoDaConsulta(consulta.id, hojeNoAparelho()));
      if (r.status === 401 || r.status === 403) return novo({ quem: "ajuda", texto: "Essa consulta não está liberada para o seu acesso. Peça para a dona da loja." });
      if (!r.ok) throw new Error(String(r.status));
      const resultado = lerConsulta(consulta.id, await r.json(), ramo);
      return novo({ quem: "ajuda", texto: frase ?? fala.antesDaConsulta(proximoId.current), linhas: resultado.linhas, ir: { href: consulta.tela, rotulo: `Ver em ${rotuloDe(consulta.tela)}` } });
    } catch {
      return novo({ quem: "ajuda", texto: "Não consegui buscar os números agora. Tente de novo daqui a pouco." });
    }
  }

  // Resposta sem IA: consulta pronta ou o melhor trecho do manual, com outras opções para tocar.
  async function responderSemIa(pergunta: string, aviso?: string): Promise<Mensagem> {
    const consulta = acharConsulta(pergunta, consultas);
    if (consulta) return responderComConsulta(consulta);
    const achadas = buscarDuvida(pergunta, respostas, 3, tela);
    const antes = aviso ? `${aviso} ` : "";
    const n = proximoId.current;
    if (achadas.length === 0 && perguntaSobreEstaTela(pergunta) && daTela.length > 0)
      return novo({ quem: "ajuda", texto: `${antes}Aqui em ${nomeDaTela ?? "esta tela"} eu posso te mostrar o passo a passo destas coisas. Qual delas?`, sugestoes: daTela.map((r) => r.pergunta) });
    if (achadas.length === 0) return naoSei(pergunta, `${antes}${fala.naoAchei(n)}`);
    const [melhor, ...outras] = achadas;
    const guia = guiaDe(melhor);
    return novo({
      quem: "ajuda",
      texto: guia ? `${antes}${fala.abertura(n)} ${melhor.resposta} Se quiser, eu te mostro na tela, um passo de cada vez.` : `${antes}${fala.abertura(n)} ${melhor.resposta} ${fala.convite(n)}`,
      caminho: melhor.caminho,
      ir: guia ? undefined : { href: melhor.href, rotulo: "Me leva lá" },
      guia,
      sugestoes: outras.map((o) => o.pergunta),
    });
  }

  // Quando não sabe: fala com sinceridade, oferece assuntos que sabe e o WhatsApp do suporte com a pergunta escrita.
  function naoSei(pergunta: string, texto: string): Mensagem {
    return novo({ quem: "ajuda", texto, suporte: linkDoSuporte(pergunta), sugestoes: sugestoesDaLoja(ramo, respostas).slice(0, 3).map((s) => s.pergunta) });
  }

  async function responderComIa(pergunta: string): Promise<Mensagem | null> {
    try {
      const r = await api("/ajuda/perguntar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta, manual: manualParaIa(respostas), consultas: consultas.map((c) => c.id), historico: historico.current }),
      });
      const dados: RespostaDaAjudaIa = r.ok ? await r.json() : { ligada: true, erro: true };
      setIaLigada(dados.ligada);
      if (!dados.ligada) return null;
      if (dados.limite) return responderSemIa(pergunta, "As perguntas com IA de hoje acabaram, então busquei no manual.");
      if (dados.erro || !dados.texto) return responderSemIa(pergunta);
      historico.current = [...historico.current, { pergunta, resposta: dados.texto }].slice(-2);
      const consulta = dados.consulta ? consultas.find((c) => c.id === dados.consulta) : undefined;
      if (consulta) return responderComConsulta(consulta, dados.texto);
      if (dados.naoSei) return naoSei(pergunta, dados.texto);
      const usado = (dados.ids ?? []).map((id) => respostas.find((x) => x.id === id)).find((x): x is NonNullable<typeof x> => !!x);
      const guia = guiaDe(usado);
      return novo({ quem: "ajuda", texto: dados.texto, caminho: usado?.caminho, ir: usado && !guia ? { href: usado.href, rotulo: "Me leva lá" } : undefined, guia });
    } catch {
      return null;
    }
  }

  async function mandar(pergunta: string) {
    const limpa = pergunta.trim();
    if (!limpa || pensando) return;
    setTexto("");
    setMensagens((m) => [...m, novo({ quem: "voce", texto: limpa })]);
    setPensando(true);
    const inicio = Date.now();
    const social = conversaSocial(limpa, proximoId.current);
    // "Como faço aqui?" é sobre a tela aberta: quem sabe qual é a tela é o aparelho, então responde sem IA.
    const sobreATela = perguntaSobreEstaTela(limpa) && daTela.length > 0;
    const resposta = social ? novo({ quem: "ajuda", texto: social }) : ((iaLigada !== false && !sobreATela ? await responderComIa(limpa) : null) ?? (await responderSemIa(limpa)));
    // Um instante de "digitando…", como numa conversa de verdade.
    const espera = 700 - (Date.now() - inicio);
    if (espera > 0) await new Promise((ok) => setTimeout(ok, espera));
    setMensagens((m) => [...m, resposta]);
    setPensando(false);
    campo.current?.focus();
  }

  return (
    <Folha titulo="Assistente do NexoGestão" subtitulo={iaLigada ? "Com IA, sem dados dos seus clientes" : "Pergunte do seu jeito"} aoFechar={aoFechar}>
      <div className="flex h-[min(70vh,560px)] flex-col">
        <div className="flex-1 space-y-3 overflow-y-auto pb-2" aria-live="polite">
          {todas.map((m) => (
            <Balao key={m.id} mensagem={m} aoTocarSugestao={mandar} aoAbrir={aoFechar} aoMostrar={mostrarNaTela} />
          ))}
          {pensando && (
            <div className="flex">
              <p className={`rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3 text-sm italic dark:bg-slate-700/70 ${SUAVE.textoSuave}`}>digitando…</p>
            </div>
          )}
          <div ref={fim} />
        </div>
        <form
          className="flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-700"
          onSubmit={(e) => {
            e.preventDefault();
            mandar(texto);
          }}
        >
          <label htmlFor="campo-duvida" className="sr-only">
            Escreva a sua dúvida
          </label>
          <input
            id="campo-duvida"
            ref={campo}
            type="text"
            autoFocus
            autoComplete="off"
            enterKeyHint="send"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escreva sua pergunta…"
            className={SUAVE.campo}
          />
          <button type="submit" disabled={!texto.trim() || pensando} aria-label="Mandar pergunta" className={`${SUAVE.botaoPrimario} min-h-11 min-w-11 shrink-0 !px-4 text-base`}>
            ➤
          </button>
        </form>
      </div>
    </Folha>
  );
}

function Balao({ mensagem: m, aoTocarSugestao, aoAbrir, aoMostrar }: { mensagem: Mensagem; aoTocarSugestao: (p: string) => void; aoAbrir: () => void; aoMostrar: (g: NonNullable<Mensagem["guia"]>) => void }) {
  if (m.quem === "voce")
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-violet-200 px-4 py-2.5 text-[15px] text-violet-950 dark:bg-violet-300/30 dark:text-violet-50">{m.texto}</p>
      </div>
    );
  return (
    <div className="flex flex-col items-start gap-2">
      <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-slate-100 px-4 py-3 text-[15px] leading-relaxed dark:bg-slate-700/70">
        <p className="whitespace-pre-wrap">{m.texto}</p>
        {m.linhas && (
          <ul className="mt-2 space-y-1">
            {m.linhas.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
        {m.caminho && m.caminho.length > 1 && (
          <p className="mt-2 flex flex-wrap items-center gap-1 text-xs font-semibold text-violet-800 dark:text-violet-200" aria-label={`Caminho: ${m.caminho.join(", depois ")}`}>
            {m.caminho.map((c, i) => (
              <span key={`${c}-${i}`} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden="true">›</span>}
                <span className="rounded-full bg-white px-2 py-1 dark:bg-slate-800">{c}</span>
              </span>
            ))}
          </p>
        )}
        {(m.ir || m.suporte || m.guia) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {m.guia && (
              <button type="button" onClick={() => aoMostrar(m.guia!)} className={`${SUAVE.botaoPrimario} min-h-11 !py-2 text-sm`}>
                <span aria-hidden="true">👆</span> Me mostra na tela
              </button>
            )}
            {m.ir && (
              <Link href={m.ir.href} onClick={aoAbrir} className={`${SUAVE.botaoSecundario} min-h-11 !bg-white !py-2 text-sm dark:!bg-slate-800`}>
                {m.ir.rotulo}
              </Link>
            )}
            {m.suporte && (
              <a href={m.suporte} target="_blank" rel="noopener noreferrer" className={`${SUAVE.botaoSucesso} min-h-11 !py-2 text-sm`}>
                Falar com o suporte
              </a>
            )}
          </div>
        )}
      </div>
      {m.sugestoes && m.sugestoes.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label={m.id === 0 ? "Atalhos" : fala.talvez(m.id)}>
          {m.sugestoes.map((s) => (
            <button key={s} type="button" className={`${SUAVE.chip} !min-h-10 !py-1.5 text-left`} onClick={() => aoTocarSugestao(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
