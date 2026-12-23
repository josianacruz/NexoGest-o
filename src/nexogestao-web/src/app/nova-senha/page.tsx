"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { API_URL, FalhaDeRede, apiFetch } from "../../lib/api";
import { codigoDoEndereco, oQueFaltaNaSenha } from "../../lib/senha";
import ThemeToggle from "../_components/ThemeToggle";
import AvisoDeConexao from "../_components/AvisoDeConexao";
import { SUAVE } from "../_suave/tokens";
import { pedirParaGuardarSenha } from "../../lib/guardarSenha";

const CHAVE_EMAIL = "nexo_email_lembrado"; // o mesmo e-mail que a tela de entrar lembra neste aparelho

// Página aberta pelo link do e-mail "Esqueci minha senha": a pessoa cria a senha nova.
export default function NovaSenhaPage() {
  const [codigo, setCodigo] = useState<string | null>(null);
  const [lido, setLido] = useState(false);
  const [senha, setSenha] = useState("");
  const [repetir, setRepetir] = useState("");
  const [mostrar, setMostrar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // E-mail desta conta, se a tela de entrar já o lembrou neste aparelho: assim o celular sabe de qual conta trocar a senha.
  const [emailLembrado, setEmailLembrado] = useState("");

  useEffect(() => {
    try {
      setEmailLembrado(localStorage.getItem(CHAVE_EMAIL) ?? "");
    } catch {
      /* sem armazenamento */
    }
    setCodigo(codigoDoEndereco(window.location.search));
    setLido(true);
  }, []);

  const falta = oQueFaltaNaSenha(senha);

  async function salvar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (salvando || !codigo) return;
    // Com "mostrar as senhas" ligado os campos viram texto e o celular não reconhece a senha para salvar.
    if (mostrar) flushSync(() => setMostrar(false));
    if (falta.length > 0) return setErro(`Falta na senha: ${falta.join(", ")}.`);
    if (senha !== repetir) return setErro("As duas senhas estão diferentes.");
    setErro(null);
    setSalvando(true);
    try {
      const res = await apiFetch(`${API_URL}/api/auth/nova-senha`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigo, novaSenha: senha }),
      }, { timeoutMs: 90_000 }); // o servidor grátis pode levar cerca de 1 minuto para acordar
      const d = await res.json().catch(() => null);
      if (res.ok) {
        if (emailLembrado) await pedirParaGuardarSenha(emailLembrado, senha);
        setPronto(d?.mensagem ?? "Senha trocada.");
      }
      else setErro(d?.mensagem ?? "Não foi possível trocar a senha.");
    } catch (err) {
      setErro(err instanceof FalhaDeRede ? "O servidor estava dormindo e não respondeu a tempo. Espere 1 minuto e tente de novo." : "Não foi possível trocar a senha. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <main className={`relative min-h-dvh ${SUAVE.pagina}`}>
      <AvisoDeConexao />
      <ThemeToggle suave className="absolute right-4 top-4" />
      <div className="flex min-h-dvh items-center justify-center px-4 py-10">
        <div className={`${SUAVE.cartao} w-full max-w-sm p-7`}>
          <h1 className="mb-4 text-2xl font-bold tracking-tight">Criar senha nova</h1>

          {pronto ? (
            <div className="grid gap-4">
              <p role="status" className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
                {pronto}
              </p>
              <Link href="/login" className={SUAVE.botaoPrimario}>
                Entrar
              </Link>
            </div>
          ) : lido && !codigo ? (
            <div className="grid gap-4">
              <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>Este endereço está incompleto. Abra o link do e-mail de novo, ou peça um link novo.</p>
              <Link href="/esqueci-senha" className={SUAVE.botaoSecundario}>
                Pedir um link novo
              </Link>
            </div>
          ) : (
            <form onSubmit={salvar} method="post" action="#" className="grid gap-4" autoComplete="on">
              {/* Campo escondido com o e-mail: o celular usa para atualizar a senha guardada da conta certa. */}
              {emailLembrado && (
                <input type="email" name="email" autoComplete="username" value={emailLembrado} readOnly hidden aria-hidden="true" tabIndex={-1} />
              )}
              <div>
                <label htmlFor="senha" className={SUAVE.rotulo}>
                  Senha nova
                </label>
                <input id="senha" name="new-password" type={mostrar ? "text" : "password"} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} required className={SUAVE.campo} />
                {senha.length > 0 && falta.length > 0 && <p className={`mt-1 text-xs ${SUAVE.textoSuave}`}>Falta: {falta.join(", ")}.</p>}
              </div>
              <div>
                <label htmlFor="repetir" className={SUAVE.rotulo}>
                  Repita a senha nova
                </label>
                <input id="repetir" name="repetir-senha" type={mostrar ? "text" : "password"} autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} required className={SUAVE.campo} />
              </div>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                <input type="checkbox" className="h-5 w-5 accent-violet-500" checked={mostrar} onChange={(e) => setMostrar(e.target.checked)} />
                Mostrar as senhas
              </label>
              {erro && (
                <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                  {erro}{" "}
                  {erro.includes("link") && (
                    <Link href="/esqueci-senha" className="underline underline-offset-2">
                      Pedir um link novo
                    </Link>
                  )}
                </p>
              )}
              <button type="submit" disabled={salvando || !codigo} className={SUAVE.botaoPrimario}>
                {salvando ? "Salvando…" : "Salvar senha nova"}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
