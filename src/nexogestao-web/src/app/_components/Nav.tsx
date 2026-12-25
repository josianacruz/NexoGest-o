"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { API_URL } from "../../lib/api";
import { MODULOS_MENU, temModulo } from "../../lib/modulos";
import { EMPRESAS_TEMA_CLARO, definirPadraoClaroDaEmpresa } from "../../lib/tema";
import ThemeToggle from "./ThemeToggle";
import { useEmpresaOpcional } from "../_suave/EmpresaContext";
import { escolherEmpresa } from "../../lib/empresaAtiva";
import { confirmarSair, encerrarSessao } from "../../lib/auth";
import { buscarMinhasEmpresas } from "../../lib/minhasEmpresas";


// Nas telas do visual suave o menu é o lateral (ShellSuave); este menu do topo só aparece nas telas ainda não migradas.
export default function Nav(props: { empresaNome?: string; comandasHabilitadas?: boolean }) {
  return useEmpresaOpcional() ? null : <NavAntigo {...props} />;
}

function NavAntigo({
  empresaNome,
  comandasHabilitadas = true,
}: {
  empresaNome?: string;
  comandasHabilitadas?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [quantidadeVencidas, setQuantidadeVencidas] = useState(0);
  const [naoLidas, setNaoLidas] = useState(0);
  const [interessesNovos, setInteressesNovos] = useState(0);
  // Enquanto os módulos ainda não carregaram, não mostra nenhum — mostrar
  // tudo de início deixava módulos desabilitados visíveis por um instante
  // (e presos até o próximo fetch, se a requisição demorasse).
  const [modulos, setModulos] = useState<string[] | null>(null);

  // Ordem sempre a de MODULOS_MENU (pensada pro fluxo mais comum primeiro),
  // não a ordem em que o backend devolve — só filtra o que está habilitado.
  const links = MODULOS_MENU.filter(
    (m) => (modulos ?? []).includes(m.chave) && (m.chave !== "Comandas" || comandasHabilitadas)
  );

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("nexo_token") : null;
    if (!token) return;

    (async () => {
      try {
        const resEmpresas = await buscarMinhasEmpresas(token);
        if (!resEmpresas.ok) return;
        const empresas = await resEmpresas.json();
        if (empresas.length === 0) return;

        setModulos(escolherEmpresa(empresas).modulos ?? []);

        // Padrão claro só pra essas empresas (por Id, nunca por nome); nunca sobrescreve a escolha da pessoa.
        definirPadraoClaroDaEmpresa(EMPRESAS_TEMA_CLARO.includes(escolherEmpresa(empresas).id));

        if (temModulo(escolherEmpresa(empresas).modulos ?? [], "Agenda")) {
          const resNotificacoes = await fetch(
            `${API_URL}/api/empresas/${escolherEmpresa(empresas).id}/notificacoes/nao-lidas`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (resNotificacoes.ok) {
            const dadosNotificacoes = await resNotificacoes.json();
            setNaoLidas(dadosNotificacoes.quantidade ?? 0);
          }
        }

        if (temModulo(escolherEmpresa(empresas).modulos ?? [], "Interesses")) {
          const resInteresses = await fetch(
            `${API_URL}/api/empresas/${escolherEmpresa(empresas).id}/interesses?status=Novo`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (resInteresses.ok) setInteressesNovos((await resInteresses.json()).length ?? 0);
        }

        if (!temModulo(escolherEmpresa(empresas).modulos ?? [], "Cobrancas")) return;

        const resResumo = await fetch(
          `${API_URL}/api/empresas/${escolherEmpresa(empresas).id}/contas-receber/resumo`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!resResumo.ok) return;
        const resumo = await resResumo.json();
        setQuantidadeVencidas(resumo.quantidadeVencidas ?? 0);
      } catch {
        // Aviso de cobrança é só um extra — falha silenciosa não deve travar a navegação.
      }
    })();
  }, []);

  function sair() {
    if (!confirmarSair()) return;
    encerrarSessao();
    router.push("/login");
  }

  return (
    <nav className="border-b border-black/10 dark:border-white/10 bg-white/60 dark:bg-black/20 backdrop-blur sticky top-0 z-10">
      <div className="max-w-5xl mx-auto px-4 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2 sm:gap-4 min-w-0">
          <span className="font-semibold tracking-tight shrink-0">NexoGestão</span>
          <div className="flex flex-wrap gap-1">
            <Link
              href="/inicio"
              className={`shrink-0 h-9 px-3 inline-flex items-center rounded-lg text-sm font-medium transition-colors ${
                pathname === "/inicio"
                  ? "bg-indigo-600 text-white"
                  : "text-black/70 dark:text-white/70 hover:bg-black/5 dark:hover:bg-white/10"
              }`}
            >
              Início
            </Link>
            {links.map((link) => {
              const ativo = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`relative shrink-0 h-9 px-3 inline-flex items-center rounded-lg text-sm font-medium transition-colors ${
                    ativo
                      ? "bg-indigo-600 text-white"
                      : "text-black/70 dark:text-white/70 hover:bg-black/5 dark:hover:bg-white/10"
                  }`}
                >
                  {link.label}
                  {link.href === "/cobrancas" && quantidadeVencidas > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold">
                      {quantidadeVencidas}
                    </span>
                  )}
                  {link.href === "/interesses" && interessesNovos > 0 && (
                    <span className="ml-1.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold">
                      {interessesNovos}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm min-w-0">
          {modulos !== null && temModulo(modulos, "Agenda") && (
            <Link href="/notificacoes" className="relative h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-lg" title="Notificações">
              🔔
              {naoLidas > 0 && (
                <span className="absolute top-0.5 right-0.5 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold">
                  {naoLidas}
                </span>
              )}
            </Link>
          )}
          {empresaNome && (
            <span className="flex items-baseline gap-1.5 truncate max-w-[150px] sm:max-w-[220px]">
              <span className="font-medium text-black/70 dark:text-white/70 truncate">{empresaNome.split(" | ")[0]}</span>
              {empresaNome.includes(" | ") && (
                <span className="text-black/60 dark:text-white/55 text-xs truncate">{empresaNome.split(" | ")[1]}</span>
              )}
            </span>
          )}
          <Link
            href="/configuracoes"
            title="Configurações (nome da loja e aparência)"
            aria-label="Configurações"
            className={`h-9 px-2.5 inline-flex items-center gap-1.5 rounded-lg text-sm font-medium transition-colors ${
              pathname === "/configuracoes" ? "bg-indigo-600 text-white" : "text-black/70 dark:text-white/70 hover:bg-black/5 dark:hover:bg-white/10"
            }`}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
            <span className="hidden sm:inline">Configurações</span>
          </Link>
          <ThemeToggle />
          <button
            onClick={sair}
            className="h-9 px-3 inline-flex items-center rounded-lg text-black/70 dark:text-white/70 hover:bg-black/5 dark:hover:bg-white/10 font-medium"
          >
            Sair
          </button>
        </div>
      </div>
    </nav>
  );
}
