"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { E } from "../../_estilo";
import { diaLongo, diaSemanaCurto, proximosDias } from "../../_dados";
import { cancelarHorario, confirmarHorario, enviarDuvida, horariosParaRemarcar, obterLembrete, remarcarHorario, type LembretePublico } from "../../_lembrete";

// A agenda guarda o horário "de relógio" como UTC: lê do mesmo jeito para não andar 3 horas.
const quando = (iso: string) => {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${dia} às ${hora}`;
};

type Tela = "inicio" | "remarcar" | "cancelar" | "duvida";

// Link do lembrete do dia anterior: a cliente vê o horário dela e escolhe Confirmar, Remarcar ou Cancelar.
// Sem login. Só aparece o primeiro nome, o serviço e o horário (nunca o celular nem horários de outras pessoas).
export default function LembretePage() {
  const { token } = useParams<{ token: string }>();
  const [l, setL] = useState<LembretePublico | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [tela, setTela] = useState<Tela>("inicio");
  const [enviando, setEnviando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);
  const dias = useMemo(() => proximosDias(14), []);
  const [dia, setDia] = useState(dias[0]);
  const [horarios, setHorarios] = useState<string[] | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [duvida, setDuvida] = useState("");

  const carregar = useCallback(() => {
    obterLembrete(token)
      .then((x) => {
        setL(x);
        setErro(null);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : "Não foi possível abrir este link."));
  }, [token]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  useEffect(() => {
    if (tela !== "remarcar") return;
    let vivo = true;
    horariosParaRemarcar(token, dia)
      .then((h) => vivo && setHorarios(h))
      .catch(() => vivo && setHorarios([]));
    return () => {
      vivo = false;
    };
  }, [tela, dia, token]);

  async function agir(acao: () => Promise<{ ok: true } | { ok: false; status: number; mensagem: string }>, mensagemOk: string) {
    if (enviando) return false;
    setEnviando(true);
    setErroAcao(null);
    const r = await acao();
    setEnviando(false);
    if (!r.ok) {
      setErroAcao(r.mensagem);
      if (r.status === 409) setHora(null);
      carregar();
      return false;
    }
    setFeito(mensagemOk);
    setTela("inicio");
    carregar();
    return true;
  }

  if (erro) return <main className="mx-auto max-w-md px-5 py-12"><p className={E.erro}>{erro}</p></main>;
  if (!l) return <main className="mx-auto max-w-md px-5 py-16 text-center text-[#66666E]">Carregando…</main>;

  const loja = separarNomeEslogan(l.empresaNome).nome;
  const textoZap = `Oi! Sou a ${l.primeiroNome}, é sobre o meu horário de ${l.servicoNome} (${quando(l.dataHora)}) 😊`;
  const zap = l.empresaWhatsApp ? `https://wa.me/${l.empresaWhatsApp}?text=${encodeURIComponent(textoZap)}` : null;
  const aberto = l.status === "Agendado" || l.status === "Confirmado";

  return (
    <main className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
      <header className="mb-6 text-center">
        <h1 className={`${E.titulo} text-[26px] font-semibold leading-tight tracking-[0.06em]`}>{loja}</h1>
        <p className={`mt-1 text-sm ${E.suave}`}>Seu horário</p>
        <div className="mx-auto mt-3 h-px w-10 bg-[#C9A96E]" />
      </header>

      <div className={`${E.cartao} p-5 text-center`}>
        {l.primeiroNome && <p className={`text-sm ${E.suave}`}>Oi, {l.primeiroNome}!</p>}
        <p className={`${E.titulo} mt-1 text-xl font-semibold`}>{l.servicoNome}</p>
        <p className={`mt-2 ${l.status === "Cancelado" ? "line-through opacity-60" : ""}`}>{quando(l.dataHora)}</p>
        <p className="mt-3">
          {l.status === "Confirmado" && <span className={E.selo}>Confirmado ✓</span>}
          {l.status === "Agendado" && !l.passou && <span className={E.selo}>Aguardando sua confirmação</span>}
          {l.status === "Cancelado" && <span className={E.selo}>Cancelado</span>}
          {l.status === "Concluido" && <span className={E.selo}>Atendimento concluído</span>}
        </p>
      </div>

      {feito && (
        <p role="status" className={`${E.ok} mt-4 text-center`}>
          {feito}
        </p>
      )}
      {erroAcao && (
        <p role="alert" className={`${E.erro} mt-4`}>
          {erroAcao}
        </p>
      )}

      {aberto && l.passou && <p className={`mt-4 text-center text-sm ${E.suave}`}>Esse horário já passou.</p>}

      {tela === "inicio" && (
        <div className="mt-6 grid gap-3">
          {l.podeConfirmar && (
            <button type="button" disabled={enviando} onClick={() => agir(() => confirmarHorario(token), "Pronto! Seu horário está confirmado. Te esperamos 💖")} className={E.botao}>
              {enviando ? "Confirmando…" : "Confirmar meu horário"}
            </button>
          )}
          {l.podeMudar && (
            <>
              <button type="button" disabled={enviando} onClick={() => { setFeito(null); setErroAcao(null); setHorarios(null); setTela("remarcar"); }} className={E.botaoContorno}>
                Remarcar para outro dia
              </button>
              <button type="button" disabled={enviando} onClick={() => { setFeito(null); setErroAcao(null); setTela("cancelar"); }} className={`${E.botaoContorno} !border-[#E7B9BF]`}>
                Cancelar
              </button>
            </>
          )}
          <button type="button" disabled={enviando} onClick={() => { setFeito(null); setErroAcao(null); setTela("duvida"); }} className={E.botaoContorno}>
            Tenho uma dúvida
          </button>
          {l.falarComALoja && (
            <p className={`text-center text-sm ${E.suave}`}>
              Para remarcar ou cancelar com menos de {l.horasMinimasCancelamento} horas, fale com a {loja} pelo WhatsApp.
            </p>
          )}
        </div>
      )}

      {tela === "cancelar" && (
        <section aria-label="Cancelar horário" className={`${E.cartao} mt-6 grid gap-3 p-5 text-center`}>
          <p className={`${E.titulo} text-xl font-semibold`}>Cancelar este horário?</p>
          <p className={`text-sm ${E.suave}`}>O horário fica livre para outra pessoa. Se quiser, você pode marcar de novo depois.</p>
          <button type="button" disabled={enviando} onClick={() => agir(() => cancelarHorario(token), "Seu horário foi cancelado. Quando quiser, é só marcar de novo.")} className={E.botaoEscuro}>
            {enviando ? "Cancelando…" : "Sim, cancelar"}
          </button>
          <button type="button" disabled={enviando} onClick={() => setTela("inicio")} className={E.botaoContorno}>
            Voltar
          </button>
        </section>
      )}

      {tela === "duvida" && (
        <section aria-label="Tenho uma dúvida" className={`${E.cartao} mt-6 grid gap-3 p-5`}>
          <p className={`${E.titulo} text-xl font-semibold`}>Qual é a sua dúvida?</p>
          <p className={`text-sm ${E.suave}`}>A {loja} recebe na hora e te responde pelo WhatsApp. Não escreva dados de saúde nem documentos.</p>
          <label htmlFor="duvida" className="sr-only">
            Sua dúvida
          </label>
          <textarea id="duvida" className={`${E.campo} min-h-28`} value={duvida} onChange={(e) => setDuvida(e.target.value.slice(0, 400))} maxLength={400} placeholder="Ex.: posso chegar 10 minutos antes?" />
          <p className={`text-right text-xs ${E.suave}`}>{duvida.length}/400</p>
          <button
            type="button"
            disabled={enviando || duvida.trim().length < 3}
            onClick={async () => {
              if (await agir(() => enviarDuvida(token, duvida.trim()), `Pronto! A ${loja} recebeu a sua dúvida e vai te responder pelo WhatsApp.`)) setDuvida("");
            }}
            className={E.botao}
          >
            {enviando ? "Enviando…" : "Enviar dúvida"}
          </button>
          <button type="button" disabled={enviando} onClick={() => setTela("inicio")} className={E.botaoContorno}>
            Voltar
          </button>
        </section>
      )}

      {tela === "remarcar" && (
        <section aria-label="Remarcar horário" className="mt-6 grid gap-4">
          <h2 className={`${E.titulo} text-xl font-semibold`}>Qual dia fica melhor?</h2>
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-2" role="radiogroup" aria-label="Dia">
            {dias.map((d, i) => (
              <button key={d} type="button" role="radio" aria-checked={dia === d} onClick={() => { if (d !== dia) { setDia(d); setHorarios(null); } setHora(null); }} className={`${dia === d ? E.chipAtivo : E.chip} w-[68px] py-2`}>
                <span className="text-xs uppercase tracking-wide">{i === 0 ? "hoje" : diaSemanaCurto(d)}</span>
                <span className={`${E.titulo} text-xl font-semibold leading-none`}>{Number(d.slice(8))}</span>
              </button>
            ))}
          </div>
          <p className={`text-sm ${E.suave}`}>{diaLongo(dia)}</p>

          <div aria-live="polite">
            {horarios === null ? (
              <p className={`text-sm ${E.suave}`}>Buscando horários…</p>
            ) : horarios.length === 0 ? (
              <p className={`${E.cartao} p-5 text-center ${E.suave}`}>Sem horários neste dia. Toque em outro dia acima.</p>
            ) : (
              <ul className="grid grid-cols-3 gap-3">
                {horarios.map((h) => (
                  <li key={h}>
                    <button type="button" aria-pressed={hora === h} onClick={() => setHora(h)} className={`${E.hora} w-full ${hora === h ? "!bg-[#F2C9CD] ring-2 ring-[#E8B4BA]" : ""}`}>
                      {h}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button type="button" disabled={!hora || enviando} onClick={() => hora && agir(() => remarcarHorario(token, dia, hora), `Pronto! Seu horário mudou para ${diaLongo(dia)} às ${hora}.`)} className={E.botao}>
            {enviando ? "Remarcando…" : hora ? `Mudar para ${diaLongo(dia)} às ${hora}` : "Escolha um horário"}
          </button>
          <button type="button" disabled={enviando} onClick={() => setTela("inicio")} className={E.botaoContorno}>
            Voltar
          </button>
        </section>
      )}

      {zap && (
        <a href={zap} target="_blank" rel="noopener noreferrer" className={`${E.botaoVerde} mt-6`}>
          💬 Falar com a {loja} no WhatsApp
        </a>
      )}
    </main>
  );
}
