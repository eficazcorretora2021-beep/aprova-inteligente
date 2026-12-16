"use client";

import { useFormStatus } from "react-dom";
import type { InputHTMLAttributes } from "react";

export function Campo({
  rotulo,
  erro,
  dica,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { rotulo: string; erro?: string; dica?: string; name: string }) {
  const id = `campo-${props.name}`;
  const descricao = erro ? `${id}-erro` : dica ? `${id}-dica` : undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium text-slate-800">
        {rotulo}
      </label>
      <input
        id={id}
        aria-invalid={erro ? true : undefined}
        aria-describedby={descricao}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-200 aria-[invalid=true]:border-red-500"
        {...props}
      />
      {dica && !erro && (
        <p id={`${id}-dica`} className="text-xs text-slate-500">
          {dica}
        </p>
      )}
      {erro && (
        <p id={`${id}-erro`} role="alert" className="text-sm text-red-700">
          {erro}
        </p>
      )}
    </div>
  );
}

export function BotaoEnviar({ children, perigo }: { children: React.ReactNode; perigo?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`rounded-lg px-4 py-2.5 text-base font-semibold text-white transition disabled:opacity-60 ${
        perigo ? "bg-red-700 hover:bg-red-800" : "bg-indigo-700 hover:bg-indigo-800"
      }`}
    >
      {pending ? "Aguarde…" : children}
    </button>
  );
}

export function Aviso({ tipo, children }: { tipo: "erro" | "sucesso" | "info"; children: React.ReactNode }) {
  const cores = {
    erro: "border-red-200 bg-red-50 text-red-800",
    sucesso: "border-emerald-200 bg-emerald-50 text-emerald-800",
    info: "border-sky-200 bg-sky-50 text-sky-800",
  }[tipo];
  return (
    <div role={tipo === "erro" ? "alert" : "status"} className={`rounded-lg border px-3 py-2 text-sm ${cores}`}>
      {children}
    </div>
  );
}
