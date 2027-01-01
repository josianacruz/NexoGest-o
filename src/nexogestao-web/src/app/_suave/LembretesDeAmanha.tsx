"use client";

import { useEffect, useState } from "react";
import { criarLinkWhatsAppComTexto } from "../../lib/whatsapp";
import { separarNomeEslogan } from "../../lib/modulos";
import { mensagemDoLembrete, respostaDaCliente } from "../../lib/lembreteDoDiaAnterior";
import { useEmpresa } from "./EmpresaContext";
import Folha from "./Folha";
import { SELO_STATUS, SUAVE, TEXTO_STATUS, horaDoAgendamento } from "./tokens";

interface Lembrete {
  id: number;
  clienteNome: string;
  clienteTelefone: string | null;
  servicoNome: string;
  dataHora: string;
  status: string;
  token: string | null;
  lembreteEnviadoEm: string | null;
  respostaCliente: string | null;
}

// Lembretes de amanhã: quem tem horário amanhã, com um toque por cliente. O WhatsApp abre com a mensagem pronta e um
// link só dela, onde a cliente confirma, remarca ou cancela sozinha (a agenda e o sininho mostram na hora).
// Nada é enviado sozinho (sem custo): a dona toca em "Avisar" e só confirma o envio no próprio WhatsApp.
// O "já avisei" fica guardado no servidor, então vale no celular e no computador.
export default function LembretesDeAmanha({ aoMudar }: { aoMudar?: () => void } = {}) {
  const { empresa, api } = useEmpresa();
  const [lista, setLista] = useState<Lembrete[]>([]);
  const [aberto, setAberto] = useState(false);
  const [copiado, setCopiado] = useState<number | null>(null);
  const temAgenda = empresa?.modulos.includes("Agenda");

  const carregar = () =>
    api(`/agendamentos/lembretes/amanha`)
      .then((r) => (r.ok ? r.json() : null))
      .then((dados) => {
        if (Array.isArray(dados)) setLista(dados);
      })
      .catch(() => {
        /* o cartão só não aparece */
      });

  useEffect(() => {
    if (!empresa || !temAgenda) return;
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa?.id, temAgenda]);

  if (!empresa || !temAgenda || lista.length === 0) return null;

  const nomeLoja = separarNomeEslogan(empresa.nome).nome;
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const linkDo = (l: Lembrete) => (l.token ? `${origem}/lembrete/${l.token}` : "");
  const faltam = lista.filter((l) => l.status !== "Cancelado" && !l.lembreteEnviadoEm && !l.respostaCliente).length;
  const confirmadas = lista.filter((l) => l.status === "Confirmado").length;

  function marcar(l: Lembrete) {
    setLista((atual) => atual.map((x) => (x.id === l.id ? { ...x, lembreteEnviadoEm: new Date().toISOString() } : x)));
    api(`/agendamentos/lembretes/${l.id}/enviado`, { method: "PUT" }).catch(() => {});
  }

  async function copiar(l: Lembrete) {
    try {
      await navigator.clipboard.writeText(mensagemDoLembrete(l, nomeLoja, linkDo(l)));
      setCopiado(l.id);
      marcar(l);
    } catch {
      /* sem área de transferência: nada muda */
    }
  }

  return (
    <section aria-label="Lembretes de amanhã">
      <button type="button" onClick={() => { setAberto(true); carregar(); }} className={`${SUAVE.cartaoClicavel} flex w-full items-center gap-3 p-4 text-left`}>
        <span className="text-2xl" aria-hidden="true">
          🔔
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Lembretes de amanhã</span>
          <span className={`block text-sm ${SUAVE.textoSuave}`}>
            {lista.length} {lista.length === 1 ? "horário" : "horários"} amanhã
            {confirmadas > 0 && ` · ${confirmadas} ${confirmadas === 1 ? "confirmou" : "confirmaram"}`}
            {faltam === 0 ? " · todas avisadas ✓" : ` · ${faltam} ${faltam === 1 ? "falta avisar" : "faltam avisar"}`}
          </span>
        </span>
        <span className={`${SUAVE.selo} ${faltam === 0 ? SUAVE.seloOk : SUAVE.seloAviso}`}>{faltam === 0 ? "Pronto" : "Avisar"}</span>
      </button>

      {aberto && (
        <Folha
          titulo="Lembretes de amanhã"
          subtitulo="Toque em Avisar: o WhatsApp abre com a mensagem e o link para a cliente confirmar, remarcar ou cancelar"
          aoFechar={() => { setAberto(false); aoMudar?.(); }}
        >
          <ul className="grid gap-2 overflow-y-auto px-5 pb-5 pt-3">
            {lista.map((l) => {
              const cancelada = l.status === "Cancelado";
              const zap = !cancelada && l.token ? criarLinkWhatsAppComTexto(l.clienteTelefone, mensagemDoLembrete(l, nomeLoja, linkDo(l))) : null;
              const avisada = !!l.lembreteEnviadoEm;
              const resposta = respostaDaCliente(l.respostaCliente);
              return (
                <li key={l.id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-700/40">
                  <span className={`grid h-12 w-14 shrink-0 place-items-center rounded-xl bg-violet-100 text-sm font-bold text-violet-900 dark:bg-violet-300/20 dark:text-violet-50 ${cancelada ? "line-through opacity-60" : ""}`}>
                    {horaDoAgendamento(l.dataHora)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{l.clienteNome}</p>
                    <p className={`truncate text-sm ${SUAVE.textoSuave}`}>{l.servicoNome}</p>
                    <span className="mt-1 flex flex-wrap gap-1">
                      <span className={`${SUAVE.selo} ${SELO_STATUS[l.status] ?? SUAVE.seloNeutro}`}>{TEXTO_STATUS[l.status] ?? l.status}</span>
                      {resposta && <span className={`${SUAVE.selo} ${SUAVE.seloInfo}`}>{resposta}</span>}
                      {!resposta && avisada && !cancelada && <span className={`${SUAVE.selo} ${SUAVE.seloNeutro}`}>Lembrete enviado</span>}
                    </span>
                  </div>
                  {cancelada ? null : zap ? (
                    <a href={zap} target="_blank" rel="noopener noreferrer" onClick={() => marcar(l)} className={`${SUAVE.botaoPequeno} shrink-0 ${avisada ? SUAVE.seloNeutro : SUAVE.seloOk}`}>
                      {avisada ? "Avisar de novo" : "Avisar"}
                    </a>
                  ) : l.token ? (
                    <button type="button" onClick={() => copiar(l)} className={`${SUAVE.botaoPequeno} shrink-0 ${SUAVE.seloAviso}`} title="Cliente sem WhatsApp válido: copie a mensagem com o link">
                      {copiado === l.id ? "Copiado ✓" : "Copiar mensagem"}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Folha>
      )}
    </section>
  );
}
