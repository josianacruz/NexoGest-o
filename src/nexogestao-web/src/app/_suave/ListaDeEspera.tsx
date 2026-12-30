"use client";

import { useEffect, useState } from "react";
import { criarLinkWhatsAppComTexto, normalizarTelefone } from "../../lib/whatsapp";
import { mascaraTelefone } from "../../lib/campos";
import { separarNomeEslogan } from "../../lib/modulos";
import { PERIODOS_DA_ESPERA, diasParaEscolher, horariosDeMeiaEmMeiaHora, mensagemDaVaga, minutosRestantes, quandoAceita, textoDaOferta } from "../../lib/listaDeEspera";
import { diaEHoraDoLembrete } from "../../lib/lembreteDoDiaAnterior";
import { useEmpresa } from "./EmpresaContext";
import Folha from "./Folha";
import { SUAVE } from "./tokens";

export interface Espera {
  id: number;
  clienteId: number;
  clienteNome: string;
  clienteTelefone: string | null;
  servicoNome: string;
  duracaoMinutos: number;
  dia: string | null;
  horaDe: string | null;
  horaAte: string | null;
  status: "Esperando" | "Oferecida";
  dataCriacao: string;
}

export interface OfertaDaVaga {
  id: number;
  esperaId: number;
  clienteId: number;
  clienteNome: string;
  clienteTelefone: string | null;
  servicoNome: string;
  dataHora: string;
  agendamentoCanceladoId: number | null;
  agendamentoNovoId: number | null;
  status: "Aguardando" | "Aceita" | "Recusada" | "SemResposta" | "Cancelada";
  token: string | null;
  enviadaEm: string | null;
  expiraEm: string | null;
  respondidaEm: string | null;
}

export interface DadosDaEspera {
  esperando: Espera[];
  ofertas: OfertaDaVaga[];
  minutosParaResponder: number;
}

interface Opcao {
  id: number;
  nome: string;
}

const quandoDaVaga = (iso: string) => {
  const { semana, data, hora } = diaEHoraDoLembrete(iso);
  return `${semana} (${data}) às ${hora}`;
};

// Lista de espera do salão. Quem quer um horário que hoje está cheio entra na lista; quando alguém cancela, o sistema
// oferece a vaga para a primeira que cabe, uma por vez. A dona toca em "Enviar" e o WhatsApp abre com a mensagem e o
// link (sem custo, nada sai sozinho). A cliente aceita ou diz que não pode pelo link; se não responde em 1 hora, a vaga
// passa para a próxima. Só aparece para quem tem a Agenda (salão).
export default function ListaDeEspera({ aoMudar, soQuandoTiver = false }: { aoMudar?: () => void; soQuandoTiver?: boolean } = {}) {
  const { empresa, api } = useEmpresa();
  const [dados, setDados] = useState<DadosDaEspera | null>(null);
  const [aberto, setAberto] = useState(false);
  const [incluindo, setIncluindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // Cliente sem celular no cadastro: a dona digita aqui e o botão do WhatsApp aparece já no número dela.
  const [celulares, setCelulares] = useState<Record<number, string>>({});
  const [clientes, setClientes] = useState<Opcao[]>([]);
  const [servicos, setServicos] = useState<Opcao[]>([]);
  const [busca, setBusca] = useState("");
  const [clienteId, setClienteId] = useState<number | null>(null);
  const [novaNome, setNovaNome] = useState("");
  const [novaTelefone, setNovaTelefone] = useState("");
  const [servicoId, setServicoId] = useState("");
  const [dia, setDia] = useState("");
  const [horaDe, setHoraDe] = useState("");
  const [horaAte, setHoraAte] = useState("");
  // Faixa de horário: uma das prontas ou "escolher" (de/até na mão).
  const [periodo, setPeriodo] = useState<string>("qualquer");
  const temAgenda = empresa?.modulos.includes("Agenda");

  const carregar = () =>
    api("/agenda/espera")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && Array.isArray(d.esperando)) setDados(d);
      })
      .catch(() => {
        /* o cartão só não aparece */
      });

  useEffect(() => {
    if (!empresa || !temAgenda) return;
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresa?.id, temAgenda]);

  if (!empresa || !temAgenda || !dados) return null;

  const abertas = dados.ofertas.filter((o) => o.status === "Aguardando");
  const recentes = dados.ofertas.filter((o) => o.status === "Aceita").slice(0, 5);
  if (soQuandoTiver && dados.esperando.length === 0 && abertas.length === 0) return null;

  const nomeLoja = separarNomeEslogan(empresa.nome).nome;
  const origem = typeof window !== "undefined" ? window.location.origin : "";
  const linkDa = (o: OfertaDaVaga) => (o.token ? `${origem}/espera/${o.token}` : "");
  const prazo = (o: OfertaDaVaga) => Math.min(dados.minutosParaResponder, minutosRestantes(o.dataHora) ?? dados.minutosParaResponder);
  const mensagem = (o: OfertaDaVaga) => mensagemDaVaga(o, nomeLoja, linkDa(o), prazo(o));
  const faltaEnviar = abertas.filter((o) => !o.enviadaEm).length;

  function fechar() {
    setAberto(false);
    setIncluindo(false);
    aoMudar?.();
  }

  async function marcarEnviada(o: OfertaDaVaga) {
    if (o.enviadaEm) return;
    setDados((d) => (d ? { ...d, ofertas: d.ofertas.map((x) => (x.id === o.id ? { ...x, enviadaEm: new Date().toISOString() } : x)) } : d));
    await api(`/agenda/espera/ofertas/${o.id}/enviada`, { method: "PUT" }).catch(() => {});
    carregar();
  }

  async function salvarCelular(o: OfertaDaVaga) {
    const numero = (celulares[o.clienteId] ?? "").trim();
    if (!normalizarTelefone(numero)) {
      setErro("Confira o celular: use o DDD e o número, por exemplo (16) 91234-5678.");
      return;
    }
    const ok = await acao(`/clientes/${o.clienteId}/telefone`, { method: "PUT", body: JSON.stringify({ telefone: numero }) }, "Não foi possível salvar o celular.");
    if (ok) setCelulares((c) => ({ ...c, [o.clienteId]: "" }));
  }

  async function acao(caminho: string, init: RequestInit, padrao: string) {
    if (salvando) return false;
    setSalvando(true);
    setErro(null);
    try {
      const r = await api(caminho, init);
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        setErro(j?.mensagem ?? padrao);
        return false;
      }
      await carregar();
      return true;
    } catch {
      setErro(padrao);
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function abrirInclusao() {
    setIncluindo(true);
    setErro(null);
    if (clientes.length === 0 || servicos.length === 0) {
      const [rc, rs] = await Promise.all([api("/clientes"), api("/servicos")]);
      if (rc.ok) setClientes(((await rc.json()) as Opcao[]).map((c) => ({ id: c.id, nome: c.nome })));
      if (rs.ok) setServicos(((await rs.json()) as (Opcao & { ativo?: boolean })[]).filter((s) => s.ativo !== false).map((s) => ({ id: s.id, nome: s.nome })));
    }
  }

  async function incluir() {
    if (salvando) return;
    let id = clienteId;
    if (!id) {
      if (novaNome.trim().length < 2) {
        setErro("Escolha a cliente ou escreva o nome de uma nova.");
        return;
      }
      setSalvando(true);
      const rc = await api("/clientes", { method: "POST", body: JSON.stringify({ nome: novaNome.trim(), telefone: novaTelefone.trim() || null, email: null }) }).catch(() => null);
      setSalvando(false);
      if (!rc?.ok) {
        const j = await rc?.json().catch(() => null);
        setErro(j?.mensagem ?? "Não foi possível cadastrar a cliente.");
        return;
      }
      id = (await rc.json()).id as number;
    }
    if (!servicoId) {
      setErro("Escolha o serviço.");
      return;
    }
    const ok = await acao(
      "/agenda/espera",
      { method: "POST", body: JSON.stringify({ clienteId: id, servicoId: Number(servicoId), dia: dia || null, horaDe: horaDe || null, horaAte: horaAte || null }) },
      "Não foi possível pôr na lista de espera."
    );
    if (ok) {
      setIncluindo(false);
      setClienteId(null);
      setBusca("");
      setNovaNome("");
      setNovaTelefone("");
      setServicoId("");
      setDia("");
      setHoraDe("");
      setHoraAte("");
      setPeriodo("qualquer");
    }
  }

  const achadas = busca.trim().length === 0 ? [] : clientes.filter((c) => c.nome.toLowerCase().includes(busca.trim().toLowerCase())).slice(0, 6);

  return (
    <section aria-label="Lista de espera">
      <button type="button" onClick={() => { setAberto(true); carregar(); }} className={`${SUAVE.cartaoClicavel} flex w-full items-center gap-3 p-4 text-left`}>
        <span className="text-2xl" aria-hidden="true">
          ⏳
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Lista de espera</span>
          <span className={`block text-sm ${SUAVE.textoSuave}`}>
            {dados.esperando.length === 0 ? "Ninguém esperando" : `${dados.esperando.length} ${dados.esperando.length === 1 ? "pessoa esperando" : "pessoas esperando"}`}
            {abertas.length > 0 && ` · ${abertas.length} ${abertas.length === 1 ? "vaga oferecida" : "vagas oferecidas"}`}
          </span>
        </span>
        {faltaEnviar > 0 ? (
          <span className={`${SUAVE.selo} ${SUAVE.seloAviso}`}>Enviar vaga</span>
        ) : abertas.length > 0 ? (
          <span className={`${SUAVE.selo} ${SUAVE.seloInfo}`}>Esperando resposta</span>
        ) : (
          <span className={`${SUAVE.selo} ${SUAVE.seloNeutro}`}>Abrir</span>
        )}
      </button>

      {aberto && (
        <Folha titulo="Lista de espera" subtitulo="A vaga vai para uma pessoa por vez" aoFechar={fechar}>
          <div className="flex min-w-0 flex-col gap-4">
            {erro && (
              <p role="alert" className={`${SUAVE.selo} ${SUAVE.seloErro} justify-center py-2`}>
                {erro}
              </p>
            )}

            {abertas.length > 0 && (
              <div className="flex min-w-0 flex-col gap-2">
                <h3 className="text-sm font-bold">Vagas para oferecer</h3>
                {abertas.map((o) => {
                  const zap = o.token ? criarLinkWhatsAppComTexto(o.clienteTelefone, mensagem(o)) : null;
                  const resta = minutosRestantes(o.expiraEm);
                  return (
                    <div key={o.id} className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-400/10">
                      <p className="font-semibold">{o.clienteNome}</p>
                      <p className={`text-sm ${SUAVE.textoSuave}`}>
                        {o.servicoNome} · {quandoDaVaga(o.dataHora)}
                      </p>
                      <p className={`mt-1 text-xs ${SUAVE.textoFraco}`}>
                        {o.enviadaEm ? (resta !== null ? `Mensagem enviada · ela tem ${resta} min para responder` : "Mensagem enviada") : "Falta enviar a mensagem para ela"}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {zap ? (
                          <a href={zap} target="_blank" rel="noopener noreferrer" onClick={() => marcarEnviada(o)} className={`${SUAVE.botaoPequeno} ${o.enviadaEm ? SUAVE.seloNeutro : SUAVE.seloOk}`}>
                            {o.enviadaEm ? "Enviar de novo" : "Enviar no WhatsApp"}
                          </a>
                        ) : (
                          <div className="flex w-full flex-col gap-2">
                            <p className={`text-xs ${SUAVE.textoFraco}`}>{o.clienteNome.split(" ")[0]} está sem celular no cadastro. Digite e o botão do WhatsApp abre direto no número dela:</p>
                            <div className="flex gap-2">
                              <input
                                className={`${SUAVE.campo} min-w-0 flex-1`}
                                type="tel"
                                inputMode="tel"
                                placeholder="(16) 99999-9999"
                                aria-label={`Celular de ${o.clienteNome}`}
                                value={celulares[o.clienteId] ?? ""}
                                onChange={(e) => setCelulares((c) => ({ ...c, [o.clienteId]: mascaraTelefone(e.target.value) }))}
                              />
                              <button type="button" disabled={salvando} onClick={() => salvarCelular(o)} className={`${SUAVE.botaoPequeno} ${SUAVE.seloOk} shrink-0`}>
                                Salvar
                              </button>
                            </div>
                            {o.token && (
                              <a href={`https://api.whatsapp.com/send?text=${encodeURIComponent(mensagem(o))}`} target="_blank" rel="noopener noreferrer" onClick={() => marcarEnviada(o)} className={`text-xs font-semibold underline underline-offset-2 ${SUAVE.textoSuave}`}>
                                Ou abrir o WhatsApp e escolher o contato
                              </a>
                            )}
                          </div>
                        )}
                        <button type="button" disabled={salvando} onClick={() => acao(`/agenda/espera/ofertas/${o.id}/pular`, { method: "POST" }, "Não foi possível passar para a próxima.")} className={`${SUAVE.botaoPequeno} ${SUAVE.seloNeutro}`}>
                          Passar para a próxima
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold">Esperando um horário</h3>
                {!incluindo && (
                  <button type="button" onClick={abrirInclusao} className={`${SUAVE.botaoPequeno} ${SUAVE.seloOk}`}>
                    + Pôr na lista
                  </button>
                )}
              </div>

              {incluindo && (
                <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
                  <div>
                    <label className={SUAVE.rotulo} htmlFor="espera-cliente">
                      Cliente
                    </label>
                    {clienteId ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{clientes.find((c) => c.id === clienteId)?.nome}</span>
                        <button type="button" onClick={() => setClienteId(null)} className={`${SUAVE.botaoPequeno} ${SUAVE.seloNeutro}`}>
                          Trocar
                        </button>
                      </div>
                    ) : (
                      <>
                        <input id="espera-cliente" className={SUAVE.campo} placeholder="Buscar pelo nome" value={busca} onChange={(e) => { setBusca(e.target.value); setNovaNome(e.target.value); }} autoComplete="off" />
                        {achadas.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-2">
                            {achadas.map((c) => (
                              <button key={c.id} type="button" onClick={() => setClienteId(c.id)} className={SUAVE.chip}>
                                {c.nome}
                              </button>
                            ))}
                          </div>
                        )}
                        {busca.trim().length >= 2 && (
                          <div className="mt-2">
                            <p className={`text-xs ${SUAVE.textoFraco}`}>Cliente nova? Ela entra com este nome. Celular para mandar a vaga:</p>
                            <input className={`${SUAVE.campo} mt-1`} inputMode="tel" placeholder="(16) 99999-9999" value={novaTelefone} onChange={(e) => setNovaTelefone(e.target.value)} aria-label="Celular da cliente nova" />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <div>
                    <label className={SUAVE.rotulo} htmlFor="espera-servico">
                      Serviço
                    </label>
                    <select id="espera-servico" className={SUAVE.campo} value={servicoId} onChange={(e) => setServicoId(e.target.value)}>
                      <option value="">Escolha</option>
                      {servicos.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <p className={SUAVE.rotulo} id="espera-dia">
                      Dia
                    </p>
                    <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-labelledby="espera-dia">
                      <button type="button" role="radio" aria-checked={dia === ""} onClick={() => setDia("")} className={`${dia === "" ? SUAVE.chipAtivo : SUAVE.chip} shrink-0`}>
                        Qualquer dia
                      </button>
                      {diasParaEscolher().map((d) => (
                        <button key={d.chave} type="button" role="radio" aria-checked={dia === d.chave} onClick={() => setDia(d.chave)} className={`${dia === d.chave ? SUAVE.chipAtivo : SUAVE.chip} shrink-0`}>
                          {d.rotulo}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className={SUAVE.rotulo} id="espera-horario">
                      Horário que ela pode
                    </p>
                    <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="espera-horario">
                      {PERIODOS_DA_ESPERA.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          role="radio"
                          aria-checked={periodo === p.id}
                          onClick={() => {
                            setPeriodo(p.id);
                            setHoraDe(p.de);
                            setHoraAte(p.ate);
                          }}
                          className={periodo === p.id ? SUAVE.chipAtivo : SUAVE.chip}
                        >
                          {p.rotulo}
                        </button>
                      ))}
                      <button type="button" role="radio" aria-checked={periodo === "escolher"} onClick={() => setPeriodo("escolher")} className={periodo === "escolher" ? SUAVE.chipAtivo : SUAVE.chip}>
                        Escolher
                      </button>
                    </div>
                    {periodo === "escolher" && (
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <div className="min-w-0">
                          <label className={SUAVE.rotulo} htmlFor="espera-de">
                            A partir das
                          </label>
                          <select id="espera-de" className={SUAVE.campo} value={horaDe} onChange={(e) => setHoraDe(e.target.value)}>
                            <option value="">Qualquer</option>
                            {horariosDeMeiaEmMeiaHora().map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="min-w-0">
                          <label className={SUAVE.rotulo} htmlFor="espera-ate">
                            Até as
                          </label>
                          <select id="espera-ate" className={SUAVE.campo} value={horaAte} onChange={(e) => setHoraAte(e.target.value)}>
                            <option value="">Qualquer</option>
                            {horariosDeMeiaEmMeiaHora().map((h) => (
                              <option key={h} value={h}>
                                {h}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={salvando} onClick={incluir} className={SUAVE.botaoPrimario}>
                      {salvando ? "Salvando…" : "Pôr na lista"}
                    </button>
                    <button type="button" onClick={() => { setIncluindo(false); setErro(null); }} className={SUAVE.botaoSecundario}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              {dados.esperando.length === 0 && !incluindo ? (
                <p className={`text-sm ${SUAVE.textoSuave}`}>Ninguém esperando. Quando uma cliente quiser um horário que está cheio, ponha ela aqui.</p>
              ) : (
                <ol className="flex min-w-0 flex-col gap-2">
                  {dados.esperando.map((e, i) => (
                    <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3 dark:bg-slate-700/40">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-violet-100 text-sm font-bold text-violet-900 dark:bg-violet-300/20 dark:text-violet-50">{i + 1}º</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{e.clienteNome}</p>
                        <p className={`truncate text-sm ${SUAVE.textoSuave}`}>
                          {e.servicoNome} · {quandoAceita(e)}
                        </p>
                        {e.status === "Oferecida" && <span className={`${SUAVE.selo} ${SUAVE.seloAviso} mt-1`}>Com uma vaga oferecida</span>}
                      </div>
                      <button type="button" disabled={salvando} onClick={() => acao(`/agenda/espera/${e.id}`, { method: "DELETE" }, "Não foi possível tirar da lista.")} className={`${SUAVE.botaoPequeno} ${SUAVE.seloNeutro} shrink-0`}>
                        Tirar
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {recentes.length > 0 && (
              <div className="flex min-w-0 flex-col gap-1">
                <h3 className="text-sm font-bold">Entraram no lugar (últimos 7 dias)</h3>
                {recentes.map((o) => (
                  <p key={o.id} className={`text-sm ${SUAVE.textoSuave}`}>
                    {o.clienteNome} · {quandoDaVaga(o.dataHora)} · {textoDaOferta(o.status)}
                  </p>
                ))}
              </div>
            )}

            <p className={`text-xs ${SUAVE.textoFraco}`}>
              A mensagem diz que é automática e leva só o nome, o dia e a hora. Se ela não responder em {dados.minutosParaResponder} minutos, a vaga passa para a próxima da lista.
            </p>
          </div>
        </Folha>
      )}
    </section>
  );
}
