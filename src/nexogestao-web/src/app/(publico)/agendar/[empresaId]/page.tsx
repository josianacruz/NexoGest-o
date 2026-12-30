"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { brl, type ServicoPublico } from "../../../../lib/chic";
import { normalizarTelefone } from "../../../../lib/whatsapp";
import VitrineStories from "../../../_suave/VitrineStories";
import { E } from "../../_estilo";
import {
  buscarPagina,
  carregarHorarios,
  confirmarAgendamento,
  esquecerHorarios,
  horariosEmCache,
  paginaEmCache,
  preBuscarHorarios,
  promocoesNoAr,
  diaLongo,
  diaSemanaCurto,
  proximosDias,
  type Loja,
  type PromocaoPublica,
} from "../../_dados";
import Sucesso, { type Reserva } from "./Sucesso";
import EnvioDeFotos from "./EnvioDeFotos";
import NaGeladeira from "./NaGeladeira";
import ListaDeEspera from "./ListaDeEspera";
import { filtrarNomeDePessoa, mascaraTelefone } from "../../../../lib/campos";

type Passo = 1 | 2 | 3;
// Serviço com o preço que a cliente realmente paga: o promocional, se houver promoção no ar.
type ServicoVenda = ServicoPublico & { promo?: PromocaoPublica };
const CHAVE_CLIENTE = "nexo_cliente_publico"; // nome e celular ficam só neste aparelho, para a próxima reserva ser mais rápida

// Agendamento público em 3 passos: serviço → dia e horário → nome e WhatsApp. Feito para o polegar.
export default function AgendarPage() {
  const params = useParams();
  const empresaId = Number(params.empresaId);

  const [loja, setLoja] = useState<Loja | null>(null);
  const [servicosBase, setServicosBase] = useState<ServicoPublico[]>([]);
  const [promocoes, setPromocoes] = useState<PromocaoPublica[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroInicial, setErroInicial] = useState<string | null>(null);

  const [passo, setPasso] = useState<Passo>(1);
  const [servicoEscolhido, setServicoEscolhido] = useState<ServicoVenda | null>(null);
  const dias = useMemo(() => proximosDias(14), []);
  const [dia, setDia] = useState(dias[0]);
  const [horarios, setHorarios] = useState<string[] | null>(null);
  const [erroHorarios, setErroHorarios] = useState<string | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [celular, setCelular] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [reserva, setReserva] = useState<Reserva | null>(null);
  // Serviço com avaliação por foto: no lugar dos horários aparece o envio de fotos.
  const [avaliar, setAvaliar] = useState(false);
  const topo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!empresaId) return;
    // 1) o que ficou guardado neste aparelho aparece NA HORA; 2) o servidor confirma em segundo plano.
    const guardada = paginaEmCache(empresaId);
    if (guardada) {
      setLoja(guardada.loja);
      setServicosBase(guardada.servicos);
      setPromocoes(promocoesNoAr(guardada.promocoes));
      setCarregando(false);
    }
    buscarPagina(empresaId)
      .then((p) => {
        setLoja(p.loja);
        setServicosBase(p.servicos);
        setPromocoes(promocoesNoAr(p.promocoes));
        setErroInicial(p.servicos.length === 0 ? "Nenhum serviço está disponível para agendamento online no momento." : null);
      })
      .catch((e: Error & { status?: number }) => {
        // Sem internet com algo guardado: segue com o guardado. Loja que desligou o agendamento: mostra o aviso.
        if (!guardada || e.status === 404) {
          setLoja(null);
          setErroInicial(e.message || "Não foi possível carregar a página.");
        }
      })
      .finally(() => setCarregando(false));
    try {
      const salvo = JSON.parse(localStorage.getItem(CHAVE_CLIENTE) ?? "null");
      if (salvo?.nome) setNome(String(salvo.nome).slice(0, 80));
      if (salvo?.celular) setCelular(String(salvo.celular).slice(0, 20));
    } catch {
      /* sem armazenamento: a pessoa digita */
    }
  }, [empresaId]);

  const servicos: ServicoVenda[] = useMemo(
    () =>
      servicosBase.map((s) => {
        const promo = promocoes.find((p) => p.servicoId === s.id);
        return promo ? { ...s, promo } : s;
      }),
    [servicosBase, promocoes]
  );
  // se a página foi atualizada com o serviço já escolhido, usa a versão mais nova (preço e promoção)
  const servico: ServicoVenda | null = servicoEscolhido ? (servicos.find((s) => s.id === servicoEscolhido.id) ?? servicoEscolhido) : null;

  // Horários do dia escolhido. Se já foram vistos há pouco (ou pré-buscados), aparecem na hora, sem esperar a rede.
  useEffect(() => {
    if (!servico || passo !== 2 || servico.exigeAvaliacao) return;
    setErroHorarios(null);
    const guardado = horariosEmCache(empresaId, servico.id, dia);
    if (guardado) setHorarios(guardado);
    else setHorarios(null);
    let vivo = true;
    carregarHorarios(empresaId, servico.id, dia)
      .then((h) => {
        if (!vivo) return;
        setHorarios(h);
        // adianta os dois dias seguintes enquanto a pessoa olha este (só quando o navegador está ocioso)
        const i = dias.indexOf(dia);
        const adiantar = () => dias.slice(i + 1, i + 3).forEach((d) => preBuscarHorarios(empresaId, servico.id, d));
        if ("requestIdleCallback" in window) (window as Window & { requestIdleCallback: (f: () => void) => void }).requestIdleCallback(adiantar);
        else setTimeout(adiantar, 400);
      })
      .catch((e) => vivo && setErroHorarios(e instanceof Error ? e.message : "Não foi possível buscar os horários."));
    return () => {
      vivo = false;
    };
  }, [servico, dia, passo, empresaId, dias]);

  function escolherServico(s: ServicoVenda) {
    setServicoEscolhido(s);
    setHora(null);
    if (s.exigeAvaliacao) {
      setAvaliar(true);
      setErro(null);
      requestAnimationFrame(() => topo.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      return;
    }
    irPara(2);
  }

  function guardarCliente(n: string, c: string) {
    try {
      localStorage.setItem(CHAVE_CLIENTE, JSON.stringify({ nome: n, celular: c }));
    } catch {
      /* ignora */
    }
  }

  function irPara(p: Passo) {
    setPasso(p);
    setErro(null);
    requestAnimationFrame(() => topo.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!servico || !hora || enviando) return;
    if (nome.trim().length < 2) return setErro("Escreva seu nome.");
    if (!normalizarTelefone(celular)) return setErro("Confira o WhatsApp: use o DDD e o número, por exemplo (11) 91234-5678.");
    setErro(null);
    setEnviando(true);
    try {
      const r = await confirmarAgendamento(empresaId, { servicoId: servico.id, data: dia, hora, nomeCliente: nome.trim(), celular: celular.trim() });
      if (r.status === 409) {
        esquecerHorarios(empresaId, servico.id, dia);
        setHora(null);
        setErro(r.mensagem);
        irPara(2);
        return;
      }
      if (!r.ok) return setErro(r.mensagem);
      try {
        localStorage.setItem(CHAVE_CLIENTE, JSON.stringify({ nome: nome.trim(), celular: celular.trim() }));
      } catch {
        /* ignora */
      }
      setReserva({ servico: servico.nome, preco: servico.promo?.precoPromocional ?? servico.preco, precoNormal: servico.promo ? servico.preco : undefined, dia, hora, nome: nome.trim() });
    } finally {
      setEnviando(false);
    }
  }

  if (carregando) {
    return <main className="mx-auto max-w-md px-5 py-16 text-center text-[#66666E]">Carregando…</main>;
  }

  if (erroInicial || !loja) {
    return (
      <main className="mx-auto max-w-md px-5 py-12">
        <VitrineStories empresaId={empresaId} />
        <p className={E.erro}>{erroInicial ?? "Não foi possível carregar a página."}</p>
      </main>
    );
  }

  if (reserva) {
    return (
      <main className="mx-auto w-full max-w-md px-5 pb-10 pt-8">
        <Sucesso loja={loja} reserva={reserva} aoNovo={() => { setReserva(null); setHora(null); setServicoEscolhido(null); irPara(1); }} />
      </main>
    );
  }

  const rotulosPassos = ["Serviço", "Horário", "Seus dados"];

  return (
    <main className="mx-auto w-full max-w-md px-5 pb-28 pt-8" ref={topo}>
      <header className="mb-6 text-center">
        <h1 className={`${E.titulo} text-[26px] font-semibold leading-tight tracking-[0.06em]`}>{loja.nome}</h1>
        {loja.slogan && <p className={`${E.titulo} mt-1 text-[15px] italic ${E.suave}`}>{loja.slogan}</p>}
        <div className="mx-auto mt-3 h-px w-10 bg-[#C9A96E]" />
      </header>

      <VitrineStories empresaId={empresaId} mostrarNome={false} classeBotao={E.botao} />

      {/* progresso */}
      <ol className={`mb-6 flex items-center justify-center gap-2 ${avaliar ? "hidden" : ""}`} aria-label="Passos do agendamento">
        {rotulosPassos.map((r, i) => {
          const n = (i + 1) as Passo;
          const feito = n < passo;
          const ativo = n === passo;
          return (
            <li key={r} className="flex items-center gap-2" aria-current={ativo ? "step" : undefined}>
              <span className={`grid h-7 w-7 place-items-center rounded-full text-xs font-bold ${ativo ? "bg-[#2F3036] text-[#FAF7F4]" : feito ? "bg-[#E8B4BA] text-[#2F3036]" : "bg-white text-[#66666E] ring-1 ring-[#E6D9CE]"}`}>{feito ? "✓" : n}</span>
              <span className={`text-sm ${ativo ? "font-semibold" : E.suave}`}>{r}</span>
              {n < 3 && <span className="h-px w-4 bg-[#DCCDBF]" aria-hidden="true" />}
            </li>
          );
        })}
      </ol>

      {erro && (
        <p role="alert" className={`${E.erro} mb-4`}>
          {erro}
        </p>
      )}

      {/* PASSO 1: serviço */}
      {!avaliar && passo === 1 && (
        <section aria-label="Escolha o serviço">
          {promocoes.length > 0 && (
            <div className="mb-6" aria-label="Promoções no ar">
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-[#8A6A2F]">Promoções no ar</p>
              <ul className="grid gap-3">
                {promocoes.map((p) => {
                  const s = servicos.find((x) => x.id === p.servicoId);
                  if (!s) return null;
                  const off = Math.round((1 - p.precoPromocional / p.precoNormal) * 100);
                  return (
                    <li key={p.id}>
                      <button
                        type="button"
                        onPointerDown={() => !s.exigeAvaliacao && preBuscarHorarios(empresaId, s.id, dia)}
                        onClick={() => escolherServico(s)}
                        className="relative w-full overflow-hidden rounded-3xl border border-[#C9A96E] bg-gradient-to-br from-[#F7DDE0] via-[#FAF7F4] to-white p-5 text-left shadow-[0_8px_26px_-14px_rgba(138,106,47,0.55)] transition active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8A6A2F]"
                      >
                        <span className="absolute right-4 top-4 rounded-full bg-[#2F3036] px-3 py-1 text-xs font-bold tracking-wide text-[#FAF7F4]">{off}% OFF</span>
                        <span className="block pr-20 text-[11px] font-bold uppercase tracking-[0.22em] text-[#8A6A2F]">{p.titulo}</span>
                        <span className={`${E.titulo} mt-1 block text-xl font-semibold leading-snug`}>{s.nome}</span>
                        {p.descricao && <span className={`mt-0.5 block text-sm ${E.suave}`}>{p.descricao}</span>}
                        <span className="mt-3 flex items-baseline gap-2">
                          <span className={`text-sm line-through ${E.suave}`}>{brl(p.precoNormal)}</span>
                          <span className={`${E.titulo} text-3xl font-semibold text-[#2F3036]`}>{brl(p.precoPromocional)}</span>
                        </span>
                        <span className={`mt-1 block text-xs ${E.suave}`}>
                          Até {new Date(p.fimEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} · toque para escolher o horário
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <h2 className={`${E.titulo} mb-3 text-xl font-semibold`}>Qual serviço você quer?</h2>
          <ul className="grid gap-3">
            {servicos.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onPointerDown={() => !s.exigeAvaliacao && preBuscarHorarios(empresaId, s.id, dia)}
                  onClick={() => escolherServico(s)}
                  className={`${E.cartao} flex w-full items-center justify-between gap-3 p-4 text-left transition active:scale-[0.99] hover:border-[#C9A96E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8A6A2F]`}
                >
                  <span className="min-w-0">
                    <span className={`${E.titulo} block text-lg font-medium leading-snug`}>{s.nome}</span>
                    <span className={`text-sm ${E.suave}`}>{s.exigeAvaliacao ? "📷 Valor depois da avaliação por foto" : `${s.duracaoMinutos} min`}</span>
                  </span>
                  <span className={`shrink-0 text-right font-semibold ${E.dourado}`}>
                    {s.promo ? (
                      <>
                        <span className={`block text-xs font-normal line-through ${E.suave}`}>{brl(s.preco)}</span>
                        <span className="text-lg">{brl(s.promo.precoPromocional)}</span>
                      </>
                    ) : s.exigeAvaliacao ? (
                      <>
                        <span className={`block text-xs font-normal ${E.suave}`}>a partir de</span>
                        <span className="text-lg">{brl(s.preco)}</span>
                      </>
                    ) : (
                      <span className="text-lg">{brl(s.preco)}</span>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <NaGeladeira empresaId={empresaId} />
        </section>
      )}

      {/* Serviço com avaliação por foto: fotos no lugar dos horários */}
      {avaliar && servico && (
        <section aria-label="Avaliação por foto">
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-[#F2C9CD]/60 px-4 py-3">
            <p className={`${E.titulo} min-w-0 truncate text-base font-semibold`}>{servico.nome}</p>
            <button type="button" onClick={() => { setAvaliar(false); setServicoEscolhido(null); irPara(1); }} className="min-h-12 shrink-0 px-2 text-sm font-semibold text-[#8A6A2F] underline underline-offset-4">
              Trocar
            </button>
          </div>
          <EnvioDeFotos empresaId={empresaId} servico={servico} nomeInicial={nome} celularInicial={celular} aoGuardarCliente={guardarCliente} />
        </section>
      )}

      {/* PASSO 2: dia e horário */}
      {!avaliar && passo === 2 && servico && (
        <section aria-label="Escolha o dia e o horário">
          <ResumoServico servico={servico} aoTrocar={() => irPara(1)} />
          <h2 className={`${E.titulo} mb-3 mt-5 text-xl font-semibold`}>Quando fica bom para você?</h2>

          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-2" role="radiogroup" aria-label="Dia">
            {dias.map((d, i) => (
              <button key={d} type="button" role="radio" aria-checked={dia === d} onClick={() => { setDia(d); setHora(null); }} className={`${dia === d ? E.chipAtivo : E.chip} w-[68px] py-2`}>
                <span className="text-xs uppercase tracking-wide">{i === 0 ? "hoje" : diaSemanaCurto(d)}</span>
                <span className={`${E.titulo} text-xl font-semibold leading-none`}>{Number(d.slice(8))}</span>
              </button>
            ))}
          </div>
          <p className={`mt-1 text-sm ${E.suave}`}>{diaLongo(dia)}</p>

          <div className="mt-4" aria-live="polite">
            {erroHorarios ? (
              <p className={E.erro}>{erroHorarios}</p>
            ) : horarios === null ? (
              <ul className="grid grid-cols-3 gap-3" aria-busy="true" aria-label="Buscando horários">
                {Array.from({ length: 9 }, (_, i) => (
                  <li key={i} className="h-14 animate-pulse rounded-2xl bg-[#EFE5DC]" />
                ))}
              </ul>
            ) : horarios.length === 0 ? (
              <>
                <p className={`${E.cartao} p-5 text-center ${E.suave}`}>Sem horários neste dia. Toque em outro dia acima ou entre na lista de espera.</p>
                <ListaDeEspera key={dia} aberta empresaId={empresaId} servicoId={servico.id} dia={dia} nomeLoja={loja.nome} nome={nome} celular={celular} aoMudarNome={setNome} aoMudarCelular={setCelular} />
              </>
            ) : (
              <ul className="grid grid-cols-3 gap-3">
                {horarios.map((h) => (
                  <li key={h}>
                    <button
                      type="button"
                      onClick={() => {
                        setHora(h);
                        irPara(3);
                      }}
                      className={`${E.hora} w-full`}
                    >
                      {h}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {horarios && horarios.length > 0 && (
              <ListaDeEspera key={dia} empresaId={empresaId} servicoId={servico.id} dia={dia} nomeLoja={loja.nome} nome={nome} celular={celular} aoMudarNome={setNome} aoMudarCelular={setCelular} />
            )}
          </div>
        </section>
      )}

      {/* PASSO 3: dados */}
      {!avaliar && passo === 3 && servico && hora && (
        <form onSubmit={confirmar} aria-label="Seus dados">
          <ResumoServico servico={servico} quando={`${diaLongo(dia)} às ${hora}`} aoTrocar={() => irPara(2)} />
          <h2 className={`${E.titulo} mb-3 mt-5 text-xl font-semibold`}>Para quem é o horário?</h2>
          <div className="grid gap-4">
            <div>
              <label htmlFor="nome" className={E.rotulo}>
                Seu nome
              </label>
              <input id="nome" className={E.campo} value={nome} onChange={(e) => setNome(filtrarNomeDePessoa(e.target.value))} autoComplete="name" autoCapitalize="words" maxLength={80} required />
            </div>
            <div>
              <label htmlFor="celular" className={E.rotulo}>
                Seu WhatsApp (com DDD)
              </label>
              <input id="celular" className={E.campo} type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" value={celular} onChange={(e) => setCelular(mascaraTelefone(e.target.value))} maxLength={20} required />
              <p className={`mt-1.5 text-xs ${E.suave}`}>
                Usamos só para falar sobre o seu horário. Ao confirmar, você concorda com a{" "}
                <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
                  política de privacidade
                </a>
                .
              </p>
            </div>
          </div>
          <div className="fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#FAF7F4] via-[#FAF7F4] to-transparent px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-6">
            <div className="mx-auto max-w-md">
              <button type="submit" disabled={enviando} className={E.botao}>
                {enviando ? "Confirmando…" : "Confirmar meu horário"}
              </button>
            </div>
          </div>
        </form>
      )}

      {loja.whatsapp && (
        <a
          href={`https://wa.me/${loja.whatsapp}?text=${encodeURIComponent("Oi! Tenho uma dúvida sobre o agendamento 😊")}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Tirar dúvidas pelo WhatsApp"
          className={`fixed right-4 z-20 inline-flex min-h-12 items-center gap-2 rounded-full bg-[#1F6B4A] px-4 text-sm font-semibold text-white shadow-lg transition active:scale-[0.98] ${passo === 3 ? "bottom-28" : "bottom-5"}`}
        >
          <span aria-hidden="true">💬</span> Dúvidas?
        </a>
      )}

      {!avaliar && passo > 1 && (
        <button type="button" onClick={() => irPara((passo - 1) as Passo)} className={`mt-6 min-h-12 w-full text-center text-sm font-semibold ${E.suave} underline-offset-4 hover:underline`}>
          ← Voltar
        </button>
      )}
    </main>
  );
}

function ResumoServico({ servico, quando, aoTrocar }: { servico: ServicoVenda; quando?: string; aoTrocar: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F2C9CD]/60 px-4 py-3">
      <div className="min-w-0">
        <p className={`${E.titulo} truncate text-base font-semibold`}>{servico.nome}</p>
        <p className={`text-sm ${E.suave}`}>
          {quando ? `${quando} · ` : ""}
          {servico.duracaoMinutos} min · {servico.promo ? `${brl(servico.promo.precoPromocional)} (promoção)` : brl(servico.preco)}
        </p>
      </div>
      <button type="button" onClick={aoTrocar} className="min-h-12 shrink-0 px-2 text-sm font-semibold text-[#8A6A2F] underline underline-offset-4">
        Trocar
      </button>
    </div>
  );
}
