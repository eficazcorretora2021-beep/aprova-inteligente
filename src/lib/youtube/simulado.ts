import type { ProvedorYoutube } from "./tipos";

/**
 * YouTube SIMULADO, só para testes automáticos (sem rede). Só é aceito com banco local.
 * Os títulos começam com "[SIMULADO]" e os IDs com "sim" (não são vídeos reais).
 */
// Consulta que gerou cada ID simulado (para o título conter o assunto, como numa busca real)
const consultas = new Map<string, string>();

export function criarYoutubeSimulado(): ProvedorYoutube {
  return {
    nome: "youtube-simulado",
    async buscar(consulta) {
      const base = consulta.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 6) || "aula";
      const ids = Array.from({ length: 6 }, (_, i) => `sim${base}${i}`.slice(0, 20).padEnd(8, "x"));
      for (const id of ids) consultas.set(id, consulta.replace(/ aula para concurso.*$/, ""));
      return ids;
    },
    async detalhes(ids) {
      return ids.map((id, i) => ({
        id,
        titulo: `[SIMULADO] Aula ${i + 1}: ${consultas.get(id) ?? "assunto"} para concurso`,
        canalId: "UCsimulado",
        canalNome: "[SIMULADO] Canal de teste",
        publicadoEm: "2026-01-10T12:00:00Z",
        duracaoSegundos: 900 + i * 60,
        incorporavel: false,
        publico: i !== 5, // um vídeo privado, que deve ser descartado
        aoVivo: false,
      }));
    },
  };
}
