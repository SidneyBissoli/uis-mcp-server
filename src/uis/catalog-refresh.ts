/**
 * Renovação do catálogo D1 pelo próprio Worker (cron semanal, `scheduled` em `src/index.ts`).
 *
 * Por que existe (sonda de 03/12/2026): o D1 só mudava quando alguém rodava
 * `scripts/seed-uis-catalog.mjs` à mão, e a última vez fora em 03/09/2026 (release 20260507). Em
 * 03/12 a UIS publicava 5.302 indicadores e 467 geo units; o catálogo servido tinha ~5.060 e 462 —
 * ~240 indicadores que `uis_get_data` lê normalmente eram invisíveis a `uis_search_indicators` e a
 * `search`, e ninguém olhava. O ilo tinha o mesmo defeito (cron desde 02/12); a segurança da troca
 * (guarda de tamanho, uma transação só) mora no `@sbissoli/mcp-catalog`.
 *
 * As mesmas quatro idas do seed: indicadores, geo units, release e as definições do Data Browser
 * (~6,7 MB; dão o `framework_id`, sem o qual a URL pública do indicador quebra). O `name_lc` sai
 * normalizado (`normalizeName`), como a consulta compara desde a 1.10.0.
 */

import { comandosDeSubstituicao, renovarCatalogo, type BancoD1, type RelatorioDaRenovacao } from "@sbissoli/mcp-catalog";
import { UIS_BASE, nowIso, upstreamHeaders } from "./api.js";
import { UIS_CATALOG_SOURCE_URL, UIS_GEOUNITS_SOURCE_URL } from "./catalog.js";
import { geoUnitRowsFromDefinitions, indicatorRowsFromDefinitions } from "./catalog-memory.js";
import { translateUpstreamError, upstreamCall } from "./upstream.js";

const BROWSER = "https://api.uis.unesco.org/api/data-browser";

/** Pisos absolutos (os do seed): a UIS publica ~5.300 indicadores e ~470 geo units. */
export const MINIMO_INDICADORES = 1000;
export const MINIMO_GEO_UNITS = 100;
export const MINIMO_GRUPOS_DO_BROWSER = 100;

const COLUNAS_INDICADORES = [
  "code", "name", "code_lc", "name_lc", "theme", "last_data_update", "record_count",
  "year_min", "year_max", "geo_types", "framework_id", "group_id", "group_name",
] as const;
const COLUNAS_GEO = ["id", "name", "name_lc", "type"] as const;

/** As respostas oficiais cruas que a renovação lê. */
export interface RespostasDoCatalogo {
  indicators: unknown;
  geounits: unknown;
  release: unknown;
  browserVersion: string;
  definitions: unknown;
}

interface Grupo {
  id?: string;
  name?: string;
  frameworkTags?: { frameworkId?: string }[];
  mainIndicators?: IndicadorDoBrowser[];
}
interface IndicadorDoBrowser {
  id?: string;
  frameworkTags?: { frameworkId?: string }[];
  subIndicators?: IndicadorDoBrowser[];
}

/**
 * code → framework e grupo do Data Browser: grupos → mainIndicators → subIndicators (as tags moram no
 * indicador; o grupo é o fallback). O primeiro visto vence — todo indicador tem um framework só
 * (medição de 03/09/2026). Mesma regra do seed.
 */
export function infoDoBrowser(definitions: unknown): Map<string, { framework: string | null; groupId: string | null; groupName: string | null }> {
  const out = new Map<string, { framework: string | null; groupId: string | null; groupName: string | null }>();
  for (const group of (Array.isArray(definitions) ? definitions : []) as Grupo[]) {
    const walk = (ind: IndicadorDoBrowser): void => {
      const tags = ind.frameworkTags ?? group.frameworkTags ?? [];
      if (typeof ind.id === "string" && !out.has(ind.id)) {
        out.set(ind.id, { framework: tags[0]?.frameworkId ?? null, groupId: group.id ?? null, groupName: group.name ?? null });
      }
      for (const sub of ind.subIndicators ?? []) walk(sub);
    };
    for (const main of group.mainIndicators ?? []) walk(main);
  }
  return out;
}

/** As linhas das duas tabelas e os metadados, prontas para `comandosDeSubstituicao`. Pura. */
export function linhasDoCatalogo(r: RespostasDoCatalogo, retrievedAt: string) {
  const grupos = Array.isArray(r.definitions) ? r.definitions.length : 0;
  if (grupos < MINIMO_GRUPOS_DO_BROWSER) {
    // Sem as definições, todo `framework_id` vira NULL e a URL pública de todo indicador quebra —
    // pior que o catálogo velho. Recusa antes da troca.
    throw new Error(`definições do Data Browser suspeitas: só ${grupos} grupos; catálogo mantido`);
  }
  const browser = infoDoBrowser(r.definitions);
  const vistos = new Set<string>();
  // Código repetido quebraria a PRIMARY KEY no meio da transação; o primeiro vence.
  const indicadores = indicatorRowsFromDefinitions(r.indicators)
    .filter((i) => !vistos.has(i.code) && vistos.add(i.code))
    .map((i) => {
      const b = browser.get(i.code);
      return [
        i.code, i.name, i.codeLc, i.nameLc, i.theme, i.last_data_update, i.record_count,
        i.year_min, i.year_max, i.geo_types, b?.framework ?? null, b?.groupId ?? null, b?.groupName ?? null,
      ];
    });
  const geoVistos = new Set<string>();
  const geo = geoUnitRowsFromDefinitions(r.geounits)
    .filter((g) => !geoVistos.has(g.id) && geoVistos.add(g.id))
    .map((g) => [g.id, g.name, g.nameLc, g.type]);
  const release = (r.release ?? {}) as { version?: unknown; publicationDate?: unknown };
  const meta: [string, string][] = [
    ["retrieved_at", retrievedAt],
    ...(typeof release.version === "string" ? [["release_version", release.version] as [string, string]] : []),
    ...(typeof release.publicationDate === "string"
      ? [["release_publication_date", release.publicationDate] as [string, string]]
      : []),
    ["indicator_count", String(indicadores.length)],
    ["geounit_count", String(geo.length)],
    ["browser_version", r.browserVersion],
  ];
  const semFramework = indicadores.filter((l) => l[10] === null).length;
  return { indicadores, geo, meta, semFramework };
}

/** Os comandos da troca: esquema (o do seed), e as três tabelas substituídas. */
export function comandosDaTroca(db: BancoD1, l: ReturnType<typeof linhasDoCatalogo>) {
  return [
    db.prepare(
      "CREATE TABLE IF NOT EXISTS uis_indicators (code TEXT PRIMARY KEY, name TEXT NOT NULL, code_lc TEXT NOT NULL, " +
        "name_lc TEXT NOT NULL, theme TEXT NOT NULL, last_data_update TEXT, record_count INTEGER, year_min INTEGER, " +
        "year_max INTEGER, geo_types TEXT, framework_id TEXT, group_id TEXT, group_name TEXT)",
    ),
    db.prepare("CREATE TABLE IF NOT EXISTS uis_geounits (id TEXT PRIMARY KEY, name TEXT NOT NULL, name_lc TEXT NOT NULL, type TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS uis_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)"),
    ...comandosDeSubstituicao(db, "uis_indicators", COLUNAS_INDICADORES, l.indicadores),
    ...comandosDeSubstituicao(db, "uis_geounits", COLUNAS_GEO, l.geo),
    ...comandosDeSubstituicao(db, "uis_meta", ["key", "value"], l.meta),
  ];
}

async function getJson(url: string): Promise<unknown> {
  try {
    return await upstreamCall().json(url, { headers: upstreamHeaders() });
  } catch (e) {
    throw translateUpstreamError(e, `catalogue refresh ${url}`);
  }
}

/** Baixa as quatro respostas oficiais (as mesmas do seed). */
export async function baixarRespostas(): Promise<RespostasDoCatalogo> {
  const [indicators, geounits, release, browserRelease] = await Promise.all([
    getJson(UIS_CATALOG_SOURCE_URL),
    getJson(UIS_GEOUNITS_SOURCE_URL),
    getJson(`${UIS_BASE}/versions/default`),
    getJson(`${BROWSER}/versions/default`),
  ]);
  const browserVersion = (browserRelease as { version?: unknown } | null)?.version;
  if (typeof browserVersion !== "string") throw new Error("Data Browser sem versão em /versions/default; catálogo mantido");
  const definitions = await getJson(`${BROWSER}/resources/${browserVersion}/indicators/indicator-definitions-en.json`);
  return { indicators, geounits, release, browserVersion, definitions };
}

export interface ResultadoDaRenovacao extends RelatorioDaRenovacao {
  retrievedAt: string;
  semFramework: number;
}

/** Renova o catálogo do D1; lança (e o D1 fica como estava) se a fonte mandou algo suspeito. */
export async function refreshCatalog(db: BancoD1, baixar: () => Promise<RespostasDoCatalogo> = baixarRespostas): Promise<ResultadoDaRenovacao> {
  const respostas = await baixar();
  const retrievedAt = nowIso();
  const linhas = linhasDoCatalogo(respostas, retrievedAt);
  const r = await renovarCatalogo(db, {
    partes: [
      { tabela: "uis_indicators", novas: linhas.indicadores.length, minimo: MINIMO_INDICADORES },
      { tabela: "uis_geounits", novas: linhas.geo.length, minimo: MINIMO_GEO_UNITS },
    ],
    comandos: () => comandosDaTroca(db, linhas),
  });
  return { ...r, retrievedAt, semFramework: linhas.semFramework };
}
