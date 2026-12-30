"use client";

import { Suspense, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { API_URL, apiFetch, textoDoErro } from "../../lib/api";
import { definirEmpresaAtiva } from "../../lib/empresaAtiva";
import { TIPOS_DE_NEGOCIO, tipoPorNumero, tipoPorPerfil } from "../../lib/tiposDeNegocio";
import { CartoesDeRamo } from "../_suave/CartoesDeRamo";
import { perfilDoParametro } from "../../lib/landing";
import { salvarSessao } from "../../lib/auth";
import { telefoneDoCadastro } from "../../lib/telefone";
import { pedirParaGuardarSenha } from "../../lib/guardarSenha";
import ThemeToggle from "../_components/ThemeToggle";
import AvisoDeConexao from "../_components/AvisoDeConexao";
import { SUAVE } from "../_suave/tokens";
import { filtrarNomeDeItem, filtrarNomeDePessoa, mascaraTelefone } from "../../lib/campos";
import { DICA_DA_SENHA, SENHA_MINIMO } from "../../lib/senha";
import { guardarSeloDoAparelho, seloDoAparelho } from "../../lib/aparelho";

const DIAS_TESTE_GRATIS = 14;

interface ErroIdentity {
  code?: string;
  description?: string;
}

// O Identity (backend) só valida a senha na hora de enviar e devolve a mensagem em inglês
// (ex.: "Passwords must have at least one non alphanumeric character."). Como a pessoa só
// descobre a regra depois de tentar, traduzimos os códigos conhecidos para algo compreensível.
const ERROS_SENHA: Record<string, string> = {
  PasswordTooShort: "A senha precisa ter pelo menos 10 caracteres. Pode ser uma frase.",
  PasswordTooLong: "A senha pode ter até 128 caracteres.",
  PasswordTooCommon: "Essa senha é muito usada e fácil de adivinhar. Escolha outra, pode ser uma frase.",
  PasswordHasEmail: "A senha não pode ter o seu e-mail. Escolha outra.",
  PasswordRequiresUniqueChars: "A senha precisa ter pelo menos 4 caracteres diferentes.",
  PasswordRequiresNonAlphanumeric: "A senha precisa ter pelo menos um símbolo (ex.: @ ! # $ %).",
  PasswordRequiresDigit: "A senha precisa ter pelo menos um número.",
  PasswordRequiresLower: "A senha precisa ter pelo menos uma letra minúscula.",
  PasswordRequiresUpper: "A senha precisa ter pelo menos uma letra maiúscula.",
  DuplicateUserName: "Esse e-mail já tem cadastro no NexoGestão. Entre com ele, ou toque em \"Esqueci minha senha\" se não lembrar a senha.",
};

// Quem chega da página inicial pelo botão de um tipo de negócio (/cadastro?tipo=salao) já encontra o tipo escolhido.
function tipoDoEndereco(valor: string | null): number | null {
  const perfil = perfilDoParametro(valor);
  return TIPOS_DE_NEGOCIO.find((t) => t.perfil === perfil)?.tipoNegocio ?? null;
}

// Depósito e App Entrega têm o mesmo tipo da loja (Comercio): o link (/cadastro?tipo=entrega) já diz o perfil.
function perfilDoEndereco(valor: string | null): string | null {
  const perfil = perfilDoParametro(valor);
  return perfil === "Deposito" || perfil === "Entrega" ? perfil : null;
}

export default function CadastroPage() {
  // useSearchParams precisa de Suspense para a página continuar pronta de antemão (carrega rápido). Enquanto o
  // navegador não lê o endereço, aparece o mesmo formulário sem tipo escolhido.
  return (
    <Suspense fallback={<FormularioDeCadastro tipoInicial={null} />}>
      <CadastroComTipoDoEndereco />
    </Suspense>
  );
}

function CadastroComTipoDoEndereco() {
  const parametros = useSearchParams();
  return <FormularioDeCadastro tipoInicial={tipoDoEndereco(parametros.get("tipo"))} perfilInicial={perfilDoEndereco(parametros.get("tipo"))} continuar={parametros.get("continuar") === "1"} />;
}

function FormularioDeCadastro({ tipoInicial, perfilInicial = null, continuar = false }: { tipoInicial: number | null; perfilInicial?: string | null; continuar?: boolean }) {
  // continuar: a pessoa já tem login, mas a loja não foi cadastrada. Só pergunta o ramo e o nome do negócio.
  // Esta parte só desenha no navegador (fica dentro do Suspense do endereço), então pode ler o localStorage já aqui.
  const [jaLogada] = useState(() => continuar && typeof window !== "undefined" && !!localStorage.getItem("nexo_token"));
  const [nomeNegocio, setNomeNegocio] = useState("");
  const [nomePessoa, setNomePessoa] = useState("");
  // Se a conta foi criada e a loja não (internet caiu no meio), tentar de novo não pode cair em "e-mail já tem cadastro".
  const [contaCriadaPara, setContaCriadaPara] = useState<string | null>(null);
  const [tipo, setTipo] = useState<number | null>(tipoInicial);
  // 1º passo: só a pergunta do ramo. O formulário aparece depois, já dizendo o ramo escolhido (com "Trocar").
  const [passo, setPasso] = useState<"ramo" | "dados">(tipoInicial === null ? "ramo" : "dados");
  const [perfil, setPerfil] = useState<string | null>(perfilInicial); // Loja e Depósito têm o mesmo tipo (Comercio): o perfil separa
  const ramo = tipoPorPerfil(perfil) ?? tipoPorNumero(tipo);
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const router = useRouter();

  // Conta a visita na tela de cadastro (só a contagem, sem dado de quem visitou), uma vez por aba.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("nexo_visita_cadastro")) return;
      sessionStorage.setItem("nexo_visita_cadastro", "1");
    } catch {
      return;
    }
    fetch(`${API_URL}/api/publico/visitas/cadastro`, { method: "POST", keepalive: true }).catch(() => {});
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (carregando) return;
    // Com "mostrar senha" ligado o campo vira texto e o celular não reconhece a senha para salvar: volta a esconder antes.
    if (mostrarSenha) flushSync(() => setMostrarSenha(false));
    if (tipo === null) {
      setErro("Escolha o que você faz no seu negócio.");
      setPasso("ramo");
      return;
    }
    if (!jaLogada && !nomePessoa.trim()) {
      setErro("Escreva o seu nome.");
      return;
    }
    if (!jaLogada && !telefoneDoCadastro(telefone)) {
      setErro("Informe seu telefone com DDD (ex.: 16 99999-9999).");
      return;
    }
    setErro(null);
    setCarregando(true);
    try {
      const emailLimpo = email.trim();

      let token = jaLogada ? localStorage.getItem("nexo_token") ?? "" : "";
      if (!jaLogada && contaCriadaPara !== emailLimpo) {
      const resRegistro = await apiFetch(`${API_URL}/api/auth/registrar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailLimpo, senha, telefone: telefone.trim(), nome: nomePessoa.trim() }),
      });
      if (!resRegistro.ok) {
        const corpo: unknown = await resRegistro.json().catch(() => null);
        // Cadastros fechados (limite de contas) e excesso de tentativas respondem com { mensagem }.
        const mensagemDoServidor = corpo && !Array.isArray(corpo) ? (corpo as { mensagem?: string }).mensagem : undefined;
        if (mensagemDoServidor) throw new Error(mensagemDoServidor);
        const erros = Array.isArray(corpo) ? (corpo as ErroIdentity[]) : null;
        const primeiro = erros?.[0];
        const traduzido = primeiro?.code ? ERROS_SENHA[primeiro.code] : undefined;
        throw new Error(traduzido ?? primeiro?.description ?? "Não foi possível criar sua conta. Tente outro e-mail.");
      }
      // O aparelho em que a conta nasceu já fica confiável: entra sem pedir código por e-mail.
      const criado = await resRegistro.json().catch(() => null);
      guardarSeloDoAparelho(criado?.aparelho);
      setContaCriadaPara(emailLimpo);
      }

      if (!jaLogada) {
        const resLogin = await apiFetch(`${API_URL}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: emailLimpo, senha, aparelho: seloDoAparelho() }),
        });
        if (!resLogin.ok) throw new Error("Sua conta foi criada, mas não foi possível entrar agora. Toque em Criar minha conta de novo, ou entre pela tela de login.");
        const sessao = await resLogin.json();
        if (sessao?.etapa) {
          // Raro: o login pediu código (ex.: aparelho sem armazenamento). Termina pela tela de login, que pede o código.
          router.push("/login");
          return;
        }
        salvarSessao(sessao.token, sessao.refreshToken);
        token = sessao.token;
      }

      const resEmpresa = await apiFetch(`${API_URL}/api/empresas`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ nome: nomeNegocio.trim(), tipoNegocio: tipo, perfil: ramo?.perfil ?? null }),
      });
      if (!resEmpresa.ok) {
        const corpo = await resEmpresa.json().catch(() => null);
        throw new Error(corpo?.mensagem ?? "Sua conta foi criada, mas não foi possível cadastrar seu negócio. Toque em Criar minha conta de novo.");
      }
      const empresa = await resEmpresa.json();
      definirEmpresaAtiva(empresa.id);

      // Conta nova criada: pede ao celular/navegador para oferecer "Salvar senha?" (o sistema não guarda a senha).
      if (!jaLogada) await pedirParaGuardarSenha(emailLimpo, senha);
      router.push("/inicio");
    } catch (err) {
      setErro(textoDoErro(err, err instanceof Error ? err.message : "Não foi possível criar sua conta. Tente de novo."));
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
          <h1 className="text-2xl font-bold tracking-tight">{jaLogada ? "Falta pouco" : "Teste grátis"}</h1>
          <p className={`mb-6 mt-1 text-sm ${SUAVE.textoSuave}`}>
            {jaLogada ? "Sua conta já existe. Termine o cadastro do seu negócio para começar." : `${DIAS_TESTE_GRATIS} dias grátis, sem necessidade de cartão de crédito.`}
          </p>

          {passo === "ramo" ? (
            <div className="grid gap-4">
              <div>
                <h2 className="text-lg font-semibold">O que você faz no seu negócio?</h2>
                <p className={`mt-1 text-sm ${SUAVE.textoSuave}`}>Escolha o que mais parece com o seu dia a dia. O sistema mostra as telas certas para ele.</p>
              </div>
              <CartoesDeRamo
                escolhido={ramo?.perfil}
                aoEscolher={(t) => {
                  setTipo(t.tipoNegocio);
                  setPerfil(t.perfil);
                  setErro(null);
                }}
              />
              {erro && (
                <p role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                  {erro}
                </p>
              )}
              <button
                type="button"
                disabled={tipo === null}
                onClick={() => setPasso("dados")}
                className={SUAVE.botaoPrimario}
              >
                {ramo ? `Continuar como "${ramo.acao}"` : "Escolha uma opção acima"}
              </button>
              <p className={`text-center text-xs ${SUAVE.textoFraco}`}>
                Já tem conta?{" "}
                <Link href="/login" className="font-semibold text-violet-700 hover:underline dark:text-violet-300">
                  Entrar
                </Link>
              </p>
            </div>
          ) : (
          <form onSubmit={handleSubmit} method="post" action="#" className="grid gap-4" autoComplete="on">
            {ramo && (
              <div className={`flex items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-3 dark:border-violet-300/30 dark:bg-violet-300/10`}>
                <span className="text-2xl" aria-hidden="true">
                  {ramo.icone}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-xs ${SUAVE.textoSuave}`}>Seu negócio</span>
                  <span className="block text-sm font-semibold">{ramo.acao}</span>
                </span>
                <button type="button" onClick={() => setPasso("ramo")} className="rounded-xl px-3 py-2 text-sm font-semibold text-violet-700 hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-violet-300/20">
                  Trocar
                </button>
              </div>
            )}
            <div>
              <label htmlFor="nomeNegocio" className={SUAVE.rotulo}>
                Nome do seu negócio
              </label>
              <input
                id="nomeNegocio"
                name="nomeNegocio"
                type="text"
                autoComplete="organization"
                maxLength={120}
                value={nomeNegocio}
                onChange={(e) => setNomeNegocio(filtrarNomeDeItem(e.target.value))}
                required
                className={SUAVE.campo}
              />
            </div>
            {!jaLogada && (
              <>
            <div>
              <label htmlFor="nomePessoa" className={SUAVE.rotulo}>
                Seu nome
              </label>
              <input
                id="nomePessoa"
                name="name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={nomePessoa}
                onChange={(e) => setNomePessoa(filtrarNomeDePessoa(e.target.value))}
                required
                className={SUAVE.campo}
              />
            </div>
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
              <label htmlFor="telefone" className={SUAVE.rotulo}>
                Telefone (WhatsApp) com DDD
              </label>
              <input
                id="telefone"
                name="telefone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="(16) 99999-9999"
                value={telefone}
                onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                required
                className={SUAVE.campo}
              />
            </div>
            <div>
              <label htmlFor="senha" className={SUAVE.rotulo}>
                Crie uma senha
              </label>
              <div className="relative">
                <input
                  id="senha"
                  name="senha"
                  type={mostrarSenha ? "text" : "password"}
                  autoComplete="new-password"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  required
                  minLength={SENHA_MINIMO}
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
              <p className={`mt-1.5 text-xs ${SUAVE.textoFraco}`}>{DICA_DA_SENHA}</p>
            </div>

              </>
            )}

            {erro && (
              <div role="alert" className={`rounded-2xl p-3 text-sm ${SUAVE.seloErro}`}>
                <p>{erro}</p>
                {erro.includes("já tem cadastro") && (
                  <p className="mt-2 flex flex-wrap gap-3 font-semibold">
                    <Link href="/login" className="underline">
                      Entrar
                    </Link>
                    <Link href="/esqueci-senha" className="underline">
                      Esqueci minha senha
                    </Link>
                  </p>
                )}
              </div>
            )}
            <button type="submit" disabled={carregando} className={SUAVE.botaoPrimario}>
              {carregando ? (jaLogada ? "Salvando…" : "Criando sua conta…") : jaLogada ? "Começar a usar" : "Criar minha conta grátis"}
            </button>
            <p className={`text-center text-xs ${SUAVE.textoFraco}`}>
              Já tem conta?{" "}
              <Link href="/login" className="font-semibold text-violet-700 hover:underline dark:text-violet-300">
                Entrar
              </Link>
            </p>
          </form>
          )}
        </div>
      </div>
    </main>
  );
}
