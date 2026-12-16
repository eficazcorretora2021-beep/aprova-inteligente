import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Política de privacidade | Aprova Inteligente" };

export default function Privacidade() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 leading-relaxed text-slate-800">
      <h1 className="mb-4 text-2xl font-bold">Política de privacidade</h1>
      <p className="mb-3 text-sm text-slate-500">Versão provisória, sujeita a revisão jurídica antes da publicação (LGPD, Lei 13.709/2018).</p>
      <h2 className="mt-4 font-semibold">Dados coletados</h2>
      <p>Nome, e-mail, concursos cadastrados, editais enviados, respostas às questões, planejamentos e histórico de estudo.</p>
      <h2 className="mt-4 font-semibold">Finalidade</h2>
      <p>Exclusivamente montar e ajustar o seu planejamento de estudos. Não vendemos nem compartilhamos seus dados para publicidade.</p>
      <h2 className="mt-4 font-semibold">Isolamento</h2>
      <p>Seus dados ficam vinculados à sua conta e protegidos no banco de dados para que nenhum outro usuário tenha acesso.</p>
      <h2 className="mt-4 font-semibold">Serviços de terceiros</h2>
      <p>Trechos necessários do conteúdo de estudo podem ser enviados a provedores de inteligência artificial e de síntese de voz para gerar explicações e áudios. Não enviamos seu nome nem seu e-mail a esses serviços.</p>
      <h2 className="mt-4 font-semibold">Seus direitos</h2>
      <p>Você pode consultar, corrigir e excluir seus dados. A exclusão da conta apaga definitivamente todos os seus registros.</p>
      <Link href="/" className="mt-6 inline-block text-indigo-700 underline">Voltar</Link>
    </main>
  );
}
