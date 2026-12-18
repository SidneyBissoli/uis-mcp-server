/**
 * Identidade e tunáveis do servidor — o arquivo central que uma instância nova edita
 * (junto com wrangler.jsonc e package.json). Os demais módulos leem daqui.
 *
 * Idioma do servidor: inglês (persona-alvo internacional — pesquisadores de educação,
 * política científica e economia da cultura; dados da UIS são publicados em inglês).
 * Fuso: UTC.
 */

import type { ProvenanceContextOptions } from "@sbissoli/mcp-provenance";
import { CATALOG_SIZE, en } from "./uis/catalog-size.js";

export const SERVER_CONFIG = {
  /** Nome curto do servidor (handshake MCP, /status, landing). */
  name: "uis-mcp-server",
  /** Versão do servidor — manter em sincronia com package.json. */
  version: "2.3.0",
  /** Título de exibição (clientes MCP mostram ao usuário). */
  title: "UNESCO UIS Education Statistics MCP",
  /**
   * Site do servidor. Declarado em TRÊS lugares que não podem discordar —
   * `server.json` (o que o registry publica), `package.json` (homepage) e
   * `serverInfo.websiteUrl` do handshake. Até 30/08/2026 só o manifesto
   * declarava e o handshake calava; preso agora por
   * tests/serverinfo-sync.test.ts.
   */
  websiteUrl: "https://uis.sidneybissoli.com",
  /** Uma frase: o que o servidor serve e de qual fonte. */
  description:
    `MCP server for the UNESCO Institute for Statistics (UIS) Data API: search ~${en(CATALOG_SIZE.indicators)} ` +
    "indicators on education, science/R&D, culture and communication and retrieve data by " +
    "country, region and year — every response carries a deterministic provenance and " +
    "attribution block with the full source URL and date of extraction.",
  /**
   * Contato exibido na landing page. A URL raiz do Worker é o que sysadmins upstream
   * veem no User-Agent — precisa resolver para identificação humana + contato.
   */
  contactEmail: "sbissoli76@gmail.com",
  /**
   * Chave do IndexNow. É PÚBLICA por desenho: ela prova posse do domínio por
   * estar servida em `/<chave>.txt`, então versionar aqui não é vazamento.
   */
  indexNowKey: "5c49d5e038a571ca81e4f21fc70bb98a",
  /** Rota do endpoint MCP (Streamable HTTP). */
  mcpRoute: "/mcp",
  /**
   * Instruções do handshake MCP: o que o servidor cobre e quando o cliente NÃO deve
   * usá-lo (critério do diretório Anthropic).
   */
  instructions:
    "Statistics from the UNESCO Institute for Statistics (UIS) via the official Data API: " +
    "education (enrolment, completion, literacy, spending), science/R&D (SDG 9.5), culture " +
    "(SDG 11.4) and communication indicators, by country or region and year. The UIS is worded " +
    "in British statistical English; uis_search_indicators resolves everyday and US wording to it " +
    "(enrollment→enrolment, spending→expenditure, preschool→pre-primary, university→tertiary) and " +
    "reports the translation. Typical flow: " +
    "uis_search_indicators to find an indicator code, uis_list_geo_units for country/region " +
    "codes, then uis_get_data with year filters. `search`/`fetch` implement the ChatGPT Deep " +
    "Research contract over the same catalogue (ids `ind:<code>`) — prefer the uis_* tools when " +
    "they are available. Every value is the one in the UIS data release named in data_vintage; a new " +
    "release can revise past years (new national data, re-estimation), so the same query can return " +
    "different numbers once it becomes the default. A record's magnitude flag says what the value " +
    "shown means (a 0 can be a true zero or 'not applicable'; a blank can be withheld or counted " +
    "elsewhere) and its qualifier flag says how it was obtained (national or UIS estimate) - read " +
    "them before comparing. The UIS publishes no unit field: the unit usually closes the indicator " +
    "name in parentheses (%, number, years), but a parenthesis can also be a parity index (GPIA) or " +
    "an estimate type. Do not use this server for statistics not published by the UIS (e.g. " +
    "labour, health, trade, GDP).",
  /**
   * Hostnames aceitos no header Host. A lista SUBSTITUI os defaults do
   * createMcpHandler (localhost e *.workers.dev) — por isso inclui também o
   * hostname workers.dev e os de dev local, além do domínio próprio.
   */
  extraAllowedHostnames: [
    "uis.sidneybissoli.com",
    "uis-mcp-server.sidneybissoli.workers.dev",
    "localhost",
    "127.0.0.1",
  ] as string[],
} as const;

/**
 * Contexto de proveniência do servidor: namespace reverse-DNS próprio, inglês, UTC.
 *
 * `contractVersion` é a versão do contrato que este servidor EMITE (o padrão da lib é
 * 1.1). Emite a 1.3 desde a 1.7.0 (tempo 2 dela; o schema a aceitava desde 08/10/2026):
 * o `concise` leva `revision` sempre (`current`, com a nota de que uma release nova
 * revisa anos passados) e `notices` quando os registros têm footnote ou flag
 * `magnitude`/`qualifier` (frases legíveis, `noticesFromUisRecords`) — ausente, e não
 * vazio, quando não há. `derived` nunca: o servidor não transforma valores. Da 1.2 segue
 * o `field_sources` nas respostas que fundem sub-fontes (`uis_get_data`: release + dados;
 * `fetch` com amostra: catálogo + release + dados), com o topo = o instante mais antigo.
 * Emite a 2.0 desde a 2.1.0 (04/12/2026, tempo 2; o tempo 1 foi a 2.0.0): a 2.0 só tira o
 * `retrieval` da resposta (concise, detailed e rodapé) — a medição de obtenção é do
 * construtor e vai à telemetria (blob11/double4/double5, `analytics.ts`). O resto da 1.3 fica.
 * Quem mostra a versão ao cliente lê `provenance.contractVersion`, nunca um literal.
 */
export const PROVENANCE_OPTIONS: ProvenanceContextOptions = {
  metaNamespace: "com.sidneybissoli.uis",
  locale: "en",
  timezone: "utc",
  contractVersion: "2.0",
};

/**
 * Rate limit de entrada por cliente (IP), aplicado às rotas não-públicas.
 * Token bucket em memória por isolate: proteção contra abuso acidental/burst, não um
 * limite global exato (recicla com o isolate; instâncias em POPs distintos não somam).
 */
export const RATE_LIMIT = {
  /** Burst máximo por cliente. */
  clientBurst: 20,
  /** Reposição de tokens por segundo por cliente. */
  clientRefillPerSec: 5,
  /** Teto de buckets rastreados por isolate (evicção FIFO ao estourar). */
  maxClientBuckets: 1000,
} as const;

/** Tunáveis do domínio UIS (medições do mini-spike, docs/06 do projeto ilostat). */
export const UIS_LIMITS = {
  /** Teto de indicadores por chamada de uis_get_data. */
  maxIndicatorsPerCall: 25,
  /**
   * Teto de registros devolvidos numa resposta (proteção do contexto do cliente
   * MCP — o upstream aceita até 100k). Acima disso: erro pedagógico com a
   * contagem real; nunca truncar silenciosamente (dado parcial apresentado como
   * completo viola o contrato anti-alucinação). Reavaliar com uso real.
   */
  maxRecordsPerResponse: 5000,
  /**
   * Linhas por página de uis_get_data (padrão e máximo). Medido ao vivo em 03/12/2026: o texto da
   * resposta (o JSON indentado do mcp-provenance) dá ~175 caracteres por linha sem notas e ~310 com
   * `include_footnotes`; 4.685 registros (4 indicadores, todos os países, 2017–2024) eram 870 mil
   * caracteres — 1,45 milhão com notas —, onze a dezoito vezes os ~80 mil que o Claude Code repassa
   * (`LIMITE_RESPOSTA_CARACTERES` do mcp-tool-tests). O modelo recebia uma fração cortada sem aviso.
   * 200 linhas com notas ≈ 62 mil.
   */
  rowsDefault: 100,
  rowsMax: 200,
  /** TTL do cache KV da release corrente (/versions/default — fonte do data_vintage). */
  releaseTtlSeconds: 24 * 3600,
} as const;

/**
 * Texto da LANDING PAGE — a única superfície própria do produto, e por isso a
 * única que responde por ele numa busca. Até 2026-08-31 a página tinha oito
 * linhas de corpo, sem `meta description`, sem og:, sem dado estruturado e sem
 * link para o repositório: não havia o que indexar.
 *
 * `lang` segue o PÚBLICO do produto, não a língua do código. O bloco
 * `emOutroIdioma` não é rodapé de cortesia: é seção com resumo e exemplos
 * próprios, porque é texto indexável.
 */
export const LANDING = {
  lang: "en" as "pt-BR" | "en",
  /**
   * `<title>` e `og:title` da landing: o nome do produto (`SERVER_CONFIG.title`,
   * que não muda) mais o que ele entrega, em 50-60 caracteres. O Bing Webmaster
   * acusou título curto no portfólio em 18/11/2026 ("UNESCO UIS Education Statistics MCP", 35).
   */
  pageTitle: "UNESCO UIS Education Statistics MCP — data for AI agents",
  resumo:
    `MCP server for the UNESCO Institute for Statistics: ~${en(CATALOG_SIZE.indicators)} indicators on ` +
    "education, science, culture and communication, by country, region and year.",
  exemplos: [
    "“What is Brazil’s out-of-school rate for primary education?”",
    "“Compare R&D spending as a share of GDP across South America.”",
    "“Which UIS indicators cover adult literacy?”",
  ] as readonly string[],
  destaques: [
    "The data release is pinned on every query, so the same question gives the same answer tomorrow.",
    "Every response carries a provenance block with the full source URL and the date of extraction.",
    `The indicator catalogue and the ~${CATALOG_SIZE.geoUnits} geo units are served locally — searching costs no upstream call.`,
  ] as readonly string[],
  repoUrl: "https://github.com/SidneyBissoli/uis-mcp-server",
  npmUrl: "https://www.npmjs.com/package/uis-mcp-server",
  docsUrl: "https://github.com/SidneyBissoli/uis-mcp-server/blob/main/README.md",
  emOutroIdioma: {
    lang: "pt-BR" as "pt-BR" | "en",
    resumo:
      "Em português: estatísticas do Instituto de Estatística da UNESCO (UIS) para o seu " +
      "assistente de IA — educação, ciência e P&D, cultura e comunicação, por país, " +
      "região e ano, com release fixada e procedência em toda resposta.",
    exemplos: [
      "“Qual a taxa de crianças fora da escola no ensino fundamental no Brasil?”",
      "“Compare o gasto em P&D como % do PIB na América do Sul.”",
    ] as readonly string[],
  },
} as const;
