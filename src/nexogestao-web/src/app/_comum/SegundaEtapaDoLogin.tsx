"use client";

import { useState } from "react";
import { API_URL, apiFetch, textoDoErro } from "../../lib/api";
import { guardarSeloDoAparelho, limparCodigo, type RespostaDoLogin } from "../../lib/aparelho";
import { SUAVE } from "../_suave/tokens";

type Sessao = Extract<RespostaDoLogin, { token: string }>;

// Segunda etapa do login (auditoria de segurança, etapa 2): depois da senha certa, pede o código de 6 números que
// chegou no e-mail (aparelho novo ou cidade diferente) ou o do app autenticador (conta com o app ligado).
export default function SegundaEtapaDoLogin({
  etapa,
  desafio,
  email,
  motivo,
  aoEntrar,
  aoVoltar,
}: {
  etapa: "email" | "app";
  desafio: string;
  email?: string;
  motivo?: "aparelho" | "cidade";
  aoEntrar: (sessao: Sessao) => void;
  aoVoltar: () => void;
}) {
  const [codigo, setCodigo] = useState("");
  const [recuperacao, setRecuperacao] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    setEnviando(true);
    try {
      const res = await apiFetch(`${API_URL}/api/auth/login/verificar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ desafio, codigo: limparCodigo(codigo), lembrarAparelho: lembrar }),
      });
      const corpo = await res.json().catch(() => null);
      if (!res.ok) {
        if (corpo?.codigo === "desafio_vencido" || corpo?.codigo === "codigo_vencido") {
          setErro(corpo.mensagem);
          return;
        }
        throw new Error(corpo?.mensagem ?? (res.status === 429 ? "Muitas tentativas. Espere 15 minutos." : "Código errado. Confira e digite de novo."));
      }
      guardarSeloDoAparelho(corpo.aparelho);
      aoEntrar(corpo as Sessao);
    } catch (err) {
      setErro(textoDoErro(err, err instanceof Error ? err.message : "Não consegui conferir o código. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  }

  const explicacao =
    etapa === "app"
      ? recuperacao
        ? "Digite um dos códigos de recuperação que você guardou (ex.: abcd-2345). Cada um vale uma vez só."
        : "Abra o app autenticador no celular e digite os 6 números que aparecem para NexoGestão."
      : motivo === "cidade"
        ? `Esta entrada veio de uma cidade diferente da de costume. Mandamos um código de 6 números para ${email ?? "o seu e-mail"}. Ele vale 10 minutos.`
        : `É a primeira vez que você entra por este aparelho. Mandamos um código de 6 números para ${email ?? "o seu e-mail"}. Ele vale 10 minutos.`;

  return (
    <form onSubmit={confirmar} className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">{etapa === "app" ? "Código do app autenticador" : "Confirme que é você"}</h2>
        <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>{explicacao}</p>
      </div>
      <div>
        <label htmlFor="codigo" className={SUAVE.rotulo}>
          {recuperacao ? "Código de recuperação" : "Código"}
        </label>
        <input
          id="codigo"
          name="codigo"
          inputMode={recuperacao ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={recuperacao ? 12 : 7}
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          required
          autoFocus
          className={`${SUAVE.campo} text-center text-2xl tracking-[0.3em]`}
        />
      </div>
      {etapa === "email" && <p className={`text-xs ${SUAVE.textoFraco}`}>Não chegou? Olhe a caixa de spam. Se passar de 10 minutos, volte e entre com a senha de novo.</p>}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input type="checkbox" className="h-5 w-5 accent-violet-500" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
        Este aparelho é meu: não pedir código por e-mail aqui por 30 dias
      </label>
      {erro && (
        <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
          {erro}
        </p>
      )}
      <button type="submit" disabled={enviando || codigo.trim().length < 6} className={SUAVE.botaoPrimario}>
        {enviando ? "Conferindo…" : "Entrar"}
      </button>
      {etapa === "app" && (
        <button
          type="button"
          onClick={() => {
            setRecuperacao((v) => !v);
            setCodigo("");
            setErro(null);
          }}
          className={`text-center text-sm font-medium ${SUAVE.textoSuave} underline underline-offset-2`}
        >
          {recuperacao ? "Usar o código do app" : "Perdi o celular: usar um código de recuperação"}
        </button>
      )}
      <button type="button" onClick={aoVoltar} className={`text-center text-sm ${SUAVE.textoSuave} underline underline-offset-2`}>
        Voltar
      </button>
    </form>
  );
}
