/**
 * Camada 2 das quatro: toda tool, pelo servidor real, contra a Data API REAL da UIS, com o check de
 * CONTEÚDO do seu caso (`tests/support/tool-cases.ts`). Só com `INTEGRATION_TESTS=1` (workflow
 * `integration.yml`). Reprodução verde + aqui vermelho = a FONTE mudou (regravar depois de entender);
 * fonte fora = aviso, não vermelho (`aoVivo` do `@sbissoli/mcp-live-source`).
 */

import { suiteAoVivo } from "@sbissoli/mcp-live-source/vitest";
import { suiteAoVivoDosCasos } from "@sbissoli/mcp-tool-tests/vitest";
import { cliente } from "../support/chamar-tool.js";
import { TOOL_CASES } from "../support/tool-cases.js";

suiteAoVivoDosCasos({ casos: TOOL_CASES, cliente, aoVivo: suiteAoVivo().aoVivo });
