import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ProvedorBusca } from "./tipos";

/**
 * Busca SIMULADA, só para testes automatizados com banco local (ver config.ts): um site de
 * banca de mentira, com página de concurso e PDFs de teste, sem rede e sem custo.
 */
export const SITE_SIMULADO = "banca-simulada.gov.br";
export const buscaSimulada = () =>
  process.env.BUSCA_PROVEDOR === "simulado" && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

const PAGINA = `<html><head><title>Concurso Prefeitura de Cidade Exemplo 2025</title></head><body>
<a href="arquivos/edital-abertura.pdf">Edital de abertura</a>
<h2>Provas e gabaritos 2025</h2>
<a href="arquivos/prova-a.pdf">Prova objetiva - Auxiliar Administrativo</a>
<a href="arquivos/gabarito-preliminar.pdf">Gabarito preliminar - Auxiliar Administrativo</a>
<a href="arquivos/gabarito-definitivo.pdf">Gabarito definitivo - Auxiliar Administrativo</a>
<a href="arquivos/sumiu.pdf">Prova objetiva - Motorista</a>
<a href="arquivos/resultado.pdf">Resultado final</a></body></html>`;

export function criarBuscaSimulada(): ProvedorBusca {
  return {
    nome: "simulado",
    custoPorConsultaUsd: 0,
    async buscar(consulta) {
      if (!/cidade exemplo/i.test(consulta)) return [];
      return [{ titulo: "Concurso Prefeitura de Cidade Exemplo 2025", url: `https://${SITE_SIMULADO}/concursos/exemplo/`, trecho: "Provas aplicadas em 2025 e gabaritos. Em 2019 a banca foi a Banca Exemplo." }];
    },
  };
}

/** Arquivo do site de mentira; null quando o endereço é de outro site. */
export async function baixarSimulado(endereco: string): Promise<{ bytes: Uint8Array; url: string; tipo: string } | null> {
  const u = new URL(endereco);
  if (u.hostname !== SITE_SIMULADO) return null;
  const arquivo = u.pathname.match(/\/arquivos\/([a-z-]+\.pdf)$/)?.[1];
  if (!arquivo) return { bytes: new TextEncoder().encode(PAGINA), url: endereco, tipo: "text/html; charset=utf-8" };
  try {
    const bytes = await readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), "tests/fixtures/provas/pdfs", arquivo));
    return { bytes: new Uint8Array(bytes), url: endereco, tipo: "application/pdf" };
  } catch {
    throw new Error("O site respondeu com erro 404.");
  }
}
