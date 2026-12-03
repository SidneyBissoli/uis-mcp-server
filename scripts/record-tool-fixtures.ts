/**
 * Gravador da camada 3 (`npm run fixtures:record`, ou `-- <trecho do id>` para só alguns casos): roda cada
 * caso de `tests/support/tool-cases.ts` contra a Data API REAL da UIS e grava as idas em
 * `tests/fixtures/tools/<id>.json[.gz]` — só quando o check do próprio caso passa. O laço é o `gravarCasos`
 * do `@sbissoli/mcp-tool-tests`; gravação nunca se escreve à mão.
 */

import { join } from "node:path";
import { gravarCasos } from "@sbissoli/mcp-tool-tests";
import { cliente } from "../tests/support/chamar-tool.js";
import { TOOL_CASES } from "../tests/support/tool-cases.js";

const r = await gravarCasos({
  casos: TOOL_CASES,
  cliente,
  pasta: join(process.cwd(), "tests", "fixtures", "tools"),
  filtros: process.argv.slice(2),
});
// O servidor stdio segura o laço de eventos: a saída é explícita.
process.exit(r.falhos.length > 0 ? 1 : 0);
