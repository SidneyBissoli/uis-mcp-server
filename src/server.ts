/**
 * Construção do McpServer — chamado pela factory do createMcpHandler a cada request
 * (exigência do modelo stateless do MCP SDK v2).
 *
 * Padrões do portfólio:
 *  - anotações obrigatórias em toda tool (title, readOnlyHint, destructiveHint;
 *    nome ≤ 64 chars; descrição diz o que a tool NÃO faz);
 *  - todo retorno carrega o envelope de proveniência (@sbissoli/mcp-provenance),
 *    sem a medição de obtenção (contrato 2.0: ela vai à telemetria, medida pelo fetch comum
 *    @sbissoli/mcp-upstream — src/uis/upstream.ts);
 *  - instrumentação de uso fora do caminho crítico (withUsage → Durable Object).
 *
 * As tools vivem em src/tools/ (um módulo por grupo — os grupos são também as
 * áreas do catálogo de evals em evals/catalog.ts).
 */

import { McpServer } from "@modelcontextprotocol/server";
import { SERVER_CONFIG } from "./config.js";
import { announceServedVersions } from "./discover.js";
import { registerResources } from "./resources.js";
import { registerDeepResearchTools } from "./tools/deep-research.js";
import { registerUisTools } from "./tools/uis.js";
import type { Env } from "./types.js";
import type { RecordUsage } from "./usage-core.js";

export { provenance } from "./uis/provenance.js";
export { withUsage } from "./usage-wrap.js";

/**
 * Copia o `title` de cada tool para `annotations.title`, no registro.
 *
 * O Claude Connectors Directory lê o título nas anotações (política 5E) e aponta
 * "Missing title annotation" em quem só declara o da tool. Um ponto só: os dois
 * nunca divergem, e `search`/`fetch` entram junto — o `@sbissoli/mcp-search`
 * registra as duas com um único objeto de anotações.
 */
function mirrorTitleIntoAnnotations(server: McpServer): void {
  type RegisterArgs = Parameters<McpServer["registerTool"]>;
  const registerTool = server.registerTool.bind(server) as (
    ...args: RegisterArgs
  ) => ReturnType<McpServer["registerTool"]>;
  const withTitle = (...[name, config, handler]: RegisterArgs) =>
    registerTool(
      name,
      config.title === undefined
        ? config
        : { ...config, annotations: { ...config.annotations, title: config.title } },
      handler,
    );
  server.registerTool = withTitle as McpServer["registerTool"];
}

export function buildServer(env: Env, record: RecordUsage = () => {}): McpServer {
  const server = new McpServer(
    {
      name: SERVER_CONFIG.name,
      version: SERVER_CONFIG.version,
      title: SERVER_CONFIG.title,
      // O site do servidor no handshake — campo serverInfo.websiteUrl da
      // 2025-11-25. Mesma URL do server.json e da homepage do package.json
      // (tests/serverinfo-sync.test.ts prende as tres).
      websiteUrl: SERVER_CONFIG.websiteUrl,
      // Mesma URL declarada em server.json — tests/icon-sync.test.ts prende as
      // duas juntas, para o handshake e os diretorios nunca mostrarem imagens
      // diferentes.
      icons: [
        {
          src: "https://uis.sidneybissoli.com/icon.png",
          mimeType: "image/png",
          sizes: ["512x512"],
        },
      ],
    },
    { instructions: SERVER_CONFIG.instructions },
  );

  // server/discover anuncia todas as revisões atendidas, não só as modernas —
  // ver src/discover.ts. Antes das tools: se o SDK mudar por baixo, o servidor
  // falha ao construir e não meio-construído.
  announceServedVersions(server);

  mirrorTitleIntoAnnotations(server);
  registerUisTools(server, env, record);
  // `search`/`fetch` (ChatGPT Deep Research) — as únicas sem prefixo `uis_`;
  // nome fixado pela OpenAI. Ver src/tools/deep-research.ts.
  registerDeepResearchTools(server, env, record);
  registerResources(server);

  return server;
}
