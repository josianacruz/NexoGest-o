"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { brl } from "../../../../lib/chic";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { E } from "../../_estilo";
import { diaLongo, diaSemanaCurto, proximosDias } from "../../_dados";
import { agendarAvaliacao, horariosDaAvaliacao, obterAvaliacao, type AvaliacaoPublica } from "../../_avaliacao";
import { iniciarAtualizacao } from "../../../../lib/atualizarSozinho";
import { avisoDaVerificacao } from "../../../../lib/avisoDaAvaliacao";
import { passosDaVisita, textoParaCombinarVisita } from "../../../../lib/proximoPassoAvaliacao";

const horasEMinutos = (min: number) => (min % 60 === 0 ? `${min / 60} h` : min > 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);

// Link da cliente para acompanhar a avaliação por foto. Mostra a etiqueta do pedido e, quando a dona já deu o valor
// (Orcada), os horários livres para marcar. As fotos NUNCA aparecem aqui: só a dona vê, com login.
export default function AvaliacaoPage() {
  const { token } = useParams<{ token: string }>();
  const [acabouDeEnviar, setAcabouDeEnviar] = useState(false);
  const [a, setA] = useState<AvaliacaoPublica | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const dias = useMemo(() => proximosDias(14), []);
  const [dia, setDia] = useState(dias[0]);
  const [horarios, setHorarios] = useState<string[] | null>(null);
  const [hora, setHora] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [erroAgendar, setErroAgendar] = useState<string | null>(null);
  const [verificando, setVerificando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const carregar = useCallback(() => {
    obterAvaliacao(token)
      .then((x) => {
        setA(x);
        setErro(null);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : "Não foi possível abrir este link."));
  }, [token]);

  useEffect(() => {
    setAcabouDeEnviar(new URLSearchParams(window.location.search).get("novo") === "1");
    carregar();
  }, [carregar]);

  // Enquanto espera a resposta, confere sozinha a cada minuto (só com a tela à vista).
  const esperando = a?.status === "AguardandoAvaliacao";
  useEffect(() => {
    if (!esperando) return;
    return iniciarAtualizacao(carregar);
  }, [esperando, carregar]);

  async function verSeResponderam() {
    if (verificando) return;
    setVerificando(true);
    setAviso(null);
    try {
      const x = await obterAvaliacao(token);
      setA(x);
      setErro(null);
      setAviso(avisoDaVerificacao(x.status));
    } catch {
      setAviso("Não consegui conferir agora. Tente de novo daqui a pouco.");
    } finally {
      setVerificando(false);
    }
  }

  useEffect(() => {
    if (a?.status !== "Orcada" && a?.status !== "Recusada") return;
    let vivo = true;
    setHorarios(null);
    horariosDaAvaliacao(token, dia)
      .then((h) => vivo && setHorarios(h))
      .catch(() => vivo && setHorarios([]));
    return () => {
      vivo = false;
    };
  }, [a?.status, dia, token]);

  async function confirmar() {
    if (!hora || confirmando) return;
    setConfirmando(true);
    setErroAgendar(null);
    const r = await agendarAvaliacao(token, dia, hora);
    setConfirmando(false);
    if (!r.ok) {
      setErroAgendar(r.mensagem);
      if (r.status === 409) setHora(null);
      carregar();
      return;
    }
    carregar();
  }

  if (erro) return <main className="mx-auto max-w-md px-5 py-12"><p className={E.erro}>{erro}</p></main>;
  if (!a) return <main className="mx-auto max-w-md px-5 py-16 text-center text-[#66666E]">Carregando…</main>;

  const loja = separarNomeEslogan(a.empresaNome).nome;
  const verPessoalmente = a.status === "Recusada";
  const textoZap = verPessoalmente ? textoParaCombinarVisita(a.servicoNome) : `Oi! É sobre a minha avaliação de ${a.servicoNome} 😊`;
  const zap = a.empresaWhatsApp ? `https://wa.me/${a.empresaWhatsApp}?text=${encodeURIComponent(textoZap)}` : null;

  return (
    <main className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
      <header className="mb-6 text-center">
        <h1 className={`${E.titulo} text-[26px] font-semibold leading-tight tracking-[0.06em]`}>{loja}</h1>
        <p className={`mt-1 text-sm ${E.suave}`}>Avaliação de {a.servicoNome}</p>
        <div className="mx-auto mt-3 h-px w-10 bg-[#C9A96E]" />
      </header>

      {a.status === "AguardandoAvaliacao" && (
        <div className={`${E.cartao} p-5 text-center`}>
          <p className="text-3xl" aria-hidden="true">
            📷
          </p>
          <p className={`${E.titulo} mt-2 text-xl font-semibold`}>{acabouDeEnviar ? "Recebemos suas fotos!" : "Suas fotos estão com a gente"}</p>
          <p className={`mt-2 text-sm ${E.suave}`}>A {loja} vai olhar e te responder com o valor. Guarde este link: é por aqui que você acompanha e escolhe o horário.</p>
          <button type="button" onClick={verSeResponderam} disabled={verificando} className={`${E.botaoContorno} mt-4`}>
            {verificando ? "Conferindo…" : "Ver se já responderam"}
          </button>
          {aviso && (
            <p role="status" className={`mt-3 text-sm ${E.suave}`}>
              {aviso}
            </p>
          )}
        </div>
      )}

      {(a.status === "Orcada" || a.status === "Recusada") && (
        <section aria-label={a.status === "Recusada" ? "Horário da visita" : "Valor e horário"} className="grid gap-4">
          {a.status === "Recusada" ? (
            <div className={`${E.cartao} p-5 text-center`}>
              <p className={`${E.titulo} text-xl font-semibold`}>Vamos ver seu cabelo pessoalmente</p>
              <p className="mt-2 whitespace-pre-line text-sm">{a.resposta ?? "Precisamos ver pessoalmente antes de passar o valor."}</p>
              <ol className={`mt-4 grid list-decimal gap-1.5 pl-5 text-left text-sm ${E.suave}`}>
                {passosDaVisita().map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ol>
            </div>
          ) : (
          <div className={`${E.cartao} p-5`}>
            <p className={`text-sm ${E.suave}`}>Valor do serviço</p>
            <p className={`${E.titulo} text-3xl font-semibold`}>{a.valor !== null ? brl(a.valor) : "—"}</p>
            {a.duracaoMinutos && <p className={`text-sm ${E.suave}`}>Duração: cerca de {horasEMinutos(a.duracaoMinutos)}</p>}
            {a.resposta && <p className="mt-3 whitespace-pre-line text-sm">“{a.resposta}”</p>}
            {a.validaAte && <p className={`mt-3 text-xs ${E.suave}`}>Esse valor vale até {new Date(a.validaAte).toLocaleDateString("pt-BR")}. O pagamento é feito no salão, no dia.</p>}
          </div>
          )}

          <h2 className={`${E.titulo} text-xl font-semibold`}>{a.status === "Recusada" ? "Quando você pode passar aqui?" : "Quando fica bom para você?"}</h2>
          <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-2" role="radiogroup" aria-label="Dia">
            {dias.map((d, i) => (
              <button key={d} type="button" role="radio" aria-checked={dia === d} onClick={() => { setDia(d); setHora(null); }} className={`${dia === d ? E.chipAtivo : E.chip} w-[68px] py-2`}>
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

          {erroAgendar && (
            <p role="alert" className={E.erro}>
              {erroAgendar}
            </p>
          )}
          <button type="button" disabled={!hora || confirmando} onClick={confirmar} className={E.botao}>
            {confirmando ? "Confirmando…" : hora ? `Confirmar ${diaLongo(dia)} às ${hora}` : "Escolha um horário"}
          </button>
        </section>
      )}

      {a.status === "Agendada" && (
        <div className={`${E.cartao} p-5 text-center`}>
          <p className="text-3xl" aria-hidden="true">
            ✅
          </p>
          <p className={`${E.titulo} mt-2 text-xl font-semibold`}>{a.valor === null ? "Visita de avaliação marcada!" : "Horário marcado!"}</p>
          {a.agendadoPara && (
            <p className="mt-2">
              {new Date(a.agendadoPara).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} às{" "}
              {new Date(a.agendadoPara).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}
            </p>
          )}
          {a.valor !== null ? (
            <p className={`mt-1 text-sm ${E.suave}`}>Valor: {brl(a.valor)}, pago no salão.</p>
          ) : (
            <p className={`mt-1 text-sm ${E.suave}`}>Venha com o cabelo solto, seco e sem creme. Lá a gente passa o valor e marca o seu horário.</p>
          )}
        </div>
      )}

      {a.status === "Expirada" && (
        <div className={`${E.cartao} p-5 text-center`}>
          <p className={`${E.titulo} text-xl font-semibold`}>Esse orçamento venceu</p>
          <p className={`mt-2 text-sm ${E.suave}`}>Fale com a {loja} para pedir uma nova avaliação.</p>
        </div>
      )}

      {zap && (
        <a href={zap} target="_blank" rel="noopener noreferrer" className={`${E.botaoVerde} mt-6`}>
          💬 {verPessoalmente ? "Prefere combinar pelo WhatsApp?" : "Falar no WhatsApp"}
        </a>
      )}
    </main>
  );
}
