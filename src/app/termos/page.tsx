import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Termos de uso | Aprova Inteligente" };

export default function Termos() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 leading-relaxed text-slate-800">
      <h1 className="mb-4 text-2xl font-bold">Termos de uso</h1>
      <p className="mb-3 text-sm text-slate-500">Versão provisória, sujeita a revisão jurídica antes da publicação.</p>
      <ol className="list-decimal space-y-3 pl-5">
        <li>O Aprova Inteligente é uma ferramenta de apoio aos estudos. Não garante aprovação nem domínio integral do edital.</li>
        <li>Questões são identificadas como oficiais, adaptadas ou inéditas geradas por inteligência artificial. Questões inéditas não foram aplicadas em provas.</li>
        <li>Recomendações de aulas apontam conteúdo gratuito de terceiros; o Aprova Inteligente não é responsável por esse conteúdo.</li>
        <li>
          As aulas recomendadas vêm do YouTube, por meio dos Serviços de API do YouTube. Ao usar essa função, você concorda em seguir os{" "}
          <a className="underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">Termos de Serviço do YouTube</a>.
        </li>
        <li>Mapas mentais e áudios são gerados por inteligência artificial e podem conter erros.</li>
        <li>A conta é pessoal e intransferível. Você é responsável por manter sua senha em sigilo.</li>
        <li>Recursos que usam inteligência artificial podem ter limites de uso por período para controle de custos.</li>
        <li>Você pode excluir sua conta a qualquer momento em &quot;Minha conta&quot;.</li>
      </ol>
      <Link href="/" className="mt-6 inline-block text-indigo-700 underline">Voltar</Link>
    </main>
  );
}
