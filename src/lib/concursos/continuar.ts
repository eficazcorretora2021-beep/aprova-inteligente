/**
 * "Continuar de onde parei": o próximo passo de cada concurso (regras simples, sem IA).
 */
export type Situacao = {
  concursoId: string;
  temEditalLido: boolean;
  temDisciplinas: boolean;
  temPlano: boolean;
  diagnosticoAberto: boolean;
  /** Provas e baterias começadas e não terminadas; `em` é a última resposta (ou o início). */
  emAndamento: { tipo: "simulado" | "bateria"; id: string; nome: string; em: string }[];
};

export type Passo = { rotulo: string; detalhe: string; href: string };

export function proximoPasso(s: Situacao): Passo {
  const base = `/concursos/${s.concursoId}`;
  const [ultimo] = [...s.emAndamento].sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
  if (ultimo)
    return {
      rotulo: "Continuar de onde parei",
      detalhe: `${ultimo.tipo === "simulado" ? "Simulado" : "Questões"} em andamento: ${ultimo.nome}`,
      href: `${base}/${ultimo.tipo === "simulado" ? "simulados" : "atividades"}/${ultimo.id}`,
    };
  if (!s.temDisciplinas)
    return s.temEditalLido
      ? { rotulo: "Conferir o edital", detalhe: "O edital foi lido. Falta conferir as disciplinas.", href: `${base}/conteudo` }
      : { rotulo: "Enviar o edital", detalhe: "Falta enviar o edital deste concurso.", href: base };
  if (!s.temPlano)
    return s.diagnosticoAberto
      ? { rotulo: "Continuar o diagnóstico", detalhe: "O diagnóstico foi começado e não terminou.", href: `${base}/diagnostico` }
      : { rotulo: "Gerar o plano de estudos", detalhe: "O edital está conferido. Falta gerar o plano.", href: `${base}/plano` };
  return { rotulo: "Continuar estudando", detalhe: "Siga o plano de estudos.", href: `${base}/plano` };
}

/** Cookie com o último concurso aberto neste aparelho (só o identificador). */
export const COOKIE_ULTIMO_CONCURSO = "ultimo_concurso";
