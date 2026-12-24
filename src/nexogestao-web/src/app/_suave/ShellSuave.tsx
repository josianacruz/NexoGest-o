"use client";

import { AvisoDoTeste, TelaDeContratar } from "./TesteGratis";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import AvisoDeConexao from "../_components/AvisoDeConexao";
import PagamentoConfirmado from "../_components/PagamentoConfirmado";
import EscolherTipoDeNegocio from "./EscolherTipoDeNegocio";
import ThemeToggle from "../_components/ThemeToggle";
import { destinoSeFechada, separarNomeEslogan, temCaixa } from "../../lib/modulos";
import { encerrarSessao } from "../../lib/auth";
import { CHAVE_VER_COMO_CLIENTE, destinoDaAdministradora, mostraCoisasDaDona, mostraFaixaDeSuporte, mostraMenuPlataforma, mostraSeletorDeEmpresa, naAreaDaPlataforma } from "../../lib/verComoCliente";
import { CHAVE_EMPRESA_ATIVA } from "../../lib/empresaAtiva";
import { observarTabelas } from "../../lib/tabelasEmCartoes";
import { mostraSetaVoltar, telaDeCima } from "../../lib/voltar";
import { EmpresaProvider, useEmpresa, type Avisos } from "./EmpresaContext";
import { SUAVE } from "./tokens";
import { BotaoTutorial, BotaoTutorialDaTela, ProgressoDoTreino, TourProvider, useTour } from "./TourGuiado";
import { AjudaProvider, BotaoAjudaDaTela } from "./AjudaDaTela";
import { BotaoTirarDuvida } from "./TirarDuvida";

interface Item {
  chave: string | null; // módulo exigido (null = sempre aparece)
  rotulo: string;
  href: string;
  icone: string;
  aviso?: keyof Avisos; // número vermelho/lilás ao lado do item
}

// Os 12 botões do cabeçalho antigo, agrupados por o que a pessoa quer fazer.
const GRUPOS: { titulo: string; itens: Item[] }[] = [
  {
    titulo: "Hoje",
    itens: [
      { chave: null, rotulo: "Início", href: "/inicio", icone: "🏠" },
      { chave: "Agenda", rotulo: "Agenda", href: "/agenda", icone: "📅" },
      { chave: "Agenda", rotulo: "Avisos", href: "/notificacoes", icone: "🔔", aviso: "naoLidas" },
      { chave: "Agenda", rotulo: "Avaliações", href: "/avaliacoes", icone: "📷", aviso: "avaliacoesNovas" },
      { chave: "Clientes", rotulo: "Clientes", href: "/clientes", icone: "👥" },
      { chave: "Servicos", rotulo: "Tabela de serviços", href: "/tabela-de-servicos", icone: "📋" },
      { chave: "Servicos", rotulo: "Cardápio", href: "/cardapio", icone: "🥤" },
    ],
  },
  {
    titulo: "Vender",
    itens: [
      { chave: "Caixa", rotulo: "Caixa", href: "/caixa", icone: "💵" },
      { chave: "Vendas", rotulo: "Vendas", href: "/vendas", icone: "🛍️" },
      { chave: "Comandas", rotulo: "Comandas", href: "/comandas", icone: "🧾" },
      { chave: "Agenda", rotulo: "Contas", href: "/contas", icone: "💳" },
      { chave: "Cobrancas", rotulo: "Cobranças", href: "/cobrancas", icone: "💰", aviso: "vencidas" },
      { chave: "Interesses", rotulo: "Interesses", href: "/interesses", icone: "💬", aviso: "interessesNovos" },
      { chave: "Produtos", rotulo: "Produtos", href: "/produtos", icone: "📦" },
    ],
  },
  {
    titulo: "Divulgar",
    itens: [
      { chave: "Marketing", rotulo: "Marketing", href: "/marketing", icone: "📣" },
      { chave: "Afiliados", rotulo: "Afiliados", href: "/afiliados", icone: "🎥" },
    ],
  },
  {
    titulo: "Gestão",
    itens: [
      { chave: "Servicos", rotulo: "Serviços", href: "/servicos", icone: "✂️" },
      { chave: "Financeiro", rotulo: "Relatórios", href: "/relatorios", icone: "📊" },
      { chave: null, rotulo: "Configurações", href: "/configuracoes", icone: "⚙️" },
    ],
  },
];

function Menu({ recolhido, aoNavegar }: { recolhido: boolean; aoNavegar?: () => void }) {
  const pathname = usePathname();
  const { empresa, avisos, ehAdmin, verComoCliente } = useEmpresa();
  const { destaque } = useTour();
  const modulos = empresa?.modulos ?? [];

  return (
    <nav aria-label="Menu principal" className="flex-1 overflow-y-auto px-3 pb-4">
      {!recolhido && <ProgressoDoTreino />}
      {GRUPOS.map((g) => {
        // No salão, comidas e bebidas ficam na aba Cardápio: o item "Produtos" (estoque de loja) não aparece.
        // "Contas" (fechar a conta do atendimento) é só do salão.
        const ehSalao = empresa?.tipoNegocio === "Beleza";
        const itens = g.itens.filter((i) => (i.chave === null || ((i.chave === "Caixa" ? temCaixa(modulos) : modulos.includes(i.chave)) && (i.chave !== "Comandas" || empresa?.comandasHabilitadas))) && !(ehSalao && i.href === "/produtos") && !(!ehSalao && i.href === "/contas") && !(!ehSalao && i.href === "/cardapio"));
        if (itens.length === 0) return null;
        return (
          <div key={g.titulo}>
            {!recolhido && <p className={SUAVE.grupoMenu}>{g.titulo}</p>}
            {recolhido && <div className="my-2 h-px bg-slate-200 dark:bg-slate-700" />}
            <ul className="space-y-1">
              {itens.map((i) => {
                const ativo = pathname === i.href;
                const emDestaque = destaque === i.href; // passo atual do tutorial
                return (
                  <li key={i.href} ref={emDestaque ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined} className="flex items-center gap-1">
                    <Link
                      href={i.href}
                      onClick={aoNavegar}
                      title={recolhido ? i.rotulo : undefined}
                      aria-current={ativo ? "page" : undefined}
                      className={`${ativo ? SUAVE.itemMenuAtivo : SUAVE.itemMenu} relative min-w-0 flex-1 ${recolhido ? "justify-center px-0" : ""} ${emDestaque ? "ring-2 ring-violet-400 ring-offset-2 ring-offset-white dark:ring-violet-300 dark:ring-offset-slate-800" : ""}`}
                    >
                      <span aria-hidden="true" className="text-lg leading-none">
                        {i.icone}
                      </span>
                      {!recolhido && <span className="flex-1">{i.rotulo}</span>}
                      {i.aviso && avisos[i.aviso] > 0 && (
                        <span className={`${recolhido ? "absolute right-2 top-1" : ""} grid min-w-5 place-items-center rounded-full bg-rose-200 px-1.5 text-[11px] font-bold leading-5 text-rose-950 dark:bg-rose-400/30 dark:text-rose-50`} aria-label={`${avisos[i.aviso]} novos`}>
                          {avisos[i.aviso]}
                        </span>
                      )}
                      {recolhido && <span className="sr-only">{i.rotulo}</span>}
                    </Link>
                    {!recolhido && <BotaoTutorialDaTela href={i.href} rotulo={i.rotulo} aoAbrir={aoNavegar} />}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {/* Some em "Ver como a cliente": a dona da loja não tem estas abas. */}
      {mostraMenuPlataforma({ ehAdmin, verComoCliente }) && (
        <div>
          {!recolhido && <p className={SUAVE.grupoMenu}>Plataforma</p>}
          {recolhido && <div className="my-2 h-px bg-slate-200 dark:bg-slate-700" />}
          <ul>
            <li>
              <Link
                href="/admin"
                onClick={aoNavegar}
                title={recolhido ? "Administração" : undefined}
                aria-current={pathname === "/admin" ? "page" : undefined}
                className={`${pathname === "/admin" ? SUAVE.itemMenuAtivo : SUAVE.itemMenu} ${recolhido ? "justify-center px-0" : ""}`}
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  🛡️
                </span>
                {!recolhido ? <span className="flex-1">Administração</span> : <span className="sr-only">Administração</span>}
              </Link>
            </li>
            <li>
              <Link
                href="/admin/monitor"
                onClick={aoNavegar}
                title={recolhido ? "Monitor" : undefined}
                aria-current={pathname === "/admin/monitor" ? "page" : undefined}
                className={`${pathname === "/admin/monitor" ? SUAVE.itemMenuAtivo : SUAVE.itemMenu} ${recolhido ? "justify-center px-0" : ""}`}
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  📈
                </span>
                {!recolhido ? <span className="flex-1">Monitor</span> : <span className="sr-only">Monitor</span>}
              </Link>
            </li>
            <li>
              <Link
                href="/admin/novos-clientes"
                onClick={aoNavegar}
                title={recolhido ? "Novos clientes" : undefined}
                aria-current={pathname === "/admin/novos-clientes" ? "page" : undefined}
                className={`${pathname === "/admin/novos-clientes" ? SUAVE.itemMenuAtivo : SUAVE.itemMenu} ${recolhido ? "justify-center px-0" : ""}`}
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  🆕
                </span>
                {!recolhido ? <span className="flex-1">Novos clientes</span> : <span className="sr-only">Novos clientes</span>}
              </Link>
            </li>
          </ul>
        </div>
      )}
    </nav>
  );
}

function Estrutura({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { empresa, empresas, ehAdmin, modoSuporte, verComoCliente, alternarVerComoCliente, trocarEmpresa, lojaEscolhida, sairDoModoSuporte, carregando, erro } = useEmpresa();
  const [recolhido, setRecolhido] = useState(false);
  const [gavetaAberta, setGavetaAberta] = useState(false);
  // Quantas telas a pessoa já abriu dentro do sistema nesta visita: com alguma, a seta volta para a anterior de verdade.
  const telasAbertas = useRef<string[]>([]);
  useEffect(() => {
    const lista = telasAbertas.current;
    if (lista[lista.length - 1] !== pathname) lista.push(pathname);
  }, [pathname]);

  function voltar() {
    const lista = telasAbertas.current;
    if (lista.length > 1) {
      lista.pop(); // a tela de agora; a anterior entra de novo quando o caminho mudar
      lista.pop();
      router.back();
    } else router.push(telaDeCima(pathname));
  }

  useEffect(() => {
    try {
      setRecolhido(localStorage.getItem("nexo_menu_recolhido") === "1");
    } catch {
      /* sem localStorage: começa aberto */
    }
  }, []);

  // Tabelas das telas viram cartões no celular (os rótulos das colunas são copiados para as células).
  useEffect(() => observarTabelas(document.body), []);

  function alternarMenu() {
    setRecolhido((v) => {
      try {
        localStorage.setItem("nexo_menu_recolhido", v ? "0" : "1");
      } catch {
        /* ignora */
      }
      return !v;
    });
  }

  function sair() {
    if (ehAdmin) {
      // A administradora sai da loja junto com a conta: o próximo login abre na Administração.
      try {
        localStorage.removeItem(CHAVE_EMPRESA_ATIVA);
        localStorage.removeItem(CHAVE_VER_COMO_CLIENTE);
      } catch {
        /* ignora */
      }
    }
    encerrarSessao();
    router.push("/login");
  }

  const naPlataforma = naAreaDaPlataforma(pathname);
  const nome = empresa ? (ehAdmin && naPlataforma ? { nome: "Administração", slogan: null } : separarNomeEslogan(empresa.nome)) : null;
  // Na Administração ela não está dentro de loja nenhuma: vale o menu da plataforma.
  const visao = { ehAdmin, verComoCliente: verComoCliente && !naPlataforma };
  const comSeletor = !(ehAdmin && naPlataforma) && mostraSeletorDeEmpresa({ ...visao, quantidadeDeEmpresas: empresas.length });
  const comoDona = mostraCoisasDaDona(visao); // dona, ou administradora vendo como a cliente

  // Trava de porta: tela de um módulo que a empresa não tem não abre, nem digitando o endereço. Em vez de mostrar uma
  // tela trancada, vai direto para o Início (também quando a administradora marca "Ver como a cliente").
  const destino = empresa ? destinoSeFechada(pathname, empresa, ehAdmin && !verComoCliente) : null;
  useEffect(() => {
    if (destino) router.replace(destino);
  }, [destino, router]);

  // Administradora que logou sem ter entrado numa loja: abre na Administração, não na primeira loja da lista.
  const destinoAdmin = !carregando && empresa ? destinoDaAdministradora({ ehAdmin, lojaEscolhida, caminho: pathname }) : null;
  useEffect(() => {
    if (destinoAdmin) router.replace(destinoAdmin);
  }, [destinoAdmin, router]);

  return (
    <div className={`flex min-h-screen ${SUAVE.pagina}`}>
      {/* Menu lateral fixo (computador) */}
      <aside className={`hidden md:flex sticky top-0 h-screen shrink-0 flex-col transition-[width] duration-200 ${recolhido ? "w-[76px]" : "w-64"} ${SUAVE.lateral}`}>
        <div className={`flex items-center gap-2 px-4 py-4 ${recolhido ? "justify-center" : "justify-between"}`}>
          {!recolhido && <span className="text-lg font-bold tracking-tight">NexoGestão</span>}
          <button
            type="button"
            onClick={alternarMenu}
            aria-label={recolhido ? "Abrir o menu" : "Recolher o menu"}
            className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {recolhido ? "»" : "«"}
          </button>
        </div>
        <Menu recolhido={recolhido} />
      </aside>

      {/* Menu em gaveta (celular) */}
      {gavetaAberta && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Fechar o menu" className="absolute inset-0 bg-slate-900/40" onClick={() => setGavetaAberta(false)} />
          <div className={`relative flex h-full w-72 max-w-[85%] flex-col shadow-xl ${SUAVE.lateral} bg-white dark:bg-slate-800`}>
            <div className="flex items-center justify-between px-4 py-4">
              <span className="text-lg font-bold tracking-tight">NexoGestão</span>
              <button type="button" onClick={() => setGavetaAberta(false)} aria-label="Fechar" className="grid h-9 w-9 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">
                ✕
              </button>
            </div>
            <Menu recolhido={false} aoNavegar={() => setGavetaAberta(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <AvisoDeConexao />
        <PagamentoConfirmado />
        <EscolherTipoDeNegocio />
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-200 bg-slate-50/85 px-4 py-3 backdrop-blur dark:border-slate-700 dark:bg-slate-900/85 sm:px-6">
          <button
            type="button"
            onClick={() => setGavetaAberta(true)}
            aria-label="Abrir o menu"
            className="grid h-10 w-10 place-items-center rounded-2xl bg-white text-lg shadow-sm dark:bg-slate-800 md:hidden"
          >
            ☰
          </button>
          {mostraSetaVoltar(pathname) && (
            <button
              type="button"
              onClick={voltar}
              aria-label="Voltar para a tela anterior"
              title="Voltar"
              className="grid h-10 min-w-10 place-items-center rounded-2xl bg-white px-2 text-xl font-semibold shadow-sm hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700"
            >
              ←
            </button>
          )}
          <div className={`min-w-0 flex-1 ${comSeletor ? "order-last basis-full sm:order-none sm:basis-0" : ""}`}>
            {comSeletor ? (
              // Seletor de empresa/ambiente: aparece para a administradora (todas as empresas) e para quem tem mais de uma.
              <>
                <label htmlFor="seletor-empresa" className="sr-only">
                  Empresa em uso
                </label>
                <select
                  id="seletor-empresa"
                  value={empresa?.id ?? ""}
                  onChange={(e) => trocarEmpresa(Number(e.target.value))}
                  className="h-11 w-full truncate rounded-2xl sm:max-w-[16rem] border border-slate-200 bg-white px-3 text-base font-semibold text-slate-800 sm:text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                >
                  {empresas.map((e) => (
                    <option key={e.id} value={e.id}>
                      {separarNomeEslogan(e.nome).nome}
                      {e.papel === "Admin" ? " (suporte)" : ""}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <p className="truncate text-sm font-semibold">{nome?.nome ?? "NexoGestão"}</p>
                {nome?.slogan && <p className={`truncate text-xs ${SUAVE.textoFraco}`}>{nome.slogan}</p>}
              </>
            )}
          </div>
          <BotaoTirarDuvida />
          <BotaoAjudaDaTela />
          <BotaoTutorial />
          <ThemeToggle suave />
          <button type="button" onClick={sair} className={`${SUAVE.botaoSecundario} !px-4 !py-2 min-h-11`}>
            Sair
          </button>
        </header>

        {empresa && mostraFaixaDeSuporte({ modoSuporte, caminho: pathname }) && (
          <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-violet-300 bg-violet-100 px-4 py-2 text-sm text-violet-950 sm:px-6 dark:border-violet-300/40 dark:bg-violet-300/20 dark:text-violet-50">
            <span className="basis-full font-semibold">Você está dentro da loja “{nome?.nome}” como suporte.</span>
            <label className="flex min-h-11 cursor-pointer items-start gap-2">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-violet-500" checked={verComoCliente} onChange={alternarVerComoCliente} />
              <span>
                <span className="block font-medium">Mostrar só o que a cliente vê</span>
                <span className="block text-xs opacity-80">{verComoCliente ? "A tela está igual à dela. Desmarque só para testar telas de outros ramos." : "Você está vendo todas as telas do sistema, inclusive as que a cliente não tem."}</span>
              </span>
            </label>
            <button type="button" onClick={sairDoModoSuporte} className="ml-auto inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
              ← Sair da loja e voltar para a Administração
            </button>
          </div>
        )}
        {empresa && comoDona && <AvisoDoTeste acesso={empresa.acesso} nomeLoja={empresa.nome} />}
        {/* Cada tela traz o próprio <main> (largura e margens). */}
        <div className="w-full flex-1">
          {carregando ? (
            <main className={`mx-auto max-w-5xl px-4 py-6 ${SUAVE.textoSuave}`}>Carregando…</main>
          ) : erro ? (
            <main className="mx-auto max-w-5xl px-4 py-6 text-rose-700 dark:text-rose-300">{erro}</main>
          ) : empresa?.acesso?.bloqueia && comoDona ? (
            <TelaDeContratar acesso={empresa.acesso} nomeLoja={empresa.nome} modulos={empresa.modulos} aoSair={sair} />
          ) : destino ? (
            <main className={`mx-auto max-w-5xl px-4 py-6 ${SUAVE.textoSuave}`}>Abrindo o início…</main>
          ) : (
            children
          )}
        </div>
      </div>
    </div>
  );
}

export default function ShellSuave({ children }: { children: React.ReactNode }) {
  return (
    <EmpresaProvider>
      <TourProvider>
        <AjudaProvider>
          <Estrutura>{children}</Estrutura>
        </AjudaProvider>
      </TourProvider>
    </EmpresaProvider>
  );
}
