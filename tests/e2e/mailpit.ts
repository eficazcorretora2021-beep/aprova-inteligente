const MAILPIT = "http://127.0.0.1:54324";

/** Busca o link mais recente enviado para o e-mail (Mailpit do Supabase local). */
export async function linkDoEmail(para: string, assunto: RegExp, tentativas = 20): Promise<string> {
  for (let i = 0; i < tentativas; i++) {
    const r = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${para}"`)}`);
    const { messages } = (await r.json()) as { messages: { ID: string; Subject: string }[] };
    const msg = messages.find((m) => assunto.test(m.Subject));
    if (msg) {
      const det = (await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json()) as { HTML: string };
      const m = det.HTML.match(/href="([^"]+)"/);
      if (m) return m[1].replace(/&amp;/g, "&");
    }
    await new Promise((res) => setTimeout(res, 500));
  }
  throw new Error(`E-mail "${assunto}" para ${para} não chegou`);
}

export async function limparCaixa(para: string) {
  await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${para}"`)}`, { method: "DELETE" });
}
