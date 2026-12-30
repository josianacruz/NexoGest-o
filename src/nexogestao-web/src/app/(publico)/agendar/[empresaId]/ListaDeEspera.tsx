"use client";

import { useState } from "react";
import { normalizarTelefone } from "../../../../lib/whatsapp";
import { filtrarNomeDePessoa, mascaraTelefone } from "../../../../lib/campos";
import { E } from "../../_estilo";
import { diaLongo, entrarNaListaDeEspera } from "../../_dados";

const PERIODOS = [
  { valor: null, rotulo: "Qualquer horário" },
  { valor: "manha", rotulo: "Manhã" },
  { valor: "tarde", rotulo: "Tarde" },
  { valor: "noite", rotulo: "Noite" },
] as const;

// Dia cheio no link de agendar: a cliente entra sozinha na lista de espera desse dia. Se alguém cancelar, o salão manda
// pelo WhatsApp um link para ela aceitar o horário (uma pessoa por vez).
export default function ListaDeEspera({
  empresaId,
  servicoId,
  dia,
  nomeLoja,
  nome,
  celular,
  aoMudarNome,
  aoMudarCelular,
  aberta = false,
}: {
  empresaId: number;
  servicoId: number;
  dia: string;
  nomeLoja: string;
  nome: string;
  celular: string;
  aoMudarNome: (v: string) => void;
  aoMudarCelular: (v: string) => void;
  aberta?: boolean;
}) {
  const [aberto, setAberto] = useState(aberta);
  const [periodo, setPeriodo] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // A página usa key={dia}: trocar de dia começa este bloco do zero.
  const [pronto, setPronto] = useState<string | null>(null);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    if (nome.trim().length < 2) return setErro("Escreva seu nome.");
    if (!normalizarTelefone(celular)) return setErro("Confira o WhatsApp: use o DDD e o número, por exemplo (11) 91234-5678.");
    setErro(null);
    setEnviando(true);
    const r = await entrarNaListaDeEspera(empresaId, { servicoId, data: dia, periodo, nomeCliente: nome.trim(), celular: celular.trim() });
    setEnviando(false);
    if (!r.ok) return setErro(r.mensagem);
    setPronto(
      r.jaEstava
        ? `Você já está na lista de espera de ${diaLongo(dia)}.`
        : `Pronto! Você está na lista de espera de ${diaLongo(dia)}. Se abrir um horário, a ${nomeLoja} te manda uma mensagem no WhatsApp com o link para confirmar.`
    );
  }

  if (pronto) {
    return (
      <p role="status" className={`${E.ok} mt-4 text-center`}>
        {pronto}
      </p>
    );
  }

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className={`${E.botaoContorno} mt-4`}>
        Entrar na lista de espera deste dia
      </button>
    );
  }

  return (
    <form onSubmit={entrar} aria-label="Lista de espera" className={`${E.cartao} mt-4 grid gap-4 p-5`}>
      <div>
        <p className={`${E.titulo} text-lg font-semibold`}>Lista de espera de {diaLongo(dia)}</p>
        <p className={`mt-1 text-sm ${E.suave}`}>Se alguém cancelar, a {nomeLoja} te avisa pelo WhatsApp, uma pessoa por vez, na ordem da lista.</p>
      </div>
      <div>
        <p className={E.rotulo}>Qual horário fica bom?</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Horário que fica bom">
          {PERIODOS.map((p) => (
            <button key={p.rotulo} type="button" role="radio" aria-checked={periodo === p.valor} onClick={() => setPeriodo(p.valor)} className={`${periodo === p.valor ? E.chipAtivo : E.chip} px-4 py-2`}>
              {p.rotulo}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label htmlFor="espera-nome" className={E.rotulo}>
          Seu nome
        </label>
        <input id="espera-nome" className={E.campo} value={nome} onChange={(e) => aoMudarNome(filtrarNomeDePessoa(e.target.value))} autoComplete="name" autoCapitalize="words" maxLength={80} required />
      </div>
      <div>
        <label htmlFor="espera-celular" className={E.rotulo}>
          Seu WhatsApp (com DDD)
        </label>
        <input id="espera-celular" className={E.campo} type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 91234-5678" value={celular} onChange={(e) => aoMudarCelular(mascaraTelefone(e.target.value))} maxLength={20} required />
        <p className={`mt-1.5 text-xs ${E.suave}`}>
          Usamos só para avisar se abrir um horário. Ao entrar na lista, você concorda com a{" "}
          <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
            política de privacidade
          </a>
          .
        </p>
      </div>
      {erro && (
        <p role="alert" className={E.erro}>
          {erro}
        </p>
      )}
      <button type="submit" disabled={enviando} className={E.botao}>
        {enviando ? "Entrando…" : "Entrar na lista de espera"}
      </button>
    </form>
  );
}
