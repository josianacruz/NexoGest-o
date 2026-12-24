"use client";

import Link from "next/link";
import Nav from "../../_components/Nav";
import PageHeader from "../../_components/PageHeader";
import { cardStyle } from "../../_components/ui";
import { temModulo } from "../../../lib/modulos";
import { useEmpresa } from "../../_suave/EmpresaContext";

export default function MarketingPage() {
  // Tudo sai da empresa em uso (EmpresaContext), que já respeita o "Ver como a cliente" da administradora.
  // Antes esta tela lia os módulos direto da API, e no modo suporte mostrava cartões de outros ramos.
  const { empresa } = useEmpresa();
  const modulos = empresa?.modulos ?? [];
  const empresaNome = empresa?.nome ?? "";
  const comandasHabilitadas = empresa?.comandasHabilitadas ?? true;
  // Cardápio é do ramo de comida: precisa do estoque ligado e do nicho Alimentação.
  const temCardapio = temModulo(modulos, "Produtos") && empresa?.nicho === "Alimentos";
  const temServicos = temModulo(modulos, "Servicos");
  // Aniversariantes e "Chamar de volta" são do salão (perfil Beleza).
  const ehSalao = empresa?.tipoNegocio === "Beleza" || empresa?.tipoNegocio === "Saude";
  const temClientes = temModulo(modulos, "Clientes");
  const temChamarDeVolta = temModulo(modulos, "ChamarDeVolta");

  return (
    <>
      <Nav empresaNome={empresaNome} comandasHabilitadas={comandasHabilitadas} />
      <main className="max-w-5xl mx-auto px-4 sm:px-5 py-8 w-full min-w-0">
        <PageHeader titulo="Divulgação" />

        {ehSalao && temClientes && (
          <section aria-label="Suas clientes" className="mb-6">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#A8884E]">Suas clientes</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link data-ajuda="mkt-aniversariantes" href="/marketing/aniversariantes" className={`${cardStyle} flex items-center gap-4 p-5 transition-all hover:border-[#C9A96E] hover:shadow-md`}>
                <span className="text-3xl" aria-hidden="true">🎂</span>
                <span className="min-w-0">
                  <span className="block font-semibold">Aniversariantes do mês</span>
                  <span className="block text-sm text-black/60 dark:text-white/60">Parabéns com um mimo, pronto no WhatsApp.</span>
                </span>
              </Link>
              {temChamarDeVolta && (
                <Link href="/marketing/chamar-de-volta" className={`${cardStyle} flex items-center gap-4 p-5 transition-all hover:border-[#C9A96E] hover:shadow-md`}>
                  <span className="text-3xl" aria-hidden="true">💌</span>
                  <span className="min-w-0">
                    <span className="block font-semibold">Chamar de volta</span>
                    <span className="block text-sm text-black/60 dark:text-white/60">Quem não vem há 30, 60 ou 90 dias.</span>
                  </span>
                </Link>
              )}
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {!temServicos && (
          <Link data-ajuda="mkt-promocao"
            href="/marketing/promocao"
            className={`${cardStyle} p-6 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md transition-all`}
          >
            <div className="text-3xl mb-2">🏷️</div>
            <h2 className="font-semibold mb-1">Criar Promoção</h2>
            <p className="text-sm text-black/60 dark:text-white/60">
              Monte uma arte de promoção com preço, foto e frase de destaque.
            </p>
          </Link>
          )}

          {temCardapio ? (
            <Link data-ajuda="mkt-cardapio"
              href="/marketing/cardapio"
              className={`${cardStyle} p-6 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md transition-all`}
            >
              <div className="text-3xl mb-2">📋</div>
              <h2 className="font-semibold mb-1">Criar Cardápio</h2>
              <p className="text-sm text-black/60 dark:text-white/60">
                Gere uma imagem de cardápio a partir dos seus produtos cadastrados.
              </p>
            </Link>
          ) : null}

          {temServicos && (
            <>
                            <Link
                href="/marketing/story-servico"
                className={`${cardStyle} p-6 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md transition-all`}
              >
                <div className="text-3xl mb-2">✨</div>
                <h2 className="font-semibold mb-1">Divulgar</h2>
                <p className="text-sm text-black/60 dark:text-white/60">
                  Promoção de um serviço ou horário que vagou: a arte fica pronta para mandar.
                </p>
              </Link>
              
            </>
          )}
        </div>
      </main>
    </>
  );
}
