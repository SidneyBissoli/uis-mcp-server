/**
 * Catálogo UIS em memória — alternativa ao D1 para o runtime stdio
 * (src/cli.ts), onde não há bindings da Cloudflare.
 *
 * Mesma semântica de busca de src/uis/catalog.ts (D1): termos em AND, cada um
 * um OR das grafias da fonte (src/uis/vocabulary.ts), case-insensitive, sobre
 * nome e código; filtro opcional por tema; ordenação por record_count desc,
 * code asc; paginação por limit/offset com os mesmos tetos (100 indicadores,
 * 500 geo units). Geo units: substring no nome ou id exato, filtro por tipo,
 * ordem por nome.
 *
 * O catálogo é baixado dos endpoints oficiais na primeira busca (lazy) — os
 * MESMOS que scripts/seed-uis-catalog.mjs lê (`/definitions/indicators`,
 * `/definitions/geounits`, `/versions/default`) — e o `retrieved_at` reportado
 * é o instante REAL desse download, o mesmo contrato do seed do D1.
 *
 * Diferença deliberada em relação ao seed: NÃO baixa as definições do UIS Data
 * Browser (~6,7 MB) que dão `framework_id`/`group_id`/`group_name`. Essas
 * colunas ficam null; a URL pública que `fetch` (Deep Research) cita cai para
 * a home do Data Browser (browserViewUrl em src/tools/deep-research.ts) e o
 * índice de `search` fica sem o nome do grupo nas keywords. Deep Research
 * conversa com o servidor hospedado; o runtime local não paga 6,7 MB por
 * sessão por isso.
 */

import { nowIso, UIS_BASE, UisUserError, upstreamHeaders } from "./api.js";
import { translateUpstreamError, upstreamCall } from "./upstream.js";
import {
  UIS_CATALOG_SOURCE_URL,
  UIS_GEOUNITS_SOURCE_URL,
  type UisCatalogListing,
  type UisCatalogRow,
  type UisGeoUnitEntry,
  type UisGeoUnitSearchResult,
  type UisIndicatorEntry,
  type UisIndicatorSearchResult,
  type UisTheme,
} from "./catalog.js";
import { expandQuery, matchesTerm, normalizeName, vocabularyNotes } from "./vocabulary.js";

/** A forma do `/definitions/indicators` que o seed lê (só os campos usados). */
interface RawIndicator {
  indicatorCode: string;
  name: string;
  theme: string;
  lastDataUpdate?: string | null;
  dataAvailability?: {
    totalRecordCount?: number;
    timeLine?: { min?: number; max?: number };
    geoUnits?: { types?: string[] };
  };
}

interface RawGeoUnit {
  id: string;
  name: string;
  type: string;
}

/** O que o loader entrega: as três respostas oficiais, cruas. */
export interface UisCatalogSnapshot {
  indicators: unknown;
  geounits: unknown;
  release: unknown;
}

export interface UisIndicatorMemoryRow extends UisCatalogRow {
  codeLc: string;
  nameLc: string;
}

export interface UisGeoUnitMemoryRow extends UisGeoUnitEntry {
  nameLc: string;
}

/**
 * `lastDataUpdate` vem em DD/MM/YYYY → ISO, como no seed e no cron. Até a 1.10.0 lia MM/DD: medido na
 * fonte em 03/12/2026, 12 indicadores trazem "24/11/2026" (não há mês 24) e a descrição do campo é
 * "November 2026 Data Release" para "12/11/2026" — que a leitura antiga servia como 2026-12-11, uma data
 * no futuro (e "24/11/2026" como "2026-24-11"). Fora de faixa → null, nunca uma data inventada.
 */
export function isoDateFromUis(dmY: string | null | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dmY ?? "");
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const iso = `${yyyy}-${mm}-${dd}`;
  const d = new Date(`${iso}T00:00:00Z`);
  // Date rola 31/02 para março: a ida e volta pela ISO recusa o dia que não existe.
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

const finiteOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Converte a resposta de `/definitions/indicators` nas linhas do catálogo — o mapeamento do seed. */
export function indicatorRowsFromDefinitions(raw: unknown): UisIndicatorMemoryRow[] {
  const list = (Array.isArray(raw) ? raw : []) as RawIndicator[];
  return list
    .filter((ind) => typeof ind?.indicatorCode === "string" && typeof ind.name === "string")
    .map((ind) => {
      const da = ind.dataAvailability ?? {};
      return {
        code: ind.indicatorCode,
        name: ind.name,
        theme: ind.theme,
        last_data_update: isoDateFromUis(ind.lastDataUpdate),
        record_count: finiteOrNull(da.totalRecordCount),
        year_min: finiteOrNull(da.timeLine?.min),
        year_max: finiteOrNull(da.timeLine?.max),
        geo_types: (da.geoUnits?.types ?? []).join(","),
        framework_id: null,
        group_id: null,
        group_name: null,
        codeLc: ind.indicatorCode.toLowerCase(),
        nameLc: normalizeName(ind.name),
      };
    });
}

/** Converte a resposta de `/definitions/geounits` nas linhas de geo units. */
export function geoUnitRowsFromDefinitions(raw: unknown): UisGeoUnitMemoryRow[] {
  const list = (Array.isArray(raw) ? raw : []) as RawGeoUnit[];
  return list
    .filter((g) => typeof g?.id === "string" && typeof g.name === "string")
    .map((g) => ({ id: g.id, name: g.name, type: g.type, nameLc: normalizeName(g.name) }));
}

/** Ordem BINARY do SQLite (`ORDER BY code` / `ORDER BY name`): por code point, não por locale. */
const byCodePoint = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const toEntry = (r: UisIndicatorMemoryRow): UisIndicatorEntry => ({
  code: r.code,
  name: r.name,
  theme: r.theme,
  last_data_update: r.last_data_update,
  record_count: r.record_count,
  year_min: r.year_min,
  year_max: r.year_max,
  geo_types: r.geo_types,
});

const toRow = ({ codeLc: _c, nameLc: _n, ...row }: UisIndicatorMemoryRow): UisCatalogRow => row;

/**
 * Busca com a mesma semântica da consulta SQL do D1 — expansão de vocabulário
 * inclusa. `record_count` nulo ordena por último, como o NULL no DESC do SQLite.
 */
export function searchIndicatorRows(
  rows: UisIndicatorMemoryRow[],
  query: string,
  theme: UisTheme | undefined,
  limit: number,
  offset: number,
): { entries: UisIndicatorEntry[]; total: number; notes: string[] } {
  const expanded = expandQuery(query);
  if (!expanded.length) {
    throw new UisUserError('Empty query: pass one or more search terms (e.g. "literacy rate youth").');
  }
  const matching = rows
    .filter((r) => (!theme || r.theme === theme) && expanded.every((t) => matchesTerm(r.nameLc, t) || matchesTerm(r.codeLc, t)))
    .sort((a, b) => (b.record_count ?? -Infinity) - (a.record_count ?? -Infinity) || byCodePoint(a.code, b.code));
  const lim = Math.max(1, Math.min(limit, 100));
  const off = Math.max(0, Math.floor(offset));
  return {
    entries: matching.slice(off, off + lim).map(toEntry),
    total: matching.length,
    notes: vocabularyNotes(expanded),
  };
}

/** Geo units com a semântica do D1: `name_lc LIKE %s%` OU `id = S`, filtro por tipo, ordem por nome. */
export function searchGeoUnitRows(
  rows: UisGeoUnitMemoryRow[],
  search: string | undefined,
  type: "NATIONAL" | "REGIONAL" | undefined,
  limit: number,
  offset: number,
): { entries: UisGeoUnitEntry[]; total: number } {
  const needle = search ? normalizeName(search).replace(/[%_]/g, "") : null;
  const idExact = search ? search.toUpperCase() : null;
  const matching = rows
    .filter((r) => (!type || r.type === type) && (needle === null || r.nameLc.includes(needle) || r.id === idExact))
    .sort((a, b) => byCodePoint(a.name, b.name));
  const lim = Math.max(1, Math.min(limit, 500));
  const off = Math.max(0, Math.floor(offset));
  return {
    entries: matching.slice(off, off + lim).map(({ id, name, type: t }) => ({ id, name, type: t })),
    total: matching.length,
  };
}

/**
 * As três partes do catálogo, cada uma baixada só quando alguma busca precisa dela. Até a 1.11.0 a
 * primeira busca baixava as três juntas: listar países custava os ~2 MB de `/definitions/indicators`
 * (medido em 03/12/2026: 2.008.271 bytes, contra 39.992 das geo units) — e cada gravação de teste de
 * geo unit carregava o catálogo de indicadores inteiro.
 */
export interface UisCatalogParts {
  indicators(): Promise<unknown>;
  geounits(): Promise<unknown>;
  release(): Promise<unknown>;
}

interface Parte<T> {
  rows: T;
  retrievedAt: string;
}

export class InMemoryUisCatalog {
  private readonly parts: UisCatalogParts;
  private readonly memo = new Map<string, Promise<unknown>>();

  /**
   * `loader` em uma função só (a forma antiga, usada nos testes) continua aceito: as três partes
   * saem do mesmo snapshot, baixado uma vez.
   */
  constructor(loader: (() => Promise<UisCatalogSnapshot>) | UisCatalogParts = defaultParts) {
    if (typeof loader === "function") {
      const snap = (): Promise<UisCatalogSnapshot> => this.lazy("snapshot", loader);
      this.parts = {
        indicators: async () => (await snap()).indicators,
        geounits: async () => (await snap()).geounits,
        release: async () => (await snap()).release,
      };
    } else {
      this.parts = loader;
    }
  }

  /** Uma vez por processo; falha no download não fica presa: a próxima busca tenta de novo. */
  private lazy<T>(chave: string, fn: () => Promise<T>): Promise<T> {
    let p = this.memo.get(chave) as Promise<T> | undefined;
    if (!p) {
      p = fn();
      this.memo.set(chave, p);
      p.catch(() => {
        this.memo.delete(chave);
        // Na forma de uma função só, parte recusada pelo piso descarta o snapshot inteiro: senão a
        // próxima busca reusaria o mesmo download minguado.
        if (chave !== "snapshot") this.memo.delete("snapshot");
      });
    }
    return p;
  }

  private releaseVersion(): Promise<string | null> {
    return this.lazy("release", async () => {
      const version = ((await this.parts.release()) as { version?: unknown } | null)?.version;
      return typeof version === "string" ? version : null;
    });
  }

  // Os mesmos pisos do seed: catálogo minguado é sinal de resposta errada, não de UNESCO com poucos
  // indicadores.
  private indicators(): Promise<Parte<UisIndicatorMemoryRow[]>> {
    return this.lazy("indicators", async () => {
      const rows = indicatorRowsFromDefinitions(await this.parts.indicators());
      if (rows.length < 1000) throw new Error(`catálogo suspeito: só ${rows.length} indicadores`);
      return { rows, retrievedAt: nowIso() };
    });
  }

  private geounits(): Promise<Parte<UisGeoUnitMemoryRow[]>> {
    return this.lazy("geounits", async () => {
      const rows = geoUnitRowsFromDefinitions(await this.parts.geounits());
      if (rows.length < 100) throw new Error(`geo units suspeitos: só ${rows.length}`);
      return { rows, retrievedAt: nowIso() };
    });
  }

  /** Os indicadores e a release, em paralelo — o que as buscas de indicador e o Deep Research leem. */
  private async load(): Promise<{ indicators: UisIndicatorMemoryRow[]; retrievedAt: string; releaseVersion: string | null }> {
    const [ind, releaseVersion] = await Promise.all([this.indicators(), this.releaseVersion()]);
    return { indicators: ind.rows, retrievedAt: ind.retrievedAt, releaseVersion };
  }

  async search(query: string, theme: UisTheme | undefined, limit: number, offset = 0): Promise<UisIndicatorSearchResult> {
    const { indicators, retrievedAt, releaseVersion } = await this.load();
    return {
      ...searchIndicatorRows(indicators, query, theme, limit, offset),
      retrievedAt,
      releaseVersion,
      sourceUrl: UIS_CATALOG_SOURCE_URL,
    };
  }

  /** O catálogo inteiro — o mesmo contrato de `listUisCatalog` sobre o D1. */
  async all(): Promise<UisCatalogListing> {
    const { indicators, retrievedAt, releaseVersion } = await this.load();
    return {
      entries: [...indicators].sort((a, b) => byCodePoint(a.code, b.code)).map(toRow),
      retrievedAt,
      releaseVersion,
      sourceUrl: UIS_CATALOG_SOURCE_URL,
    };
  }

  async geoUnits(
    search: string | undefined,
    type: "NATIONAL" | "REGIONAL" | undefined,
    limit: number,
    offset = 0,
  ): Promise<UisGeoUnitSearchResult> {
    const [geo, releaseVersion] = await Promise.all([this.geounits(), this.releaseVersion()]);
    return {
      ...searchGeoUnitRows(geo.rows, search, type, limit, offset),
      retrievedAt: geo.retrievedAt,
      releaseVersion,
      sourceUrl: UIS_GEOUNITS_SOURCE_URL,
    };
  }
}

/**
 * Uma das três respostas oficiais, pelo coletor da chamada que disparou o
 * download (a primeira busca do stdio): política de rede do servidor e
 * contagem no `retrieval`. A falha era um `Error` genérico que relançava;
 * desde a 1.1.0 é `UisUpstreamError` — isError legível, classe `fonte`.
 */
async function getJson(url: string): Promise<unknown> {
  try {
    return await upstreamCall().json(url, { headers: upstreamHeaders() });
  } catch (e) {
    throw translateUpstreamError(e, `catalogue ${url}`);
  }
}

const defaultParts: UisCatalogParts = {
  indicators: () => getJson(UIS_CATALOG_SOURCE_URL),
  geounits: () => getJson(UIS_GEOUNITS_SOURCE_URL),
  release: () => getJson(`${UIS_BASE}/versions/default`),
};
