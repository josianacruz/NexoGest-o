"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { separarNomeEslogan } from "../../../../lib/modulos";
import { minutosRestantes } from "../../../../lib/listaDeEspera";
import { E } from "../../_estilo";
import { aceitarVaga, obterVaga, recusarVaga, type VagaDaEspera } from "../../_espera";

// A agenda guarda o horário "de relógio" como UTC: lê do mesmo jeito para não andar 3 horas.
const quando = (iso: string) => {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${dia} às ${hora}`;
};

// Link da vaga para quem está na lista de espera: a cliente aceita o horário ou diz que não pode. Sem login.
// Só aparece o primeiro nome, o serviço e o horário (nunca o celular nem quem cancelou).
export default function EsperaPage() {
  const { token } = useParams<{ token: string }>();
  const [v, setV] = useState<VagaDaEspera | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);

  const carregar = useCallback(() => {
    obterVaga(token)
      .then((x) => {
        setV(x);
        setErro(null);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : "Não foi possível abrir este link."));
  }, [token]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function agir(acao: () => Promise<{ ok: true } | { ok: false; status: number; mensagem: string }>, mensagemOk: string) {
    if (enviando) return;
    setEnviando(true);
    setErroAcao(null);
    const r = await acao();
    setEnviando(false);
    if (!r.ok) setErroAcao(r.mensagem);
    else setFeito(mensagemOk);
    carregar();
  }

  if (erro) return <main className="mx-auto max-w-md px-5 py-12"><p className={E.erro}>{erro}</p></main>;
  if (!v) return <main className="mx-auto max-w-md px-5 py-16 text-center text-[#66666E]">Carregando…</main>;

  const loja = separarNomeEslogan(v.empresaNome).nome;
  const textoZap = `Oi! Sou a ${v.primeiroNome}, da lista de espera, é sobre o horário de ${quando(v.dataHora)} 😊`;
  const zap = v.empresaWhatsApp ? `https://wa.me/${v.empresaWhatsApp}?text=${encodeURIComponent(textoZap)}` : null;
  const resta = minutosRestantes(v.expiraEm);

  return (
    <main className="mx-auto w-full max-w-md px-5 pb-16 pt-8">
      <header className="mb-6 text-center">
        <h1 className={`${E.titulo} text-[26px] font-semibold leading-tight tracking-[0.06em]`}>{loja}</h1>
        <p className={`mt-1 text-sm ${E.suave}`}>Abriu um horário para você</p>
        <div className="mx-auto mt-3 h-px w-10 bg-[#C9A96E]" />
      </header>

      <div className={`${E.cartao} p-5 text-center`}>
        {v.primeiroNome && <p className={`text-sm ${E.suave}`}>Oi, {v.primeiroNome}! Você está na nossa lista de espera.</p>}
        <p className={`${E.titulo} mt-1 text-xl font-semibold`}>{v.servicoNome}</p>
        <p className={`mt-2 ${v.status === "Aguardando" || v.status === "Aceita" ? "" : "line-through opacity-60"}`}>{quando(v.dataHora)}</p>
        <p className="mt-3">
          {v.status === "Aceita" && <span className={E.selo}>Horário confirmado ✓</span>}
          {v.status === "Aguardando" && <span className={E.selo}>{resta !== null ? `Guardado para você por mais ${resta} min` : "Guardado para você"}</span>}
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
      {!feito && v.mensagem && v.status !== "Aceita" && <p className={`mt-4 text-center text-sm ${E.suave}`}>{v.mensagem}</p>}

      {v.status === "Aguardando" && (
        <div className="mt-6 grid gap-3">
          <button type="button" disabled={enviando} onClick={() => agir(() => aceitarVaga(token), "Pronto! Esse horário é seu. Te esperamos 💖")} className={E.botao}>
            {enviando ? "Confirmando…" : "Quero esse horário"}
          </button>
          <button type="button" disabled={enviando} onClick={() => agir(() => recusarVaga(token), "Tudo bem! Você continua na lista de espera.")} className={E.botaoContorno}>
            Não posso nesse horário
          </button>
        </div>
      )}

      {zap && (
        <a href={zap} target="_blank" rel="noopener noreferrer" className={`${E.botaoVerde} mt-6`}>
          💬 Falar com a {loja} no WhatsApp
        </a>
      )}

      <p className={`mt-6 text-center text-xs ${E.suave}`}>Este é um aviso automático. Usamos só o seu nome, telefone e o horário.</p>
    </main>
  );
}
