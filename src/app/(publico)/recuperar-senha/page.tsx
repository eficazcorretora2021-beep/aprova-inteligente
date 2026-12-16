"use client";

import { useActionState } from "react";
import Link from "next/link";
import { recuperarSenha, type EstadoFormulario } from "@/lib/auth/acoes";
import { Aviso, BotaoEnviar, Campo } from "@/components/formulario";

export default function PaginaRecuperarSenha() {
  const [estado, acao] = useActionState<EstadoFormulario, FormData>(recuperarSenha, {});
  return (
    <form action={acao} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-semibold text-slate-900">Recuperar senha</h1>
      <p className="text-sm text-slate-600">Informe seu e-mail. Enviaremos um link para você criar uma nova senha.</p>
      {estado.mensagem && <Aviso tipo={estado.sucesso ? "sucesso" : "erro"}>{estado.mensagem}</Aviso>}
      <Campo rotulo="E-mail" name="email" type="email" autoComplete="email" required erro={estado.erros?.email} />
      <BotaoEnviar>Enviar link</BotaoEnviar>
      <Link className="text-sm text-indigo-700 underline" href="/entrar">Voltar para entrar</Link>
    </form>
  );
}
