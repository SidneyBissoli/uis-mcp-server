/**
 * Camada 3 das quatro: todo caso de `tests/support/tool-cases.ts` roda dentro do `npm test`, sem rede,
 * contra a resposta GRAVADA da própria fonte (`tests/fixtures/tools/<id>.json[.gz]`, escrita só por
 * `npm run fixtures:record`). Vermelho aqui = o NOSSO código mudou o que a tool responde aos mesmos bytes
 * da UIS; a camada ao vivo roda os mesmos checks contra a UIS real.
 *
 * O laço é o `suiteDeReproducao` do `@sbissoli/mcp-tool-tests/vitest`: casa método + URL + corpo, falha
 * em pedido sem gravação, exige que toda ida gravada seja consumida, e aplica os portões (resposta abaixo
 * do que o cliente recebe; lista cortada por `limit` com o total da seleção).
 */

import { join } from "node:path";
import { suiteDeReproducao } from "@sbissoli/mcp-tool-tests/vitest";
import { cliente } from "../support/chamar-tool.js";
import { TOOL_CASES } from "../support/tool-cases.js";

suiteDeReproducao({
  casos: TOOL_CASES,
  cliente,
  pasta: join(process.cwd(), "tests", "fixtures", "tools"),
  campoDoTotal: { uis_search_indicators: "total_matches", uis_list_geo_units: "total_matches", uis_get_data: "total_rows" },
});
