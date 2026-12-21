// Página inicial pública: o que o NexoGestão faz e o caminho para começar o teste.
// É desenhada no servidor (aparece na hora, sem esperar o JavaScript); só as abas de tipo de negócio e o botão de
// tema rodam no navegador. Textos dos recursos ficam em lib/landing.ts, conferidos por testes/landing.test.mjs.
import Link from "next/link";
import ThemeToggle from "../_components/ThemeToggle";
import { botaoPrimario, botaoSecundario } from "../_components/ui";
import { MolduraComputador, MoldiraCelular, TelaAgendamentoPublico, TelaVendas } from "./DeviceFrames";
import SeletorDeNicho from "./SeletorDeNicho";
import { NICHOS_DA_LANDING, PASSOS_PARA_COMECAR, PERGUNTAS_FREQUENTES, linkDeCadastro } from "../../lib/landing";

export const DIAS_TESTE_GRATIS = 14;

export default function LandingPage() {
  return (
    <main className="min-h-dvh bg-slate-50 text-slate-800 dark:bg-slate-900 dark:text-slate-100">
      {/* Cabeçalho */}
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur dark:border-slate-700 dark:bg-slate-900/85">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="text-lg font-bold tracking-tight">
            Nexo<span className="text-violet-700 dark:text-violet-300">Gestão</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 md:flex">
            <a href="#para-quem" className="hover:text-violet-700 dark:hover:text-violet-300">
              Para quem é
            </a>
            <a href="#recursos" className="hover:text-violet-700 dark:hover:text-violet-300">
              O que faz
            </a>
            <a href="#como-comecar" className="hover:text-violet-700 dark:hover:text-violet-300">
              Como começar
            </a>
            <a href="#perguntas" className="hover:text-violet-700 dark:hover:text-violet-300">
              Dúvidas
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ThemeToggle suave />
            </div>
            <Link href="/login" className={`${botaoSecundario} h-10 px-4 text-sm`}>
              Entrar
            </Link>
            <Link href="/cadastro" className={`${botaoPrimario} hidden h-10 px-4 text-sm sm:inline-flex`}>
              Testar grátis
            </Link>
          </div>
        </div>
      </header>

      {/* Abertura */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-40 mx-auto h-96 max-w-4xl rounded-full bg-gradient-to-r from-violet-200/60 via-rose-100/60 to-amber-100/60 blur-3xl dark:from-violet-500/10 dark:via-rose-500/10 dark:to-amber-500/10"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-10 sm:px-6 sm:pt-16 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-violet-800 ring-1 ring-violet-200 dark:bg-slate-800 dark:text-violet-200 dark:ring-violet-300/20">
              Para salões, lanchonetes, lojas e autônomos
            </span>
            <h1 className="mt-5 text-[2.1rem] font-bold leading-[1.1] tracking-tight sm:text-5xl">
              Vendas, agenda, clientes e divulgação <span className="text-violet-700 dark:text-violet-300">num lugar só, no celular</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg text-slate-600 dark:text-slate-300">
              Você escolhe o tipo do seu negócio e o sistema mostra só o que serve para você: agenda pelo link, comandas,
              estoque, cobranças e a arte da promoção pronta para o WhatsApp.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href={linkDeCadastro()} className={`${botaoPrimario} h-12 justify-center px-6 text-base`}>
                Começar o teste grátis
              </Link>
              <a href="#recursos" className={`${botaoSecundario} h-12 justify-center px-6 text-base`}>
                Ver o que o sistema faz
              </a>
            </div>
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              {DIAS_TESTE_GRATIS} dias grátis · Sem cartão de crédito · Conta pronta em uma tela
            </p>
          </div>

          <div className="relative flex justify-center pb-10 pr-6 lg:justify-end lg:pr-10" aria-hidden="true">
            <MolduraComputador className="w-full max-w-md">
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">Vendas do dia</p>
              <TelaVendas />
            </MolduraComputador>
            <MoldiraCelular className="absolute -bottom-2 -right-2 w-[168px] rotate-[-4deg] sm:w-[200px]">
              <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">Link de agendamento</p>
              <TelaAgendamentoPublico />
            </MoldiraCelular>
          </div>
        </div>
      </section>

      {/* Para quem é: os quatro tipos lado a lado, com o mesmo peso */}
      <section id="para-quem" className="scroll-mt-16 border-y border-slate-200 bg-white py-16 dark:border-slate-700 dark:bg-slate-800/40">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight">Um sistema, do jeito do seu negócio</h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Cada tipo de negócio recebe as telas da sua rotina, sem menu cheio de coisa que você não usa.
            </p>
          </div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {NICHOS_DA_LANDING.map((n) => (
              <li key={n.perfil} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-700 dark:bg-slate-800">
                <span className="text-3xl" aria-hidden="true">
                  {n.icone}
                </span>
                <h3 className="mt-3 text-lg font-semibold">{n.nome}</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{n.publico}</p>
                <ul className="mt-4 flex flex-1 flex-col gap-2 text-sm">
                  {n.recursos.slice(0, 3).map((r) => (
                    <li key={r.titulo} className="flex items-start gap-2 text-slate-700 dark:text-slate-200">
                      <span className="mt-0.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                        ✓
                      </span>
                      {r.titulo}
                    </li>
                  ))}
                </ul>
                <Link href={linkDeCadastro(n.perfil)} className="mt-5 text-sm font-semibold text-violet-700 hover:underline dark:text-violet-300">
                  Testar grátis →
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Recursos por tipo de negócio */}
      <section id="recursos" className="scroll-mt-16 py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto mb-8 max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight">Veja tudo que vem em cada tipo</h2>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Você escolhe o tipo no cadastro e o menu mostra só o que serve para você.
            </p>
          </div>
          <SeletorDeNicho />
        </div>
      </section>

      {/* Como começar */}
      <section id="como-comecar" className="scroll-mt-16 border-y border-slate-200 bg-white py-16 dark:border-slate-700 dark:bg-slate-800/40">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight">Comece hoje, em três passos</h2>
          <ol className="mt-10 grid gap-5 sm:grid-cols-3">
            {PASSOS_PARA_COMECAR.map((p, i) => (
              <li key={p.titulo} className="rounded-2xl border border-slate-200 bg-slate-50 p-6 dark:border-slate-700 dark:bg-slate-800">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-violet-200 font-bold text-violet-950 dark:bg-violet-300/25 dark:text-violet-50">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-semibold">{p.titulo}</h3>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{p.texto}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Dúvidas */}
      <section id="perguntas" className="scroll-mt-16 py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight">Dúvidas comuns</h2>
          <div className="mt-8 grid gap-3">
            {PERGUNTAS_FREQUENTES.map((f) => (
              <details key={f.pergunta} className="group rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold">
                  {f.pergunta}
                  <span className="text-violet-700 transition group-open:rotate-45 dark:text-violet-300" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">{f.resposta}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="px-4 pb-16 sm:px-6">
        <div className="mx-auto max-w-3xl rounded-3xl bg-gradient-to-br from-violet-200 via-violet-100 to-amber-100 p-8 text-center shadow-sm dark:from-violet-400/20 dark:via-violet-400/10 dark:to-amber-400/10 sm:p-12">
          <h2 className="text-3xl font-bold tracking-tight text-violet-950 dark:text-violet-50">Teste no seu negócio, sem compromisso</h2>
          <p className="mt-3 text-violet-900/80 dark:text-violet-100/80">
            {DIAS_TESTE_GRATIS} dias grátis e sem cartão de crédito. Crie a conta, cadastre um serviço ou produto e veja funcionando no seu dia.
          </p>
          <Link href="/cadastro" className={`${botaoPrimario} mt-8 h-12 w-full justify-center bg-white px-6 text-base sm:w-auto`}>
            Criar minha conta grátis
          </Link>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="border-t border-slate-200 py-10 dark:border-slate-700">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-3 px-4 text-center sm:px-6">
          <span className="text-base font-bold tracking-tight">NexoGestão</span>
          <div className="flex flex-wrap justify-center gap-5 text-sm font-medium text-slate-600 dark:text-slate-300">
            <Link href="/login" className="hover:text-violet-700 dark:hover:text-violet-300">
              Entrar
            </Link>
            <Link href="/cadastro" className="hover:text-violet-700 dark:hover:text-violet-300">
              Testar grátis
            </Link>
            <Link href="/privacidade" className="hover:text-violet-700 dark:hover:text-violet-300">
              Privacidade
            </Link>
          </div>
          <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">© {new Date().getFullYear()} NexoGestão</p>
        </div>
      </footer>
    </main>
  );
}
