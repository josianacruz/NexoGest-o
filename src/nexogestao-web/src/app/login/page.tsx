"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { API_URL, apiFetch, textoDoErro } from "../../lib/api";
import { encerrarSessao, obterRefreshToken, obterToken, saiuMantendoLogin, salvarSessao, voltarSemSenha } from "../../lib/auth";
import ThemeToggle from "../_components/ThemeToggle";
import AvisoDeConexao from "../_components/AvisoDeConexao";
import { SUAVE } from "../_suave/tokens";
import SegundaEtapaDoLogin from "../_comum/SegundaEtapaDoLogin";
import { guardarSeloDoAparelho, pedeCodigo, seloDoAparelho, type RespostaDoLogin } from "../../lib/aparelho";

const CHAVE_EMAIL = "nexo_email_lembrado"; // só o e-mail fica neste aparelho; a senha nunca é guardada pelo sistema

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [lembrar, setLembrar] = useState(true);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  // Senha certa, mas falta o código (aparelho novo, outra cidade ou app autenticador).
  const [segunda, setSegunda] = useState<Extract<RespostaDoLogin, { etapa: string }> | null>(null);
  // Saiu mantendo o login salvo neste aparelho: voltar é um toque, sem digitar a senha.
  const [saiu, setSaiu] = useState(false);
  const router = useRouter();

  async function concluirEntrada(data: Extract<RespostaDoLogin, { token: string }>) {
    salvarSessao(data.token, data.refreshToken, lembrar);
    guardarSeloDoAparelho(data.aparelho);
    try {
      if (lembrar) localStorage.setItem(CHAVE_EMAIL, email.trim());
      else localStorage.removeItem(CHAVE_EMAIL);
    } catch {
      /* ignora */
    }

    // Onde o navegador suporta, pede para ele oferecer "Salvar senha?". O sistema não guarda a senha.
    // No iPhone esse aviso pode não aparecer — por isso a tela não promete que ele vai aparecer:
    // quem mantém a pessoa conectada é a sessão salva ("Manter conectado neste aparelho").
    try {
      const W = window as unknown as { PasswordCredential?: new (d: { id: string; password: string; name?: string }) => Credential };
      if (W.PasswordCredential && navigator.credentials?.store) {
        await navigator.credentials.store(new W.PasswordCredential({ id: email.trim(), password: senha, name: email.trim() }));
      }
    } catch {
      /* a pessoa recusou ou o navegador não suporta: segue o login */
    }
    // Administradora sem o app autenticador: vai direto para a tela de ligar o app.
    router.push(data.precisaLigarAutenticador ? "/seguranca?admin=1" : "/inicio");
  }

  // Quem já entrou neste aparelho não digita a senha de novo: vai direto pro Início
  // (a sessão se renova sozinha; se tiver expirado de verdade, volta pra cá).
  useEffect(() => {
    if (saiuMantendoLogin()) setSaiu(true);
    else if (obterToken() || obterRefreshToken()) router.replace("/inicio");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Já preenche o e-mail de quem entrou antes neste aparelho.
  useEffect(() => {
    try {
      const salvo = localStorage.getItem(CHAVE_EMAIL);
      if (salvo) setEmail(salvo);
    } catch {
      /* sem armazenamento: digita */
    }
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (carregando) return;
    // Com "mostrar senha" ligado o campo vira texto e o celular não reconhece a senha para salvar: volta a esconder antes.
    if (mostrarSenha) flushSync(() => setMostrarSenha(false));
    setErro(null);
    setCarregando(true);
    try {
      const res = await apiFetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), senha, aparelho: seloDoAparelho() }),
      });
      if (!res.ok) {
        // Mostra a explicação do servidor (conta travada, servidor reconectando ao banco...). Sem ela, o padrão de cada caso.
        const corpo = await res.json().catch(() => null);
        const doServidor = corpo && typeof corpo.mensagem === "string" ? corpo.mensagem : null;
        if (doServidor) throw new Error(doServidor);
        if (res.status === 429) throw new Error("Muitas tentativas. Aguarde um instante e tente de novo.");
        if (res.status >= 500) throw new Error("O servidor teve um problema agora. Tente de novo em alguns segundos.");
        throw new Error("E-mail ou senha inválidos.");
      }
      const data = (await res.json()) as RespostaDoLogin;
      if (pedeCodigo(data)) {
        setSegunda(data);
        return;
      }
      await concluirEntrada(data);
    } catch (err) {
      setErro(textoDoErro(err, err instanceof Error ? err.message : "Não foi possível entrar. Tente de novo."));
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className={`relative min-h-dvh ${SUAVE.pagina}`}>
      <AvisoDeConexao />
      <ThemeToggle suave className="absolute right-4 top-4" />
      <div className="flex min-h-dvh items-center justify-center px-4 py-10">
        <div className={`${SUAVE.cartao} w-full max-w-sm p-7`}>
          <h1 className="text-2xl font-bold tracking-tight">NexoGestão</h1>
          <p className={`mb-6 mt-1 text-sm ${SUAVE.textoSuave}`}>Entre para continuar</p>

          {saiu && !segunda && (
            <div className="grid gap-4">
              <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloInfo}`}>
                Você saiu, mas seu login ficou salvo neste aparelho{email ? <> para <strong>{email}</strong></> : null}. Toque para voltar sem digitar a senha.
              </p>
              <button
                type="button"
                className={SUAVE.botaoPrimario}
                onClick={() => {
                  voltarSemSenha();
                  router.replace("/inicio");
                }}
              >
                Entrar de novo
              </button>
              <button
                type="button"
                className={`text-center text-sm font-medium ${SUAVE.textoSuave} underline underline-offset-2`}
                onClick={() => {
                  encerrarSessao();
                  setSaiu(false);
                }}
              >
                Entrar com outra conta
              </button>
            </div>
          )}
          {segunda && (
            <SegundaEtapaDoLogin
              etapa={segunda.etapa}
              desafio={segunda.desafio}
              email={"email" in segunda ? segunda.email : undefined}
              motivo={"motivo" in segunda ? segunda.motivo : undefined}
              aoEntrar={concluirEntrada}
              aoVoltar={() => setSegunda(null)}
            />
          )}
          {/* name/id/autoComplete + method=post: é o que faz o navegador reconhecer o login e oferecer para guardar a senha */}
          <form onSubmit={handleSubmit} method="post" action="#" className={segunda || saiu ? "hidden" : "grid gap-4"} autoComplete="on">
            <div>
              <label htmlFor="email" className={SUAVE.rotulo}>
                E-mail
              </label>
              <input
                id="email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value.toLowerCase())}
                required
                className={SUAVE.campo}
              />
            </div>
            <div>
              <label htmlFor="senha" className={SUAVE.rotulo}>
                Senha
              </label>
              <div className="relative">
                <input
                  id="senha"
                  name="senha"
                  type={mostrarSenha ? "text" : "password"}
                  autoComplete="current-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  required
                  className={`${SUAVE.campo} !pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((v) => !v)}
                  aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-xl text-lg hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  {mostrarSenha ? "🙈" : "👁️"}
                </button>
              </div>
            </div>

            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input type="checkbox" className="h-5 w-5 accent-violet-500" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} />
              Manter conectado neste aparelho
            </label>
            {erro && (
              <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                {erro}
              </p>
            )}
            <button type="submit" disabled={carregando} className={SUAVE.botaoPrimario}>
              {carregando ? "Entrando…" : "Entrar"}
            </button>
            <Link href="/esqueci-senha" className={`text-center text-sm font-medium ${SUAVE.textoSuave} underline underline-offset-2`}>
              Esqueci minha senha
            </Link>
          </form>
        </div>
      </div>
    </main>
  );
}
