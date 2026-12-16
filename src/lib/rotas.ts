/** Rotas que exigem login. */
export const PREFIXOS_PROTEGIDOS = ["/painel", "/conta", "/concursos"] as const;
/** Rotas de autenticação: quem já está logado vai direto ao painel. */
export const ROTAS_AUTENTICACAO = ["/entrar", "/cadastrar", "/recuperar-senha"] as const;

export function ehRotaProtegida(caminho: string) {
  return PREFIXOS_PROTEGIDOS.some((p) => caminho === p || caminho.startsWith(`${p}/`));
}

export function ehRotaAutenticacao(caminho: string) {
  return (ROTAS_AUTENTICACAO as readonly string[]).includes(caminho);
}

/** Evita redirecionamento aberto: aceita só caminhos internos. */
export function destinoSeguro(valor: string | null | undefined, padrao = "/painel") {
  if (!valor || !valor.startsWith("/") || valor.startsWith("//") || valor.includes("\\")) return padrao;
  return valor;
}
