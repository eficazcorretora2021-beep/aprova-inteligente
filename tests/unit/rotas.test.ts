import { describe, expect, it } from "vitest";
import { destinoSeguro, ehRotaAutenticacao, ehRotaProtegida } from "@/lib/rotas";

describe("proteção de rotas", () => {
  it.each(["/painel", "/painel/concursos", "/conta", "/conta/nova-senha", "/concursos/novo", "/concursos/abc/conteudo"])("%s é protegida", (r) => {
    expect(ehRotaProtegida(r)).toBe(true);
  });
  it.each(["/", "/entrar", "/termos", "/painelfalso", "/contas"])("%s não é protegida", (r) => {
    expect(ehRotaProtegida(r)).toBe(false);
  });
  it("identifica telas de autenticação", () => {
    expect(ehRotaAutenticacao("/entrar")).toBe(true);
    expect(ehRotaAutenticacao("/painel")).toBe(false);
  });
});

describe("redirecionamento seguro após login", () => {
  it("aceita caminho interno", () => expect(destinoSeguro("/conta")).toBe("/conta"));
  it.each(["https://site-malicioso.com", "//site-malicioso.com", "/\\site-malicioso.com", "", null, undefined, "javascript:alert(1)"])(
    "bloqueia %s",
    (v) => expect(destinoSeguro(v as string)).toBe("/painel"),
  );
});
