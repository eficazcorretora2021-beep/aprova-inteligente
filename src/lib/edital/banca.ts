import { chave } from "./texto";

/** Bancas conhecidas: sigla e formas como aparecem nos editais. */
export const BANCAS: { sigla: string; nome: string; termos: string[] }[] = [
  { sigla: "CEBRASPE", nome: "Cebraspe (antigo Cespe/UnB)", termos: ["cebraspe", "cespe"] },
  { sigla: "FGV", nome: "Fundação Getulio Vargas", termos: ["fundacao getulio vargas", "fgv"] },
  { sigla: "FCC", nome: "Fundação Carlos Chagas", termos: ["fundacao carlos chagas", "fcc"] },
  { sigla: "VUNESP", nome: "Fundação Vunesp", termos: ["vunesp"] },
  { sigla: "CESGRANRIO", nome: "Fundação Cesgranrio", termos: ["cesgranrio"] },
  { sigla: "IBFC", nome: "Instituto Brasileiro de Formação e Capacitação", termos: ["ibfc"] },
  { sigla: "IDECAN", nome: "Idecan", termos: ["idecan"] },
  { sigla: "AOCP", nome: "Instituto AOCP", termos: ["instituto aocp", "aocp"] },
  { sigla: "QUADRIX", nome: "Instituto Quadrix", termos: ["quadrix"] },
  { sigla: "IADES", nome: "Iades", termos: ["iades"] },
  { sigla: "FUNDATEC", nome: "Fundatec", termos: ["fundatec"] },
  { sigla: "CONSULPLAN", nome: "Consulplan", termos: ["consulplan"] },
  { sigla: "IBADE", nome: "Ibade", termos: ["ibade"] },
  { sigla: "OBJETIVA", nome: "Objetiva Concursos", termos: ["objetiva concursos"] },
  { sigla: "FEPESE", nome: "Fepese", termos: ["fepese"] },
  { sigla: "IBAM", nome: "Ibam", termos: ["ibam"] },
  { sigla: "INSTITUTO ACCESS", nome: "Instituto Access", termos: ["instituto access"] },
  { sigla: "SELECON", nome: "Instituto Selecon", termos: ["selecon"] },
  { sigla: "FUNRIO", nome: "Funrio", termos: ["funrio"] },
  { sigla: "COMPERVE", nome: "Comperve", termos: ["comperve"] },
];

/** Sugere a banca pela quantidade de menções no edital (mínimo de 2). */
export function sugerirBanca(texto: string): { sigla: string; nome: string; mencoes: number } | null {
  const k = ` ${chave(texto)} `;
  let melhor: { sigla: string; nome: string; mencoes: number } | null = null;
  for (const b of BANCAS) {
    const mencoes = b.termos.reduce((s, t) => s + (k.split(` ${t} `).length - 1), 0);
    if (mencoes >= 2 && (!melhor || mencoes > melhor.mencoes)) melhor = { sigla: b.sigla, nome: b.nome, mencoes };
  }
  return melhor;
}
