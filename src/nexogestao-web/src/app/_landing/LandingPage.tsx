// Página inicial pública: o que o NexoGestão faz e o caminho para começar o teste.
// É desenhada no servidor (aparece na hora, sem esperar o JavaScript); só as abas de tipo de negócio e o botão de
// tema rodam no navegador. Textos ficam em lib/landing.ts, conferidos por testes/landing.test.mjs.
import Link from "next/link";
import ThemeToggle from "../_components/ThemeToggle";
import { MoldiraCelular, TelaAgendamentoPublico } from "./DeviceFrames";
import { JanelaDoSistema } from "./TelasDoSistema";
import SeletorDeNicho from "./SeletorDeNicho";
import { BOTAO_PRINCIPAL, BOTAO_SECUNDARIO, DESTAQUE } from "./estilos";
import { PASSOS_PARA_COMECAR, PERGUNTAS_FREQUENTES, TELAS_DO_SISTEMA, linkDeCadastro } from "../../lib/landing";

export const DIAS_TESTE_GRATIS = 14;

const FUNCOES = ["Caixa", "Comandas", "Agenda", "Clientes", "Cobranças", "Relatórios", "Divulgação"];

export default function LandingPage() {
  return (
    <main className="min-h-dvh bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-slate-700 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="text-lg font-bold tracking-tight">
            NexoGestão
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex">
            <a href="#por-dentro" className="hover:text-slate-900 dark:hover:text-white">
              Veja por dentro
            </a>
            <a href="#recursos" className="hover:text-slate-900 dark:hover:text-white">
              Para o seu negócio
            </a>
            <a href="#perguntas" className="hover:text-slate-900 dark:hover:text-white">
              Dúvidas
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ThemeToggle suave />
            </div>
            <Link href="/login" className={`${BOTAO_SECUNDARIO} h-10 px-4 text-sm`}>
              Entrar
            </Link>
            <Link href="/cadastro" className={`${BOTAO_PRINCIPAL} hidden h-10 px-4 text-sm sm:inline-flex`}>
              Testar grátis
            </Link>
          </div>
        </div>
      </header>

      {/* Abertura */}
      <section className="bg-gradient-to-b from-slate-50 to-white dark:from-slate-800/40 dark:to-slate-900">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16">
          <div className="mx-auto max-w-3xl text-center">
            <h1 className="text-[2.2rem] font-bold leading-[1.1] tracking-tight sm:text-6xl">
              Um sistema com tudo que o seu negócio precisa. <span className={DESTAQUE}>Contrate só as funções que você vai usar.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600 dark:text-slate-300">
              Para lanchonetes, bares, lojas, salões e autônomos. Funciona no celular e no computador, sem instalar nada.
            </p>
            <ul className="mt-6 flex flex-wrap justify-center gap-2" aria-label="Funções do sistema">
              {FUNCOES.map((f) => (
                <li key={f} className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {f}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href={linkDeCadastro()} className={`${BOTAO_PRINCIPAL} h-12 text-base`}>
                Começar o teste grátis
              </Link>
              <a href="#por-dentro" className={`${BOTAO_SECUNDARIO} h-12 text-base`}>
                Ver as telas do sistema
              </a>
            </div>
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">{DIAS_TESTE_GRATIS} dias grátis · Sem cartão de crédito</p>
          </div>

          <div className="relative mx-auto mt-12 max-w-4xl pb-6 pr-4 sm:pr-10" aria-hidden="true">
            <JanelaDoSistema tela="caixa" />
            <MoldiraCelular className="absolute -bottom-4 -right-4 hidden w-[190px] sm:block">
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">Link de agendamento</p>
              <TelaAgendamentoPublico />
            </MoldiraCelular>
          </div>
        </div>
      </section>

      {/* Telas do sistema por dentro */}
      <section id="por-dentro" className="scroll-mt-16 py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className={`text-sm font-semibold uppercase tracking-[0.18em] ${DESTAQUE}`}>Veja por dentro</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">É assim que você usa no dia a dia</h2>
            <p className="mt-3 text-lg text-slate-600 dark:text-slate-300">Telas do sistema, com nomes e valores de exemplo.</p>
          </div>

          <div className="mt-14 grid gap-16">
            {TELAS_DO_SISTEMA.map((t, i) => (
              <div key={t.chave} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
                <div className={i % 2 === 1 ? "lg:order-2" : ""}>
                  <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">{t.ramos}</p>
                  <h3 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{t.titulo}</h3>
                  <p className="mt-3 text-lg leading-relaxed text-slate-600 dark:text-slate-300">{t.texto}</p>
                </div>
                <div aria-hidden="true">
                  <JanelaDoSistema tela={t.chave} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Contrate só o que precisa: recursos por tipo de negócio */}
      <section id="recursos" className="scroll-mt-16 border-y border-slate-200 bg-slate-50 py-16 dark:border-slate-700 dark:bg-slate-800/40">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Contrate só o que o seu negócio precisa</h2>
            <p className="mt-3 text-lg text-slate-600 dark:text-slate-300">
              Nem tudo vem junto. Cada função tem o seu valor, e você escolhe quais quer contratar. Veja abaixo as funções de cada tipo de negócio. Quer outra depois? É só pedir.
            </p>
          </div>
          <SeletorDeNicho />
        </div>
      </section>

      {/* Como começar */}
      <section id="como-comecar" className="scroll-mt-16 py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">Comece hoje, em três passos</h2>
          <ol className="mt-10 grid gap-5 sm:grid-cols-3">
            {PASSOS_PARA_COMECAR.map((p, i) => (
              <li key={p.titulo} className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-800">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-900 dark:bg-emerald-400/20 dark:text-emerald-100">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-lg font-semibold">{p.titulo}</h3>
                <p className="mt-1 text-base text-slate-600 dark:text-slate-300">{p.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Dúvidas */}
      <section id="perguntas" className="scroll-mt-16 border-t border-slate-200 bg-slate-50 py-16 dark:border-slate-700 dark:bg-slate-800/40">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight sm:text-4xl">Dúvidas comuns</h2>
          <div className="mt-8 grid gap-3">
            {PERGUNTAS_FREQUENTES.map((f) => (
              <details key={f.pergunta} className="group rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-lg font-semibold">
                  {f.pergunta}
                  <span className={`text-2xl transition group-open:rotate-45 ${DESTAQUE}`} aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-base text-slate-600 dark:text-slate-300">{f.resposta}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-4xl rounded-3xl bg-slate-900 p-8 text-center text-white shadow-xl dark:bg-slate-800 sm:p-14">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Teste no seu negócio, sem compromisso</h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-slate-300">
            {DIAS_TESTE_GRATIS} dias grátis e sem cartão de crédito. Crie a conta e veja funcionando no seu dia.
          </p>
          <Link
            href="/cadastro"
            className="mt-8 inline-flex h-12 w-full items-center justify-center rounded-full bg-white px-8 text-base font-semibold text-slate-900 transition hover:bg-emerald-50 sm:w-auto"
          >
            Criar minha conta grátis
          </Link>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="border-t border-slate-200 py-10 dark:border-slate-700">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 text-center sm:px-6">
          <span className="text-base font-bold tracking-tight">NexoGestão</span>
          <div className="flex flex-wrap justify-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <Link href="/login" className="hover:text-slate-900 dark:hover:text-white">
              Entrar
            </Link>
            <Link href="/cadastro" className="hover:text-slate-900 dark:hover:text-white">
              Testar grátis
            </Link>
            <Link href="/privacidade" className="hover:text-slate-900 dark:hover:text-white">
              Privacidade
            </Link>
          </div>
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">© {new Date().getFullYear()} NexoGestão</p>
        </div>
      </footer>
    </main>
  );
}
