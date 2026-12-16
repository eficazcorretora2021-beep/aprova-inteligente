"use client";

import { useActionState } from "react";
import Link from "next/link";
import { cadastrar, type EstadoFormulario } from "@/lib/auth/acoes";
import { Aviso, BotaoEnviar, Campo } from "@/components/formulario";

export function FormularioCadastro() {
  const [estado, acao] = useActionState<EstadoFormulario, FormData>(cadastrar, {});
  if (estado.sucesso) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold text-slate-900">Confirme seu e-mail</h1>
        <Aviso tipo="sucesso">{estado.mensagem}</Aviso>
        <Link className="text-indigo-700 underline" href="/entrar">Voltar para entrar</Link>
      </div>
    );
  }
  return (
    <form action={acao} className="flex flex-col gap-4" noValidate>
      <h1 className="text-xl font-semibold text-slate-900">Criar conta</h1>
      <p className="text-sm text-slate-600">Seus dados de estudo ficam na sua conta e ninguém mais tem acesso a eles.</p>
      {estado.mensagem && <Aviso tipo="erro">{estado.mensagem}</Aviso>}
      <Campo rotulo="Nome" name="nome" autoComplete="name" required defaultValue={estado.valores?.nome} erro={estado.erros?.nome} />
      <Campo rotulo="E-mail" name="email" type="email" autoComplete="email" required defaultValue={estado.valores?.email} erro={estado.erros?.email} />
      <Campo rotulo="Senha" name="senha" type="password" autoComplete="new-password" required dica="Mínimo de 8 caracteres, com letras e números." erro={estado.erros?.senha} />
      <Campo rotulo="Confirme a senha" name="confirmacao" type="password" autoComplete="new-password" required erro={estado.erros?.confirmacao} />
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" name="aceite" className="mt-1 h-4 w-4" />
        <span>
          Li e aceito os <Link className="text-indigo-700 underline" href="/termos" target="_blank">termos de uso</Link> e a{" "}
          <Link className="text-indigo-700 underline" href="/privacidade" target="_blank">política de privacidade</Link>.
        </span>
      </label>
      {estado.erros?.aceite && <p role="alert" className="text-sm text-red-700">{estado.erros.aceite}</p>}
      <BotaoEnviar>Criar conta</BotaoEnviar>
      <p className="text-sm text-slate-600">
        Já tem conta? <Link className="text-indigo-700 underline" href="/entrar">Entrar</Link>
      </p>
    </form>
  );
}
