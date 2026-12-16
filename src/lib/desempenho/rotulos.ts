import type { StatusDominio } from "./dominio";

export const ROTULO_STATUS: Record<StatusDominio, string> = {
  nao_iniciado: "Não iniciado",
  em_aprendizagem: "Em aprendizagem",
  em_desenvolvimento: "Em desenvolvimento",
  necessita_reforco: "Necessita reforço",
  em_revisao: "Em revisão",
  dominio_consistente: "Domínio consistente",
};
