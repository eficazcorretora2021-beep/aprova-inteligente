import { describe, expect, it } from "vitest";
import { proximoPasso, type Situacao } from "@/lib/concursos/continuar";

const base: Situacao = { concursoId: "c1", temEditalLido: true, temDisciplinas: true, temPlano: true, diagnosticoAberto: false, emAndamento: [] };

describe("continuar de onde parei", () => {
  it("volta para a prova ou bateria mexida por último, comparando instantes e não textos", () => {
    const passo = proximoPasso({
      ...base,
      emAndamento: [
        { tipo: "simulado", id: "s1", nome: "Completo", em: "2027-01-02T10:00:00+00:00" },
        { tipo: "bateria", id: "a1", nome: "Crase", em: "2027-01-02T08:30:00-03:00" }, // 11:30 UTC
      ],
    });
    expect(passo.href).toBe("/concursos/c1/atividades/a1");
    expect(passo.detalhe).toContain("Crase");
  });
  it("simulado aberto vale mesmo sem plano", () => {
    expect(proximoPasso({ ...base, temPlano: false, emAndamento: [{ tipo: "simulado", id: "s1", nome: "Completo", em: "2027-01-02T10:00:00Z" }] }).href).toBe("/concursos/c1/simulados/s1");
  });
  it("sem nada em andamento, indica a etapa que falta", () => {
    const passo = (s: Partial<Situacao>) => proximoPasso({ ...base, ...s });
    expect(passo({ temEditalLido: false, temDisciplinas: false, temPlano: false })).toMatchObject({ rotulo: "Enviar o edital", href: "/concursos/c1" });
    expect(passo({ temDisciplinas: false, temPlano: false })).toMatchObject({ rotulo: "Conferir o edital", href: "/concursos/c1/conteudo" });
    expect(passo({ temPlano: false, diagnosticoAberto: true }).href).toBe("/concursos/c1/diagnostico");
    expect(passo({ temPlano: false }).rotulo).toBe("Gerar o plano de estudos");
    expect(passo({}).rotulo).toBe("Continuar estudando");
  });
});
