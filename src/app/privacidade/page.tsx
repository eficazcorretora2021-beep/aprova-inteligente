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
      <p className="mt-2">
        Professor com IA: usamos o Google Gemini. Enviamos apenas o conteúdo de estudo (disciplina, assunto, banca, nível, o texto da questão e a alternativa que você marcou quando pede uma explicação). No plano gratuito do Google, esse conteúdo pode ser usado pelo Google para melhorar os produtos dele; por isso nenhum dado pessoal é enviado.
      </p>
      <p className="mt-2">
        Áudio com duas vozes: o roteiro (só conteúdo de estudo) é enviado ao serviço de voz do Google Gemini, sem guardar a conversa no Google. O arquivo de áudio fica guardado na sua conta e só você acessa.
      </p>
      <p className="mt-2">
        Aulas do YouTube: este aplicativo usa os Serviços de API do YouTube. Para pesquisar aulas enviamos ao YouTube apenas o nome do assunto e da disciplina. Guardamos o identificador, título, canal, duração e data dos vídeos recomendados, conferidos ou apagados a cada 30 dias, além do que você marca (aula assistida e avaliação). Ao abrir o player de um vídeo dentro do aplicativo, o YouTube recebe dados do seu navegador. Veja a{" "}
        <a className="underline" href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Política de Privacidade do Google</a>.
      </p>
      <p className="mt-2">Busca de provas na internet: enviamos ao serviço de busca apenas o cargo, o órgão e a banca do concurso. Os resultados aparecem só na sua tela e não são guardados.</p>
      <h2 className="mt-4 font-semibold">Seus direitos</h2>
      <p>Você pode consultar, corrigir, baixar uma cópia (em Minha conta, “Baixar meus dados”) e excluir seus dados. A exclusão da conta apaga definitivamente todos os seus registros e arquivos (editais, provas e áudios).</p>
      <Link href="/" className="mt-6 inline-block text-indigo-700 underline">Voltar</Link>
    </main>
  );
}
