/**
 * `name_lc` do D1 na forma em que a consulta compara: hífen e travessões como espaço, sem acento,
 * minúsculo — a `normalize` do vocabulário (`createVocabulary` do `@sbissoli/mcp-search`). Até a
 * 1.9.0 o seed gravava só `toLowerCase()`, e `pre-primary`, a grafia da própria UIS, dava zero
 * (sonda de 03/12/2026). Módulo à parte para o teste importar sem rodar o seed;
 * `tests/nome-comparavel.test.ts` o mantém igual ao do pacote.
 */
export function nomeComparavel(texto) {
  return texto
    .replace(/[-\u2010\u2011\u2012\u2013\u2014]+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
