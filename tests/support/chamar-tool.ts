/**
 * O cliente MCP de teste sobre o `buildServer` REAL, no canal stdio (sem bindings da Cloudflare, como o
 * `src/cli.ts`), pelo `@sbissoli/mcp-tool-tests/cliente`: `tools/list` antes de `tools/call`, JSON no
 * fio. Base comum das camadas ao vivo, de reprodução, do gravador e da guarda de cobertura (plano das
 * quatro camadas, aqui desde 03/12/2026).
 *
 * Antes de CADA chamada o cache da release (KV → memória) e o catálogo em memória são trocados por novos
 * e o índice Deep Research é esquecido: senão o segundo caso que pede a mesma URL sai da memória, a
 * gravação dele fica vazia e a reprodução passa sem nunca ter ido à "fonte". O servidor lê
 * `env.UIS_CACHE`/`env.CATALOG_MEMORY` na hora da chamada, então trocar a propriedade basta.
 */

import { criarClienteDeTeste } from "@sbissoli/mcp-tool-tests/cliente";
export type { LimiteDaTool } from "@sbissoli/mcp-tool-tests";
import { localEnv } from "../../src/cli.js";
import { buildServer } from "../../src/server.js";
import { resetIndex } from "../../src/tools/deep-research.js";

const env = localEnv();

export const cliente = criarClienteDeTeste({
  criarServidor: () => buildServer(env) as never,
  antesDeCadaChamada: () => {
    Object.assign(env, localEnv());
    resetIndex();
  },
  // A UIS chama o tamanho da página de `limit` e o paginador de `offset` (uis_search_indicators,
  // uis_list_geo_units): sem isto o portão de teto leria um mapa vazio e passaria sem conferir nada.
  nomesDosParametros: { limite: "limit", paginadores: ["offset"] },
});
