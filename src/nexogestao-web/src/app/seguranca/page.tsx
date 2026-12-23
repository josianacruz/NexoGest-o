"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { API_URL, apiFetch, textoDoErro } from "../../lib/api";
import { obterToken, salvarSessao } from "../../lib/auth";
import { guardarSeloDoAparelho, limparCodigo } from "../../lib/aparelho";
import ThemeToggle from "../_components/ThemeToggle";
import AvisoDeConexao from "../_components/AvisoDeConexao";
import { SUAVE } from "../_suave/tokens";

type Situacao = {
  autenticadorLigado: boolean;
  codigosDeRecuperacaoRestantes: number;
  emailConfirmado: boolean;
  email: string | null;
  ehAdministradora: boolean;
  administradoraLiberada: boolean;
};

// Segurança da conta (auditoria de segurança, etapa 2): ligar o app autenticador (obrigatório para a administradora,
// opcional para as donas) e guardar os códigos de recuperação. Fica fora do menu da loja para funcionar mesmo numa
// conta sem loja, como a da administradora.
export default function SegurancaPage() {
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [chave, setChave] = useState<{ chave: string; link: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [codigosNovos, setCodigosNovos] = useState<string[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [desligando, setDesligando] = useState(false);
  const [pedidoAdmin, setPedidoAdmin] = useState(false);

  const cabecalho = useCallback(() => ({ "Content-Type": "application/json", Authorization: `Bearer ${obterToken() ?? ""}` }), []);

  const carregar = useCallback(async () => {
    if (!obterToken()) {
      window.location.assign("/login");
      return;
    }
    try {
      const res = await apiFetch(`${API_URL}/api/conta/seguranca`, { headers: cabecalho(), cache: "no-store" });
      if (!res.ok) throw new Error("Não consegui abrir a segurança da conta. Tente de novo.");
      setSituacao(await res.json());
    } catch (e) {
      setErro(textoDoErro(e, e instanceof Error ? e.message : "Não consegui abrir a segurança da conta."));
    }
  }, [cabecalho]);

  useEffect(() => {
    setPedidoAdmin(new URLSearchParams(window.location.search).get("admin") === "1");
    carregar();
  }, [carregar]);

  async function chamar(caminho: string, corpo?: object) {
    setErro(null);
    setAviso(null);
    setOcupado(true);
    try {
      const res = await apiFetch(`${API_URL}/api/conta/seguranca/${caminho}`, { method: "POST", headers: cabecalho(), body: JSON.stringify(corpo ?? {}) });
      const dados = await res.json().catch(() => null);
      if (!res.ok) throw new Error(dados?.mensagem ?? "Não deu certo. Tente de novo.");
      return dados;
    } catch (e) {
      setErro(textoDoErro(e, e instanceof Error ? e.message : "Não deu certo. Tente de novo."));
      return null;
    } finally {
      setOcupado(false);
    }
  }

  async function iniciar() {
    const dados = await chamar("autenticador/iniciar");
    if (dados) {
      setChave(dados);
      setCodigo("");
    }
  }

  async function ativar(e: React.FormEvent) {
    e.preventDefault();
    const dados = await chamar("autenticador/ativar", { codigo: limparCodigo(codigo) });
    if (!dados) return;
    salvarSessao(dados.token, dados.refreshToken);
    guardarSeloDoAparelho(dados.aparelho);
    setChave(null);
    setCodigo("");
    setCodigosNovos(dados.codigosDeRecuperacao);
    await carregar();
  }

  async function novosCodigos(e: React.FormEvent) {
    e.preventDefault();
    const dados = await chamar("codigos-de-recuperacao", { codigo: limparCodigo(codigo) });
    if (!dados) return;
    setCodigo("");
    setCodigosNovos(dados.codigosDeRecuperacao);
    await carregar();
  }

  async function desligar(e: React.FormEvent) {
    e.preventDefault();
    const dados = await chamar("autenticador/desligar", { codigo: limparCodigo(codigo) });
    if (!dados) return;
    salvarSessao(dados.token, dados.refreshToken);
    guardarSeloDoAparelho(dados.aparelho);
    setCodigo("");
    setDesligando(false);
    setAviso("O app autenticador foi desligado nesta conta.");
    await carregar();
  }

  async function esquecerAparelhos() {
    if (!window.confirm("Os outros celulares e computadores vão pedir o código de novo na próxima entrada, e quem estiver logado neles sai. Este aparelho continua lembrado. Continuar?")) return;
    const dados = await chamar("esquecer-aparelhos");
    if (!dados) return;
    salvarSessao(dados.token, dados.refreshToken);
    guardarSeloDoAparelho(dados.aparelho);
    setAviso("Pronto. Os outros aparelhos vão pedir o código na próxima entrada.");
  }

  // A chave vai sem espaços: os apps aceitam assim e o colar não quebra no meio.
  async function copiarChave() {
    if (!chave) return;
    try {
      await navigator.clipboard.writeText(chave.chave.replace(/\s+/g, ""));
      setAviso("Chave copiada. No app autenticador, toque em Inserir chave de configuração e cole.");
    } catch {
      setAviso("Não consegui copiar. Segure o dedo sobre a chave para copiar, ou digite ela no app.");
    }
  }

  async function copiar() {
    if (!codigosNovos) return;
    try {
      await navigator.clipboard.writeText(codigosNovos.join("\n"));
      setAviso("Códigos copiados. Cole num lugar seguro, fora do celular (por exemplo, num papel guardado em casa).");
    } catch {
      setAviso("Não consegui copiar. Anote os códigos num papel.");
    }
  }

  return (
    <main className={`relative min-h-dvh ${SUAVE.pagina}`}>
      <AvisoDeConexao />
      <ThemeToggle suave className="absolute right-4 top-4" />
      <div className="mx-auto grid w-full max-w-md gap-4 px-4 py-10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Segurança da conta</h1>
          {situacao?.email && <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>{situacao.email}</p>}
        </div>

        {pedidoAdmin && situacao?.ehAdministradora && !situacao.autenticadorLigado && (
          <p className={`rounded-2xl p-3 text-sm ${SUAVE.seloAviso}`}>
            Para abrir a Administração e as lojas dos clientes, a sua conta precisa do código do app autenticador. Ligue abaixo: leva uns 2 minutos.
          </p>
        )}

        {erro && (
          <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
            {erro}
          </p>
        )}
        {aviso && (
          <p role="status" className={`rounded-2xl p-3 text-sm ${SUAVE.seloOk}`}>
            {aviso}
          </p>
        )}

        {codigosNovos && (
          <section className={`${SUAVE.cartao} grid gap-3 p-5`}>
            <h2 className="text-lg font-semibold">Guarde estes códigos de recuperação</h2>
            <p className={`text-sm ${SUAVE.textoSuave}`}>
              Se você perder ou trocar o celular, cada código entra uma vez no lugar do código do app. Eles aparecem só agora. Anote num papel ou guarde fora deste celular.
            </p>
            <ul className="grid grid-cols-2 gap-2 font-mono text-base">
              {codigosNovos.map((c) => (
                <li key={c} className="rounded-xl bg-slate-100 px-3 py-2 text-center dark:bg-slate-700">
                  {c}
                </li>
              ))}
            </ul>
            <button type="button" onClick={copiar} className={SUAVE.botaoSecundario}>
              Copiar os códigos
            </button>
            <button type="button" onClick={() => setCodigosNovos(null)} className={SUAVE.botaoPrimario}>
              Já guardei
            </button>
          </section>
        )}

        {situacao && !codigosNovos && (
          <section className={`${SUAVE.cartao} grid gap-4 p-5`}>
            <div>
              <h2 className="text-lg font-semibold">Código do app autenticador</h2>
              <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>
                {situacao.autenticadorLigado
                  ? `Ligado. Toda vez que você entrar, o sistema pede os 6 números do app. Restam ${situacao.codigosDeRecuperacaoRestantes} códigos de recuperação.`
                  : "Desligado. Com ele ligado, mesmo quem descobrir a sua senha não entra sem o seu celular."}
              </p>
            </div>

            {!situacao.autenticadorLigado && !chave && (
              <button type="button" disabled={ocupado} onClick={iniciar} className={SUAVE.botaoPrimario}>
                Ligar o app autenticador
              </button>
            )}

            {!situacao.autenticadorLigado && chave && (
              <form onSubmit={ativar} className="grid gap-3">
                <ol className={`list-decimal space-y-2 pl-5 text-sm ${SUAVE.textoSuave}`}>
                  <li>Instale um app autenticador no celular: Google Authenticator ou Microsoft Authenticator (grátis, na loja de apps).</li>
                  <li>
                    Toque em <b>Copiar a chave</b>. No app, toque em <b>+</b> (ou <b>Adicionar um código</b>), depois em
                    <b> Inserir chave de configuração</b>, cole a chave, dê o nome NexoGestão e deixe <b>Baseada no horário</b>.
                  </li>
                  <li>Volte aqui e digite os 6 números que o app mostrar.</li>
                </ol>
                <p className={SUAVE.rotulo}>Sua chave</p>
                <p className="select-all break-all rounded-xl bg-slate-100 px-3 py-2 text-center font-mono text-base tracking-wider dark:bg-slate-700">{chave.chave}</p>
                <button type="button" onClick={copiarChave} className={SUAVE.botaoPrimario}>
                  Copiar a chave
                </button>
                <a href={chave.link} className={SUAVE.botaoSecundario}>
                  Ou abrir direto no app autenticador
                </a>
                <label htmlFor="codigo-app" className={SUAVE.rotulo}>
                  Código de 6 números do app
                </label>
                <input
                  id="codigo-app"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  className={`${SUAVE.campo} text-center text-2xl tracking-[0.3em]`}
                  required
                />
                <button type="submit" disabled={ocupado || limparCodigo(codigo).length !== 6} className={SUAVE.botaoPrimario}>
                  {ocupado ? "Conferindo…" : "Ligar"}
                </button>
              </form>
            )}

            {situacao.autenticadorLigado && !desligando && (
              <form onSubmit={novosCodigos} className="grid gap-3">
                <label htmlFor="codigo-novos" className={SUAVE.rotulo}>
                  Para gerar códigos de recuperação novos, digite o código do app
                </label>
                <input
                  id="codigo-novos"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  className={`${SUAVE.campo} text-center text-xl tracking-[0.3em]`}
                />
                <button type="submit" disabled={ocupado || limparCodigo(codigo).length !== 6} className={SUAVE.botaoSecundario}>
                  Gerar códigos novos
                </button>
                <button type="button" onClick={() => { setDesligando(true); setCodigo(""); }} className={`text-sm ${SUAVE.textoSuave} underline underline-offset-2`}>
                  Desligar o app autenticador
                </button>
              </form>
            )}

            {situacao.autenticadorLigado && desligando && (
              <form onSubmit={desligar} className="grid gap-3">
                <p className={`text-sm ${SUAVE.textoSuave}`}>
                  {situacao.ehAdministradora
                    ? "Sem o app, a sua conta deixa de abrir a Administração e as lojas dos clientes. Digite o código do app ou um código de recuperação para desligar."
                    : "Digite o código do app ou um código de recuperação para desligar."}
                </p>
                <input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  className={`${SUAVE.campo} text-center text-xl tracking-[0.2em]`}
                  aria-label="Código"
                  required
                />
                <button type="submit" disabled={ocupado || codigo.trim().length < 6} className={SUAVE.botaoSecundario}>
                  Desligar
                </button>
                <button type="button" onClick={() => setDesligando(false)} className={`text-sm ${SUAVE.textoSuave} underline underline-offset-2`}>
                  Cancelar
                </button>
              </form>
            )}
          </section>
        )}

        {situacao && (
          <section className={`${SUAVE.cartao} grid gap-1 p-5 text-sm`}>
            <h2 className="text-lg font-semibold">Aparelho novo</h2>
            <p className={SUAVE.textoSuave}>
              O código (do e-mail ou do app autenticador) só é pedido num celular ou computador novo, ou quando a entrada vem de uma cidade diferente.
              Depois disso o aparelho fica lembrado, mesmo se você sair da conta. Você também recebe um e-mail avisando de cada entrada num aparelho
              novo.
            </p>
            <p className={`mt-2 ${SUAVE.textoSuave}`}>Perdeu um celular ou entrou num computador que não é seu? Faça os outros aparelhos pedirem o código de novo.</p>
            <button type="button" disabled={ocupado} onClick={esquecerAparelhos} className={`mt-2 ${SUAVE.botaoSecundario}`}>
              Esquecer meus outros aparelhos
            </button>
          </section>
        )}

        <Link href="/inicio" className={`text-center text-sm font-medium ${SUAVE.textoSuave} underline underline-offset-2`}>
          Voltar para o início
        </Link>
      </div>
    </main>
  );
}
