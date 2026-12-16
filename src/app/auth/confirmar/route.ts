import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { criarClienteServidor } from "@/lib/supabase/server";
import { destinoSeguro } from "@/lib/rotas";

const TIPOS: EmailOtpType[] = ["signup", "recovery", "email", "email_change", "invite", "magiclink"];

/** Recebe os links enviados por e-mail (confirmação de cadastro e recuperação de senha). */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const proximo = destinoSeguro(p.get("proximo"));
  const supabase = await criarClienteServidor();

  const code = p.get("code");
  const tokenHash = p.get("token_hash");
  const tipo = p.get("type") as EmailOtpType | null;

  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && tipo && TIPOS.includes(tipo)) {
    ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type: tipo })).error;
  }

  const destino = request.nextUrl.clone();
  destino.search = "";
  if (ok) {
    destino.pathname = proximo;
  } else {
    destino.pathname = "/entrar";
    destino.searchParams.set("erro", "link_invalido");
  }
  return NextResponse.redirect(destino);
}
