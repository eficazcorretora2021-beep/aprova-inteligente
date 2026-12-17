import { describe, expect, it } from "vitest";
import { gerarPlano, faseDoDia, somarDias, QUESTOES_POR_ASSUNTO, TAMANHO_REVISAO, type AssuntoPlano, type EntradaPlano, type ResultadoPlano } from "@/lib/planejamento/gerar";
import { diasEntre } from "@/lib/datas";

const HOJE = "2027-01-04"; // segunda-feira

// Edital fictício: 4 disciplinas, 24 assuntos, prioridades e domínios variados
const ASSUNTOS: AssuntoPlano[] = Array.from({ length: 24 }, (_, i) => ({
  id: `a${i}`,
  nome: `Assunto ${i}`,
  disciplinaId: `d${i % 4}`,
  disciplinaNome: `Disciplina ${i % 4}`,
  prioridade: Math.round((1 - i / 24) * 100) / 100,
  dominio: [0.1, 0.35, 0.6, 0.8][i % 4],
}));

const entrada = (diasAteProva: number | null, extra: Partial<EntradaPlano> = {}): EntradaPlano => ({
  hoje: HOJE,
  dataInicio: HOJE,
  dataProva: diasAteProva === null ? null : somarDias(HOJE, diasAteProva),
  horasPorDia: 3,
  diasSemana: [1, 2, 3, 4, 5, 6],
  assuntos: ASSUNTOS,
  ...extra,
});

/** Invariantes que valem para TODO plano. */
function conferirRegras(p: ResultadoPlano, e: EntradaPlano) {
  const capacidade = e.horasPorDia * 60;
  const porDia = new Map<string, typeof p.atividades>();
  for (const a of p.atividades) porDia.set(a.data, [...(porDia.get(a.data) ?? []), a]);

  for (const a of p.atividades) {
    // 10 questões por assunto programado
    if (a.tipo === "estudo" || a.tipo === "recuperacao") {
      expect(a.qtdQuestoes).toBe(QUESTOES_POR_ASSUNTO);
      expect(a.assuntoId).not.toBeNull();
    } else if (a.tipo === "revisao") {
      // Revisão espaçada: mini-bateria de 5 questões
      expect(a.qtdQuestoes).toBe(TAMANHO_REVISAO);
      expect(a.assuntoId).not.toBeNull();
    } else expect(a.qtdQuestoes).toBe(0);
    // Respeita dias disponíveis
    expect(e.diasSemana).toContain(new Date(`${a.data}T00:00:00Z`).getUTCDay());
    if (e.dataProva) {
      const faltam = diasEntre(a.data, e.dataProva);
      expect(faltam).toBeGreaterThanOrEqual(1); // nada no dia da prova nem depois
      // Os dois últimos dias: só revisão leve
      if (faltam <= 2) expect(a.tipo).toBe("revisao_leve");
      // Revisões nunca depois da prova
      if (a.proximaRevisao) expect(diasEntre(a.proximaRevisao, e.dataProva)).toBeGreaterThanOrEqual(3);
    }
  }
  for (const [, lista] of porDia) {
    const total = lista.reduce((t, a) => t + a.tempoMin, 0);
    const baterias = lista.filter((a) => a.qtdQuestoes > 0).length;
    // Carga possível: cabe no tempo do dia (exceto o caso de 1 bateria única quando o dia é curto)
    if (baterias > 1 || lista.some((a) => a.tipo === "revisao")) expect(total).toBeLessThanOrEqual(capacidade);
    // Um mesmo assunto não aparece duas vezes no mesmo dia
    const ids = lista.filter((a) => a.assuntoId).map((a) => a.assuntoId);
    expect(new Set(ids).size).toBe(ids.length);
  }
  expect(p.avisos.join(" ")).toContain("não garante aprovação");
}

describe("fases do planejamento regressivo", () => {
  it.each([
    [200, "base"], [91, "base"], [90, "aprofundamento"], [31, "aprofundamento"], [30, "intensiva"], [8, "intensiva"],
    [7, "reta_final"], [3, "reta_final"], [2, "revisao_leve"], [1, "vespera"], [0, null], [-5, null], [null, "base"],
  ] as const)("faltando %s dias → %s", (dias, fase) => {
    expect(faseDoDia(dias)).toBe(fase);
  });
});

describe("cenários de datas (comando mestre, seção 29)", () => {
  it.each([180, 90, 30, 7, 3])("candidato com %i dias até a prova", (dias) => {
    const e = entrada(dias);
    const p = gerarPlano(e);
    conferirRegras(p, e);
    expect(p.resumo.baterias).toBeGreaterThan(0);
    expect(p.diasRestantes).toBe(dias);
  });

  it("180 dias: percorre todo o edital e usa revisões espaçadas", () => {
    const p = gerarPlano(entrada(180));
    expect(p.cobertura.naoEstudados).toEqual([]);
    expect(p.resumo.revisoes).toBeGreaterThan(24);
    expect(p.faseInicial).toBe("base");
    // passa por todas as fases até a véspera
    expect(new Set(p.atividades.map((a) => a.fase))).toEqual(new Set(["base", "aprofundamento", "intensiva", "reta_final", "revisao_leve", "vespera"]));
  });

  it("7 dias: não começa assuntos de baixa prioridade e avisa o que ficou de fora", () => {
    const p = gerarPlano(entrada(7));
    const novos = p.atividades.filter((a) => a.tipo === "estudo").map((a) => ASSUNTOS.find((x) => x.id === a.assuntoId)!);
    expect(novos.every((a) => a.prioridade >= 0.6)).toBe(true);
    expect(p.cobertura.naoEstudados.length).toBeGreaterThan(0);
    expect(p.avisos.some((x) => x.includes("não é possível estudar todos"))).toBe(true);
  });

  it("3 dias: só o primeiro dia tem bateria; os dois últimos são de revisão leve", () => {
    const e = entrada(3);
    const p = gerarPlano(e);
    conferirRegras(p, e);
    const comBateria = new Set(p.atividades.filter((a) => a.qtdQuestoes > 0).map((a) => a.data));
    expect([...comBateria]).toEqual([HOJE]);
    expect(p.atividades.filter((a) => a.tipo === "revisao_leve").map((a) => a.data)).toEqual([somarDias(HOJE, 1), somarDias(HOJE, 2)]);
  });

  it.each([2, 1])("%i dia(s): nenhuma bateria, só revisão leve e orientações", (dias) => {
    const e = entrada(dias);
    const p = gerarPlano(e);
    conferirRegras(p, e);
    expect(p.resumo.baterias).toBe(0);
    expect(p.atividades.length).toBe(dias);
    expect(p.avisos.some((x) => x.includes("Faltam 2 dias ou menos"))).toBe(true);
  });

  it("dia da prova ou prova já passada: não gera plano e explica", () => {
    for (const d of [0, -3]) {
      const p = gerarPlano(entrada(d));
      expect(p.atividades).toEqual([]);
      expect(p.avisos[0]).toContain("já chegou ou passou");
    }
  });

  it("edital sem data definida: plano provisório com aviso", () => {
    const e = entrada(null);
    const p = gerarPlano(e);
    conferirRegras(p, e);
    expect(p.provisorio).toBe(true);
    expect(p.avisos[0]).toContain("provisório");
    expect(diasEntre(p.inicio, p.fim!)).toBe(55);
  });

  it("mudança na data da prova: novo cálculo respeita a nova data", () => {
    const antes = gerarPlano(entrada(60));
    const depois = gerarPlano(entrada(20));
    conferirRegras(depois, entrada(20));
    expect(depois.resumo.baterias).toBeLessThan(antes.resumo.baterias);
    expect(depois.atividades.at(-1)!.data).toBe(somarDias(HOJE, 19));
  });
});

describe("cenários de disponibilidade", () => {
  it("3 horas por dia: vários assuntos por dia, cada um com 10 questões", () => {
    const e = entrada(60, { horasPorDia: 3 });
    const p = gerarPlano(e);
    conferirRegras(p, e);
    const primeiroDia = p.atividades.filter((a) => a.data === HOJE && a.qtdQuestoes > 0);
    expect(primeiroDia).toHaveLength(4); // 180 min / 45 min
    expect(new Set(primeiroDia.map((a) => ASSUNTOS.find((x) => x.id === a.assuntoId)!.disciplinaId)).size).toBe(4); // disciplinas variadas
  });

  it("1 hora por dia: reduz a quantidade de assuntos, nunca a bateria", () => {
    const e = entrada(60, { horasPorDia: 1 });
    const p = gerarPlano(e);
    conferirRegras(p, e);
    const porDia = new Map<string, number>();
    for (const a of p.atividades.filter((x) => x.qtdQuestoes === QUESTOES_POR_ASSUNTO)) porDia.set(a.data, (porDia.get(a.data) ?? 0) + 1);
    expect(Math.max(...porDia.values())).toBe(1);
  });

  it("30 minutos por dia: mantém 1 bateria completa e avisa que o tempo é curto", () => {
    const p = gerarPlano(entrada(30, { horasPorDia: 0.5 }));
    expect(p.atividades.filter((a) => a.qtdQuestoes > 0).every((a) => a.qtdQuestoes === 10)).toBe(true);
    expect(p.avisos.some((x) => x.includes("aumente o tempo diário"))).toBe(true);
  });

  it("candidato que não estuda em alguns dias: nada é programado nesses dias", () => {
    const e = entrada(45, { diasSemana: [1, 3, 5] });
    const p = gerarPlano(e);
    conferirRegras(p, e);
    expect(p.resumo.diasDeEstudo).toBeLessThanOrEqual(21);
  });

  it("nenhum dia disponível ou edital vazio: explica em vez de gerar", () => {
    expect(gerarPlano(entrada(30, { diasSemana: [] })).avisos[0]).toContain("pelo menos um dia");
    expect(gerarPlano(entrada(30, { assuntos: [] })).avisos[0]).toContain("Cadastre as disciplinas");
  });
});

describe("priorização e reforço", () => {
  it("com muito tempo, segue com baterias de prática todos os dias de estudo", () => {
    const p = gerarPlano(entrada(180));
    const diasComBateria = new Set(p.atividades.filter((a) => a.qtdQuestoes > 0).map((a) => a.data));
    expect(diasComBateria.size).toBe(p.resumo.diasDeEstudo);
  });

  it("assuntos fracos recebem bateria de reforço; fortes não", () => {
    const p = gerarPlano(entrada(120));
    const reforcos = new Set(p.atividades.filter((a) => a.tipo === "recuperacao").map((a) => a.assuntoId));
    for (const a of ASSUNTOS) {
      if (a.dominio < 0.6) expect(reforcos.has(a.id), a.id).toBe(true);
      else expect(reforcos.has(a.id), a.id).toBe(false);
    }
  });

  it("assuntos de maior prioridade são estudados antes", () => {
    const p = gerarPlano(entrada(120));
    const primeira = (id: string) => p.atividades.find((a) => a.assuntoId === id && a.tipo === "estudo")!.data;
    expect(primeira("a0") <= primeira("a23")).toBe(true);
  });

  it("assunto já estudado em plano anterior não é repetido como novo", () => {
    const assuntos = ASSUNTOS.map((a) => ({ ...a, jaEstudado: a.id === "a0" }));
    const p = gerarPlano(entrada(90, { assuntos }));
    expect(p.atividades.some((a) => a.assuntoId === "a0" && a.tipo === "estudo")).toBe(false);
  });

  it("revisões seguem 1, 7, 15 e 30 dias depois do estudo quando há tempo", () => {
    const so1: AssuntoPlano[] = [{ id: "x", nome: "X", disciplinaId: "d", disciplinaNome: "D", prioridade: 1, dominio: 0.9 }];
    const p = gerarPlano(entrada(60, { assuntos: so1, diasSemana: [0, 1, 2, 3, 4, 5, 6] }));
    const revisoes = p.atividades.filter((a) => a.tipo === "revisao").map((a) => diasEntre(HOJE, a.data));
    expect(revisoes.slice(0, 4)).toEqual([1, 7, 15, 30]);
  });

  it("início no futuro: plano começa na data de início", () => {
    const p = gerarPlano(entrada(60, { dataInicio: somarDias(HOJE, 10) }));
    expect(p.atividades[0].data >= somarDias(HOJE, 10)).toBe(true);
  });
});

describe("todas as combinações (comando mestre, seção 29: verificar em todos os cenários)", () => {
  // Gerador determinístico para repetir sempre os mesmos casos
  let semente = 20261217;
  const aleatorio = () => ((semente = (semente * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

  it("300 combinações de prazo, horas e dias: 2 últimos dias leves, 10 questões por assunto e carga possível", () => {
    const horas = [0.5, 1, 1.5, 2, 3, 4, 6, 8];
    for (let i = 0; i < 300; i++) {
      const dias = 1 + Math.floor(aleatorio() * 200);
      const semana = [0, 1, 2, 3, 4, 5, 6].filter(() => aleatorio() < 0.7);
      const e = entrada(dias, {
        horasPorDia: horas[Math.floor(aleatorio() * horas.length)],
        diasSemana: semana.length ? semana : [3],
        assuntos: ASSUNTOS.slice(0, 1 + Math.floor(aleatorio() * ASSUNTOS.length)),
      });
      conferirRegras(gerarPlano(e), e);
    }
  });
});
