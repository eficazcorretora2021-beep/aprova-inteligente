import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { baixarSimulado, buscaSimulada } from "./simulado";
import { TAMANHO_MAX_EDITAL, validarArquivoPdf } from "@/lib/edital/pdf";

/** Bloqueia endereços internos (proteção contra SSRF). */
export function ipPrivado(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80")) return true;
    const m = v.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? ipPrivado(m[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

async function urlSegura(bruta: string): Promise<URL> {
  const u = new URL(bruta);
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Endereço inválido.");
  if (u.username || u.password) throw new Error("Endereço inválido.");
  if (u.port && !["80", "443"].includes(u.port)) throw new Error("Endereço inválido.");
  const enderecos = isIP(u.hostname) ? [{ address: u.hostname }] : await lookup(u.hostname, { all: true });
  if (!enderecos.length || enderecos.some((e) => ipPrivado(e.address))) throw new Error("Endereço não permitido.");
  return u;
}

async function baixar(endereco: string, aceita: string, limite: number): Promise<{ bytes: Uint8Array; url: string; tipo: string }> {
  if (buscaSimulada()) {
    const simulado = await baixarSimulado(endereco);
    if (simulado) return simulado;
  }
  let atual = await urlSegura(endereco);
  for (let salto = 0; salto < 4; salto++) {
    const resp = await fetch(atual, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { Accept: aceita } });
    if (resp.status >= 300 && resp.status < 400) {
      const destino = resp.headers.get("location");
      if (!destino) break;
      const proximo = new URL(destino, atual);
      // Alguns sites redirecionam de https para http no mesmo endereço: continua em https
      if (atual.protocol === "https:" && proximo.protocol === "http:" && proximo.hostname === atual.hostname) proximo.protocol = "https:";
      atual = await urlSegura(proximo.toString());
      continue;
    }
    if (!resp.ok || !resp.body) throw new Error(`O site respondeu com erro ${resp.status}.`);
    const grande = `O arquivo passa de ${Math.round(limite / 1024 / 1024)} MB.`;
    if (Number(resp.headers.get("content-length") ?? 0) > limite) throw new Error(grande);

    const partes: Uint8Array[] = [];
    let total = 0;
    const leitor = resp.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await leitor.cancel();
        throw new Error(grande);
      }
      partes.push(value);
    }
    const bytes = new Uint8Array(total);
    let pos = 0;
    for (const p of partes) {
      bytes.set(p, pos);
      pos += p.byteLength;
    }
    return { bytes, url: atual.toString(), tipo: resp.headers.get("content-type") ?? "" };
  }
  throw new Error("Redirecionamentos demais.");
}

/** Baixa um PDF público (até 20 MB), seguindo no máximo 3 redirecionamentos. */
export async function baixarPdfPublico(endereco: string): Promise<Uint8Array> {
  const { bytes } = await baixar(endereco, "application/pdf", TAMANHO_MAX_EDITAL);
  if (validarArquivoPdf(bytes)) throw new Error("O link não aponta para um PDF. Abra o link, baixe a prova e envie o arquivo manualmente.");
  return bytes;
}

/** Baixa uma página pública (até 3 MB) e devolve o HTML e o endereço final. */
export async function baixarPaginaPublica(endereco: string): Promise<{ html: string; url: string }> {
  const { bytes, url, tipo } = await baixar(endereco, "text/html", 3 * 1024 * 1024);
  const inicio = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const charset = (tipo.match(/charset=([\w-]+)/i) ?? inicio.match(/charset=["']?([\w-]+)/i))?.[1] ?? "utf-8";
  let leitor: TextDecoder;
  try {
    leitor = new TextDecoder(charset);
  } catch {
    leitor = new TextDecoder("utf-8");
  }
  return { html: leitor.decode(bytes), url };
}
