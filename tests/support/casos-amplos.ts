/**
 * Os casos amplos dos portões de tamanho e de teto (`tests/live/tamanho.live.test.ts`); a guarda de
 * cobertura (`tests/tool-coverage.test.ts`) exige um para cada tool que anuncia `limit`.
 */

import type { CasoAmplo } from "@sbissoli/mcp-tool-tests";

/** O pior caso plausível de cada tool. */
export const CASOS_AMPLOS: CasoAmplo[] = [
  // Termo largo: centenas de indicadores casam.
  { tool: "uis_search_indicators", args: { query: "rate" } },
  // Sem filtro: os ~470 geo units, nacionais e regionais.
  { tool: "uis_list_geo_units", args: {} },
  // Quatro indicadores, todos os países, oito anos, com notas: 4.685 registros (medido em 03/12/2026),
  // logo abaixo do teto de 5.000 da tool — era 1,45 milhão de caracteres antes da página (1.11.0).
  {
    tool: "uis_get_data",
    args: { indicators: ["CR.1", "CR.2", "CR.3", "LR.AG15T24"], start_year: 2017, end_year: 2024, include_footnotes: true },
  },
  { tool: "search", args: { query: "education" } },
  { tool: "fetch", args: { id: "ind:CR.1" } },
];
