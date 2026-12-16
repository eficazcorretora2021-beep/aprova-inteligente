"use client";

import { useActionState } from "react";
import { definirNovaSenha, excluirConta, type EstadoFormulario } from "@/lib/auth/acoes";
import { Aviso, BotaoEnviar, Campo } from "@/components/formulario";

export function FormularioNovaSenha() {
  const [estado, acao] = useActionState<EstadoFormulario, FormData>(definirNovaSenha, {});
  return (
    <form action={acao} className="flex flex-col gap-4" noValidate>
      {estado.mensagem && <Aviso tipo={estado.sucesso ? "sucesso" : "erro"}>{estado.mensagem}</Aviso>}
      <Campo rotulo="Nova senha" name="senha" type="password" autoComplete="new-password" required dica="Mínimo de 8 caracteres, com letras e números." erro={estado.erros?.senha} />
      <Campo rotulo="Confirme a nova senha" name="confirmacao" type="password" autoComplete="new-password" required erro={estado.erros?.confirmacao} />
      <BotaoEnviar>Salvar nova senha</BotaoEnviar>
    </form>
  );
}

export function FormularioExcluirConta() {
  const [estado, acao] = useActionState<EstadoFormulario, FormData>(excluirConta, {});
  return (
    <form action={acao} className="flex flex-col gap-4" noValidate>
      {estado.mensagem && <Aviso tipo="erro">{estado.mensagem}</Aviso>}
      <Campo rotulo='Para confirmar, digite EXCLUIR' name="confirmacao" autoComplete="off" required erro={estado.erros?.confirmacao} />
      <BotaoEnviar perigo>Excluir minha conta e todos os dados</BotaoEnviar>
    </form>
  );
}
