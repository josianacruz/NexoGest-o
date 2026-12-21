"use client";

import Link from "next/link";
import { useState } from "react";
import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import ThemeToggle from "../_components/ThemeToggle";
import AvisoDeConexao from "../_components/AvisoDeConexao";
import { SUAVE } from "../_suave/tokens";

// Esqueci minha senha: a pessoa digita o e-mail e recebe um link para criar uma senha nova.
export default function EsqueciSenhaPage() {
  const [email, setEmail] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando) return;
    setErro(null);
    setAviso(null);
    setEnviando(true);
    try {
      const res = await apiFetch(`${API_URL}/api/auth/esqueci-senha`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      }, { timeoutMs: 90_000 }); // o servidor grátis pode levar cerca de 1 minuto para acordar
      const d = await res.json().catch(() => null);
      if (res.ok) setAviso(d?.mensagem ?? "Se esse e-mail tiver conta, mandamos um link.");
      else setErro(d?.mensagem ?? "Não foi possível enviar agora. Tente de novo em alguns minutos.");
    } catch (err) {
      setErro(err instanceof FalhaDeRede ? "O servidor estava dormindo e não respondeu a tempo. Espere 1 minuto e tente de novo." : "Não foi possível enviar. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <main className={`relative min-h-dvh ${SUAVE.pagina}`}>
      <AvisoDeConexao />
      <ThemeToggle suave className="absolute right-4 top-4" />
      <div className="flex min-h-dvh items-center justify-center px-4 py-10">
        <div className={`${SUAVE.cartao} w-full max-w-sm p-7`}>
          <h1 className="text-2xl font-bold tracking-tight">Esqueci minha senha</h1>
          <p className={`mb-6 mt-1 text-sm ${SUAVE.textoSuave}`}>Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.</p>

          <form onSubmit={enviar} className="grid gap-4">
            <div>
              <label htmlFor="email" className={SUAVE.rotulo}>
                E-mail
              </label>
              <input id="email" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value.toLowerCase())} required className={SUAVE.campo} />
            </div>
            {aviso && (
              <p role="status" className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
                {aviso}
              </p>
            )}
            {erro && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erro}
              </p>
            )}
            <button type="submit" disabled={enviando} className={SUAVE.botaoPrimario}>
              {enviando ? "Enviando…" : "Mandar o link"}
            </button>
            <Link href="/login" className={`text-center text-sm ${SUAVE.textoSuave} underline underline-offset-2`}>
              Voltar para entrar
            </Link>
          </form>
        </div>
      </div>
    </main>
  );
}
