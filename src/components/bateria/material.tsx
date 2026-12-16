import type { Material } from "@/lib/ia/prompts";

/** Material de estudo gerado pelo professor (texto simples, sem HTML). */
export function VerMaterial({ material, titulo }: { material: Material; titulo: string }) {
  return (
    <article className="flex flex-col gap-3 text-sm text-slate-800">
      <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">{titulo}</p>
      <h3 className="text-lg font-semibold text-slate-900">{material.titulo}</h3>
      <p className="whitespace-pre-line">{material.explicacao}</p>
      {material.exemplos.length > 0 && (
        <div>
          <p className="font-medium">Exemplos resolvidos</p>
          <ol className="mt-1 flex list-decimal flex-col gap-2 pl-5">
            {material.exemplos.map((e, i) => (
              <li key={i}>
                <p>{e.situacao}</p>
                <p className="text-slate-600">{e.resolucao}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div>
        <p className="font-medium">Resumo</p>
        <ul className="list-disc pl-5">{material.resumo.map((r, i) => <li key={i}>{r}</li>)}</ul>
      </div>
      {material.erros_comuns.length > 0 && (
        <div>
          <p className="font-medium">Erros comuns</p>
          <ul className="list-disc pl-5">{material.erros_comuns.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}
      {material.dicas_prova.length > 0 && (
        <div>
          <p className="font-medium">Dicas para a prova</p>
          <ul className="list-disc pl-5">{material.dicas_prova.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}
      <p className="text-xs text-slate-500">Material gerado por IA para estudo. Pode conter erro: na dúvida, confira na lei ou no livro de referência.</p>
    </article>
  );
}
