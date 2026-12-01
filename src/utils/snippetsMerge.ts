// Versão personalizada: junta trechos importados aos atuais.
import type { Snippet } from "./snippets";

export interface SnippetsMergeResult {
  snippets: Snippet[];
  added: number;
  updated: number;
  unchanged: number;
}

/**
 * Um gatilho que já existe (sem diferenciar maiúsculas) recebe o texto
 * importado; os outros são acrescentados no fim da lista.
 */
export function mergeSnippets(current: Snippet[], incoming: Snippet[]): SnippetsMergeResult {
  const result = [...current];
  let added = 0;
  let updated = 0;
  let unchanged = 0;
  for (const snippet of incoming) {
    const key = snippet.trigger.toLowerCase();
    const index = result.findIndex((s) => s.trigger.toLowerCase() === key);
    if (index === -1) {
      result.push({ trigger: snippet.trigger, replacement: snippet.replacement });
      added++;
    } else if (result[index].replacement !== snippet.replacement) {
      result[index] = { trigger: result[index].trigger, replacement: snippet.replacement };
      updated++;
    } else {
      unchanged++;
    }
  }
  return { snippets: result, added, updated, unchanged };
}
