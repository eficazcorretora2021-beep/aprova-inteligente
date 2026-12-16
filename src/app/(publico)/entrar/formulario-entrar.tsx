"use client";

import { useActionState } from "react";
import Link from "next/link";
import { entrar, type EstadoFormulario } from "@/lib/auth/acoes";
import { Aviso, BotaoEnviar, Campo } from "@/components/formulario";

export function FormularioEntrar({ proximo, erroLink }: { proximo?: string; erroLink?: boolean }) {
  const [estado, acao] = useActionState<EstadoFormulario, FormData>(entrar, {});
  return (
    <form action={acao} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-semibold text-slate-900">Entrar</h1>
      {erroLink && <Aviso tipo="erro">O link expirou ou já foi usado. Entre ou peça um novo link.</Aviso>}
      {estado.mensagem && <Aviso tipo="erro">{estado.mensagem}</Aviso>}
      <input type="hidden" name="proximo" value={proximo ?? ""} />
      <Campo rotulo="E-mail" name="email" type="email" autoComplete="email" required defaultValue={estado.valores?.email} erro={estado.erros?.email} />
      <Campo rotulo="Senha" name="senha" type="password" autoComplete="current-password" required erro={estado.erros?.senha} />
      <BotaoEnviar>Entrar</BotaoEnviar>
      <div className="flex justify-between text-sm">
        <Link className="text-indigo-700 underline" href="/recuperar-senha">Esqueci minha senha</Link>
        <Link className="text-indigo-700 underline" href="/cadastrar">Criar conta</Link>
      </div>
    </form>
  );
}
