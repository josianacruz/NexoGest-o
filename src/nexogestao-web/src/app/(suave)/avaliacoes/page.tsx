"use client";

import { useCallback, useEffect, useState } from "react";
import { API_URL, MODULO_INDISPONIVEL_MSG, moduloIndisponivel, textoDoErro } from "../../../lib/api";
import { criarLinkWhatsAppComTexto } from "../../../lib/whatsapp";
import { useEmpresa } from "../../_suave/EmpresaContext";
import { iniciarAtualizacao } from "../../../lib/atualizarSozinho";
import { RESPOSTA_PADRAO_VER_PESSOALMENTE, mensagemComValor, mensagemVerPessoalmente } from "../../../lib/proximoPassoAvaliacao";
import Folha from "../../_suave/Folha";
import { SUAVE, brl } from "../../_suave/tokens";

type Status = "AguardandoAvaliacao" | "Orcada" | "Agendada" | "Recusada" | "Expirada";

interface Avaliacao {
  id: number;
  token: string;
  status: Status;
  clienteNome: string;
  clienteTelefone: string | null;
  servicoNome: string;
  comentario: string | null;
  valorProposto: number | null;
  duracaoMinutos: number | null;
  respostaDona: string | null;
  validaAte: string | null;
  dataCriacao: string;
  fotoIds: number[];
}

const ETIQUETA: Record<Status, { texto: string; classe: string }> = {
  AguardandoAvaliacao: { texto: "Esperando você", classe: SUAVE.seloAviso },
  Orcada: { texto: "Valor enviado", classe: SUAVE.seloInfo },
  Agendada: { texto: "Agendada", classe: SUAVE.seloOk },
  Recusada: { texto: "Ver pessoalmente", classe: SUAVE.seloNeutro },
  Expirada: { texto: "Orçamento venceu", classe: SUAVE.seloNeutro },
};

const DURACOES = [60, 90, 120, 150, 180, 240, 300, 360];
const textoDuracao = (m: number) => (m % 60 === 0 ? `${m / 60} h` : `${Math.floor(m / 60)} h ${m % 60} min`);

// As fotos só abrem com login: o navegador baixa com o token e mostra a partir da memória (nunca um link público).
function FotoProtegida({ empresaId, avaliacaoId, fotoId, rotulo }: { empresaId: number; avaliacaoId: number; fotoId: number; rotulo: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let endereco: string | null = null;
    let vivo = true;
    const token = localStorage.getItem("nexo_token") ?? "";
    fetch(`${API_URL}/api/empresas/${empresaId}/avaliacoes/${avaliacaoId}/fotos/${fotoId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!b || !vivo) return;
        endereco = URL.createObjectURL(b);
        setUrl(endereco);
      })
      .catch(() => null);
    return () => {
      vivo = false;
      if (endereco) URL.revokeObjectURL(endereco);
    };
  }, [empresaId, avaliacaoId, fotoId]);
  if (!url) return <div className="aspect-square w-full animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-700" aria-label="Carregando foto" />;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${rotulo} em tamanho grande`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={rotulo} className="aspect-square w-full rounded-2xl object-cover" />
    </a>
  );
}

// Tela da dona: pedidos de avaliação por foto. Ela olha as fotos, responde valor e duração (ou "preciso ver
// pessoalmente") e avisa a cliente pelo WhatsApp com o link onde a cliente escolhe o horário.
export default function AvaliacoesPage() {
  const { empresa, api } = useEmpresa();
  const [lista, setLista] = useState<Avaliacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const [aberta, setAberta] = useState<Avaliacao | null>(null);
  const [valor, setValor] = useState("");
  const [duracao, setDuracao] = useState(120);
  const [mensagem, setMensagem] = useState("");
  const [dias, setDias] = useState(7);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const res = await api("/avaliacoes");
      if (moduloIndisponivel(res)) setErroGeral(MODULO_INDISPONIVEL_MSG);
      else if (res.ok) {
        setLista(await res.json());
        setErroGeral(null);
      } else setErroGeral("Não consegui carregar as avaliações. Tente de novo.");
    } catch (e) {
      setErroGeral(textoDoErro(e, "Não consegui carregar as avaliações."));
    } finally {
      setCarregando(false);
    }
  }, [api]);

  useEffect(() => {
    if (!empresa) return;
    carregar();
    // Pedidos novos aparecem sozinhos a cada minuto, sem recarregar a página.
    return iniciarAtualizacao(() => carregar());
  }, [empresa?.id]);

  function abrir(a: Avaliacao) {
    setAberta(a);
    setErroForm(null);
    setValor(a.valorProposto ? String(a.valorProposto).replace(".", ",") : "");
    setDuracao(a.duracaoMinutos ?? 120);
    setMensagem(a.respostaDona ?? "");
    setDias(7);
  }

  function linkDaCliente(a: Avaliacao) {
    return `${window.location.origin}/avaliacao/${a.token}`;
  }

  function avisarNoWhatsApp(a: Avaliacao, v?: number) {
    const nome = a.clienteNome.split(" ")[0];
    const texto =
      a.status === "Recusada"
        ? mensagemVerPessoalmente(nome, a.servicoNome, a.respostaDona, linkDaCliente(a))
        : mensagemComValor(nome, a.servicoNome, brl(v ?? a.valorProposto ?? 0), a.respostaDona, linkDaCliente(a));
    const link = criarLinkWhatsAppComTexto(a.clienteTelefone, texto);
    if (link) window.open(link, "_blank", "noopener,noreferrer");
  }

  async function responder(e: React.FormEvent) {
    e.preventDefault();
    if (!aberta || salvando) return;
    const v = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(v) || v <= 0) return setErroForm("Escreva o valor, por exemplo 280,00.");
    setSalvando(true);
    setErroForm(null);
    try {
      const res = await api(`/avaliacoes/${aberta.id}/responder`, { method: "POST", body: JSON.stringify({ valor: v, duracaoMinutos: duracao, mensagem: mensagem.trim(), diasValidade: dias }) });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        return setErroForm(d?.mensagem ?? "Não consegui salvar a resposta.");
      }
      const atualizada: Avaliacao = { ...aberta, status: "Orcada", valorProposto: v, duracaoMinutos: duracao, respostaDona: mensagem.trim() || null };
      setAberta(null);
      await carregar();
      avisarNoWhatsApp(atualizada, v);
    } catch (err) {
      setErroForm(textoDoErro(err, "Não consegui salvar a resposta. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  async function recusar() {
    if (!aberta || salvando) return;
    setSalvando(true);
    setErroForm(null);
    try {
      const res = await api(`/avaliacoes/${aberta.id}/recusar`, { method: "POST", body: JSON.stringify({ mensagem: mensagem.trim() }) });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        return setErroForm(d?.mensagem ?? "Não consegui salvar.");
      }
      const atualizada: Avaliacao = { ...aberta, status: "Recusada", respostaDona: mensagem.trim() || RESPOSTA_PADRAO_VER_PESSOALMENTE };
      setAberta(null);
      await carregar();
      avisarNoWhatsApp(atualizada);
    } catch (err) {
      setErroForm(textoDoErro(err, "Não consegui salvar. Tente de novo."));
    } finally {
      setSalvando(false);
    }
  }

  if (!empresa) return null;

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Avaliações por foto</h1>
        <p className={`text-sm ${SUAVE.textoSuave}`}>Clientes que mandaram fotos antes de marcar. Responda o valor e avise pelo WhatsApp.</p>
      </div>

      {erroGeral && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erroGeral}
        </p>
      )}
      {carregando ? (
        <p className={SUAVE.textoSuave}>Carregando…</p>
      ) : lista.length === 0 && !erroGeral ? (
        <p className={`rounded-3xl bg-white p-6 text-center text-sm dark:bg-slate-800 ${SUAVE.textoSuave}`}>
          Nenhum pedido ainda. Em Serviços, marque “A cliente manda foto antes” no serviço que precisa de avaliação.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {lista.map((a) => (
            <li key={a.id} className={`${SUAVE.cartaoClicavel} flex flex-col gap-3 p-4`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{a.clienteNome}</p>
                  <p className={`truncate text-sm ${SUAVE.textoFraco}`}>
                    {a.servicoNome} · {new Date(a.dataCriacao).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <span className={`${SUAVE.selo} shrink-0 ${ETIQUETA[a.status].classe}`}>{ETIQUETA[a.status].texto}</span>
              </div>
              {a.fotoIds.length > 0 ? (
                <div className="grid grid-cols-3 gap-2">
                  {a.fotoIds.map((f, i) => (
                    <FotoProtegida key={f} empresaId={empresa.id} avaliacaoId={a.id} fotoId={f} rotulo={`Foto ${i + 1} de ${a.clienteNome}`} />
                  ))}
                </div>
              ) : (
                <p className={`text-xs ${SUAVE.textoFraco}`}>As fotos já foram apagadas (ficam 30 dias).</p>
              )}
              {a.comentario && <p className="text-sm">“{a.comentario}”</p>}
              {a.valorProposto !== null && (
                <p className="text-sm">
                  Valor: <strong>{brl(a.valorProposto)}</strong>
                  {a.duracaoMinutos ? ` · ${textoDuracao(a.duracaoMinutos)}` : ""}
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                {a.status !== "Agendada" && (
                  <button data-ajuda="avaliacao-responder" type="button" onClick={() => abrir(a)} className={`${SUAVE.botaoPrimario} !min-h-11 !py-2`}>
                    {a.status === "AguardandoAvaliacao" ? "Responder" : "Mudar resposta"}
                  </button>
                )}
                {(a.status === "Orcada" || a.status === "Recusada") && a.clienteTelefone && (
                  <button type="button" onClick={() => avisarNoWhatsApp(a)} className={`${SUAVE.botaoSecundario} !min-h-11 !py-2`}>
                    💬 Avisar no WhatsApp
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {aberta && (
        <Folha titulo={`Responder ${aberta.clienteNome}`} subtitulo={aberta.servicoNome} aoFechar={() => setAberta(null)}>
          <form onSubmit={responder} className="grid gap-4">
            <div>
              <label htmlFor="av-valor" className="mb-1.5 block text-sm font-semibold">
                Valor (R$)
              </label>
              <input id="av-valor" className={SUAVE.campo} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value.replace(/[^\d,.]/g, ""))} placeholder="280,00" autoComplete="off" />
            </div>
            <div>
              <label htmlFor="av-duracao" className="mb-1.5 block text-sm font-semibold">
                Quanto tempo leva
              </label>
              <select id="av-duracao" className={SUAVE.campo} value={duracao} onChange={(e) => setDuracao(Number(e.target.value))}>
                {DURACOES.map((d) => (
                  <option key={d} value={d}>
                    {textoDuracao(d)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="av-msg" className="mb-1.5 block text-sm font-semibold">
                Mensagem para a cliente (opcional)
              </label>
              <textarea id="av-msg" className={`${SUAVE.campo} h-24 py-3`} maxLength={500} value={mensagem} onChange={(e) => setMensagem(e.target.value)} placeholder="Ex.: dá para fazer luzes sem descolorir tudo" />
            </div>
            <div>
              <label htmlFor="av-dias" className="mb-1.5 block text-sm font-semibold">
                O valor vale por
              </label>
              <select id="av-dias" className={SUAVE.campo} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
                {[3, 7, 15, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} dias
                  </option>
                ))}
              </select>
            </div>
            {erroForm && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erroForm}
              </p>
            )}
            <button data-ajuda="avaliacao-enviar" type="submit" disabled={salvando} className={SUAVE.botaoPrimario}>
              {salvando ? "Salvando…" : "Enviar valor e avisar no WhatsApp"}
            </button>
            <button type="button" disabled={salvando} onClick={recusar} className={SUAVE.botaoSecundario}>
              Preciso ver pessoalmente
            </button>
          </form>
        </Folha>
      )}
    </main>
  );
}
