/**
 * Entrypoint do Worker — template de hosting da Fase 0.
 *
 * Fluxo por request: rotas públicas (landing, /health, /status, /metrics,
 * server card) →
 * Bearer auth opcional → rate limit por cliente → createMcpHandler (stateless,
 * factory cria um McpServer novo por request — MCP SDK v2 + agents 0.20+).
 */

import { autenticacaoDaTrava, capturarCard, cardEmCache } from "@sbissoli/mcp-surface/card";
import { createMcpHandler } from "agents/mcp/server";
import trava from "../surface.lock.json" with { type: "json" };
import { checkAuth } from "./auth.js";
import { SERVER_CONFIG } from "./config.js";
import { ICON_PNG_BASE64 } from "./icon.js";
import { landingResponse } from "./landing.js";
import { EXAMPLES_ROUTE, examplesResponse } from "./examples.js";
import { discoveryResponseForPath } from "./discovery.js";
import { logger } from "./logger.js";
import { refreshCatalog } from "./uis/catalog-refresh.js";
import { cursorRejection } from "./pagination.js";
import { checkRateLimit } from "./rate-limit.js";
import { SELF_ROUTE, withAnalytics, tagRequest, recordProtocolMethods, sessionFromRequest, withSessionHeader } from "./analytics.js";
import { desfechosDoCorpo, teeResposta, type Desfecho } from "./envelope.js";
import { buildServer } from "./server.js";
import { buildStatus } from "./status.js";
import type { Env } from "./types.js";
import { createUsageRecorder, usageSnapshot, UsageTracker } from "./usage.js";

// O runtime instancia o Durable Object a partir do export do entrypoint.
export { UsageTracker };

// Decodificado uma vez por isolate, nao por request.
const ICON_PNG = Uint8Array.from(atob(ICON_PNG_BASE64), (c) => c.charCodeAt(0));

// Server card (/.well-known/mcp/server-card.json) para scanners de diretório
// que o leem em vez de conectar ao /mcp. Derivado do `initialize` e das listas
// REAIS do mesmo `buildServer` do /mcp (@sbissoli/mcp-surface/card), com
// `authentication` lido da seção `semToken` da trava — o que a borda mediu.
// Montado uma vez por isolate; falha não fica em cache.
let serverCard: (() => Promise<string>) | undefined;
function cardDoServidor(env: Env): () => Promise<string> {
  return (serverCard ??= cardEmCache(() =>
    capturarCard(buildServer(env), { authentication: autenticacaoDaTrava(trava) }),
  ));
}

function json(data: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json", ...extraHeaders },
  });
}

/**
 * O Origin desta requisição está entre os hostnames que o servidor serve? Sem
 * header Origin (todo cliente MCP que não é navegador) a resposta é sim.
 *
 * Serve só para ORDENAR as recusas — quem devolve 403 para origem estrangeira é
 * o createMcpHandler, que valida o Origin com a própria lista. Esta função nunca
 * libera nada: no máximo deixa de responder cedo e entrega a requisição a ele.
 */
function origemAceita(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return SERVER_CONFIG.extraAllowedHostnames.includes(new URL(origin).hostname);
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const start = Date.now();
    const record = createUsageRecorder(env, ctx);

    // --- Rotas públicas, servidas antes de qualquer auth ---
    if (url.pathname === "/") return landingResponse();
    if (url.pathname === EXAMPLES_ROUTE) return examplesResponse();
    // robots.txt, sitemap.xml e a chave do IndexNow vêm ANTES da auth: um
    // rastreador não tem credencial, e robots.txt atrás de Bearer é o mesmo que
    // não ter robots.txt.
    const descoberta = discoveryResponseForPath(url.pathname);
    if (descoberta) return descoberta;
    if (url.pathname === "/health") {
      return new Response("ok", { status: 200, headers: { "Content-Type": "text/plain" } });
    }
    if (url.pathname === "/status") {
      return json(buildStatus(env), { "Cache-Control": "no-store" });
    }
    // Icone do servidor — publico: e o que server.json declara e o que os
    // diretorios buscam. Mesmo host do servidor, como o schema do MCP recomenda.
    if (url.pathname === "/icon.png") {
      return new Response(ICON_PNG, {
        status: 200,
        headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" },
      });
    }
    if (url.pathname === "/metrics") {
      const snap = await usageSnapshot(env);
      return json(snap ?? { aviso: "binding USAGE ausente — estatísticas de uso desativadas" });
    }

    // Server card — público como o /status: descoberta não carrega credencial.
    if (url.pathname === "/.well-known/mcp/server-card.json") {
      try {
        return new Response(await cardDoServidor(env)(), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      } catch (err) {
        logger.error("server_card_failed", { err: String(err) });
        return new Response(JSON.stringify({ error: "server card unavailable" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    // Desafio de posse do claim no mcpindex.ai: serve o token temporário do
    // secret MCPINDEX_CHALLENGE (janela de 15 min do claim) como text/plain.
    // Sem o secret — o estado permanente — a rota responde 404.
    if (url.pathname === "/.well-known/mcpindex-challenge") {
      if (!env.MCPINDEX_CHALLENGE) {
        return new Response("Not Found", {
          status: 404,
          headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
        });
      }
      return new Response(env.MCPINDEX_CHALLENGE, {
        status: 200,
        headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
      });
    }

    // Preflight CORS nunca carrega Authorization — o handler MCP responde o OPTIONS.
    if (request.method !== "OPTIONS") {
      const authResponse = await checkAuth(request, env.API_KEY);
      if (authResponse) {
        record("auth_failure", url.pathname);
        logger.warn("auth_failure", {
          method: request.method,
          path: url.pathname,
          status: authResponse.status,
        });
        return authResponse;
      }

      const clientId = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const decision = checkRateLimit(clientId);
      if (!decision.allowed) {
        record("rate_limited", url.pathname);
        return new Response("Too Many Requests", {
          status: 429,
          headers: { "Retry-After": String(decision.retryAfterS), "Content-Type": "text/plain" },
        });
      }
    }

    record("request", url.pathname);

    // Contexto da requisicao (pais/AS/marcador self) + a FORMA da chamada,
    // escritos no Analytics Engine pegando carona no hook de uso. Sem o binding
    // ANALYTICS (dev local, testes) devolve o registrador intacto.
    // Ver src/analytics.ts.

    // Cursor de paginação inválido → -32602 (ver src/pagination.ts: os handlers
    // de lista do SDK ignoram o cursor). O gate de origem mantém a ordem
    // "segurança antes de protocolo": requisição com Origin estrangeiro não
    // recebe a recusa de protocolo aqui, cai no handler e leva a recusa dele.
    // A rota privada do dono serve EXATAMENTE a mesma superficie; o que muda
    // e o registro (tagRequest marca self por ela). Ver src/analytics.ts.
    const rotaMcp = url.pathname === SELF_ROUTE ? SELF_ROUTE : SERVER_CONFIG.mcpRoute;
    // Cópia do corpo tirada ANTES de o handler consumir o stream — é dela que a
    // telemetria lê os métodos de protocolo (recordProtocolMethods, ao final).
    // Só para o POST do endpoint MCP; corpo que não é JSON não é assunto daqui.
    const corpoMcp =
      url.pathname === rotaMcp && request.method === "POST"
        ? await request
            .clone()
            .json()
            .catch(() => undefined)
        : undefined;
    // Sessão: o handler é stateless e não emite id; o Worker sorteia no
    // initialize e devolve no cabeçalho, e nas demais requisições lê o que o
    // cliente repetiu. Vai na telemetria (blob9). Ver src/analytics.ts.
    const sessao = sessionFromRequest(request, corpoMcp);
    const tag = tagRequest(request, env.SELF_MARKER, sessao.id);
    // Recibo do hook de tools: o que ele gravar nesta requisicao fica aqui, e e
    // contra ele que recordProtocolMethods reconcilia. Ver src/analytics.ts.
    const gravados = new Map<string, number>();
    const recordWithAnalytics = withAnalytics(record, env.ANALYTICS, tag, gravados);
    if (url.pathname === rotaMcp && request.method === "POST" && origemAceita(request)) {
      const recusa = await cursorRejection(request, env.ALLOWED_ORIGIN || "*");
      if (recusa) {
        logger.info("invalid_cursor", { path: url.pathname });
        recordProtocolMethods(env.ANALYTICS, tag, corpoMcp, recusa.status);
        return recusa;
      }
    }

    const handler = createMcpHandler(() => buildServer(env, recordWithAnalytics), {
      route: rotaMcp,
      // Sem a opção, o handler aceita localhost e *.workers.dev. Ao definir
      // extraAllowedHostnames (domínio próprio), a lista SUBSTITUI os defaults —
      // inclua nela também o hostname workers.dev se ele continuar servido.
      ...(SERVER_CONFIG.extraAllowedHostnames.length
        ? { allowedHostnames: [...SERVER_CONFIG.extraAllowedHostnames] }
        : {}),
      corsOptions: {
        origin: env.ALLOWED_ORIGIN || "*",
        methods: "GET, POST, DELETE, OPTIONS",
        headers: "Content-Type, Accept, mcp-session-id, MCP-Protocol-Version, Authorization",
        maxAge: 86400,
      },
    });

    const response = withSessionHeader(await handler(request, env, ctx), sessao);

    // Métodos de protocolo (initialize, tools/list, notifications/*...) não
    // passam pelo hook de tools, e nem toda `tools/call` passa: a recusa de
    // esquema é respondida pelo SDK antes do handler. As duas vão para o
    // Analytics Engine daqui. Ver recordProtocolMethods em src/analytics.ts.
    //
    // O desfecho sai do ENVELOPE da resposta, não do HTTP — o protocolo MCP
    // manda escrever o erro dentro da mensagem e deixar o HTTP em 200. Para
    // lê-lo sem atrasar ninguém, o corpo é teado e o ramo de leitura corre em
    // `ctx.waitUntil`, DEPOIS de a resposta ter saído; o cliente recebe no mesmo
    // ritmo de antes. Esperar o fim do stream é também o que garante que o hook
    // já terminou de gravar, e portanto que o recibo `gravados` está completo.
    let resposta = response;
    if (corpoMcp !== undefined) {
      const grava = (desfechos: Map<string, Desfecho>): void => {
        recordProtocolMethods(env.ANALYTICS, tag, corpoMcp, response.status, desfechos, gravados);
      };
      const { paraCliente, paraLeitura } = teeResposta(response);
      resposta = paraCliente;
      if (paraLeitura) {
        ctx.waitUntil(
          desfechosDoCorpo(paraLeitura)
            .then(grava)
            .catch(() => grava(new Map())),
        );
      } else {
        grava(new Map()); // resposta sem corpo: vale o HTTP, como antes
      }
    }

    logger.info("request", {
      method: request.method,
      path: url.pathname,
      status: response.status,
      ms: Date.now() - start,
    });
    return resposta;
  },

  /**
   * Cron semanal (`triggers.crons` no wrangler.jsonc): renova o catálogo do D1 a partir da UIS
   * (`src/uis/catalog-refresh.ts`). Falha LANÇA — o D1 fica como estava e a execução aparece como
   * falha no painel de Cron Triggers da Cloudflare.
   */
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    if (!env.CATALOG_DB) throw new Error("binding CATALOG_DB ausente");
    try {
      const r = await refreshCatalog(env.CATALOG_DB);
      logger.info("catalog_refreshed", { ...r });
    } catch (err) {
      logger.error("catalog_refresh_failed", { err: String(err) });
      throw err;
    }
  },
} satisfies ExportedHandler<Env>;
