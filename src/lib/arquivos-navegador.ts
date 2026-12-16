"use client";
import { criarClienteNavegador } from "@/lib/supabase/cliente";

export const MAX_PDF = 20 * 1024 * 1024;

export async function sha256Arquivo(arquivo: File) {
  const hash = await crypto.subtle.digest("SHA-256", await arquivo.arrayBuffer());
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function validarPdfNavegador(arquivo: File): string | null {
  if (arquivo.size === 0) return "O arquivo está vazio.";
  if (arquivo.size > MAX_PDF) return "O arquivo passa de 20 MB.";
  if (arquivo.type && arquivo.type !== "application/pdf" && !arquivo.name.toLowerCase().endsWith(".pdf")) return "O arquivo precisa ser um PDF.";
  return null;
}

/** Envia o PDF ao armazenamento privado. Arquivo idêntico já enviado conta como sucesso. */
export async function enviarPdf(bucket: string, caminho: string, arquivo: File): Promise<string | null> {
  const { error } = await criarClienteNavegador().storage.from(bucket).upload(caminho, arquivo, { contentType: "application/pdf" });
  if (error && !/exist|duplicate/i.test(error.message)) return "Não foi possível enviar o arquivo. Verifique se é um PDF de até 20 MB.";
  return null;
}
