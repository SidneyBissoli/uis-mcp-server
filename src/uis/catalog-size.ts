/**
 * Tamanhos do catálogo da UIS citados em texto público — o ÚNICO lugar em que são escritos.
 *
 * Por que existe (18/12/2026): o catálogo se renova sozinho toda semana, mas os textos traziam a
 * contagem do seed de setembro à mão: "462 geo units" com 467 no ar, "~5,060 indicators" com 5.556 e,
 * na resource de indicadores-chave, "science has 12" com 266.
 *
 * São ARREDONDADOS de propósito: entram em descrição de tool, e mudar a superfície pede versão nova.
 * Duas guardas: `tests/tamanho-do-catalogo.test.ts` (READMEs e package.json dizem estes números) e
 * `tests/live/tamanho-do-catalogo.live.test.ts` (a fonte ainda está perto deles). Reprovou ao vivo:
 * atualizar aqui, os READMEs e o package.json, e subir a versão.
 *
 * Medido em 18/12/2026 em `/definitions/indicators` e `/definitions/geounits`: 5.556 indicadores
 * (5.225 educação, 266 ciência, 35 demografia, 30 cultura) e 467 geo units (241 países, 226 regiões).
 */
export const CATALOG_SIZE = {
  indicators: 5500,
  geoUnits: 470,
  education: 5200,
  science: 270,
  culture: 30,
  demographic: 35,
  /** Nomes que terminam em `(%)` (2.515). */
  percentNames: 2500,
  /** Nomes que terminam em `(number)` (960). */
  numberNames: 950,
  /** Nomes que terminam num índice de paridade — GPIA, LPIA, WPIA, NPIA, DPIA (1.578). */
  parityNames: 1600,
  /** Nomes sem parêntese nenhum (83). */
  bareNames: 80,
} as const;

/** `5500` → `"5,500"`, como os textos em inglês escrevem. */
export const en = (n: number): string => n.toLocaleString("en-US");
