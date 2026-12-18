/**
 * Tools UNESCO UIS (prefixo de serviço `uis_`, convenção do mcp-builder):
 *
 *  - uis_search_indicators — catálogo local (D1), os indicadores em 4 temas;
 *  - uis_list_geo_units   — os códigos de país/região (D1);
 *  - uis_get_data         — dados via Data API, release fixada, footnotes.
 *
 * Segregação de licenças (contrato de proveniência, §Segregação): este servidor é
 * exclusivamente UIS/CC BY-SA — a separação do ILOSTAT (CC BY) é estrutural,
 * por servidores distintos.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { UIS_LIMITS } from "../config.js";
import { KEY_INDICATORS_URI } from "../resources.js";
import {
  fetchUisData,
  mensagensDeDica,
  mensagensDeInexistencia,
  UIS_RELEASE_URL,
  UisUserError,
  type UisRecord,
} from "../uis/api.js";
import { searchUisCatalog, searchUisGeoUnits, UIS_THEMES, type UisTheme } from "../uis/catalog.js";
import { CATALOG_SIZE, en } from "../uis/catalog-size.js";
import { provenance, uisDataVintage, uisProvenance } from "../uis/provenance.js";
import type { Env } from "../types.js";
import type { RecordUsage } from "../usage-core.js";
import { withUsage } from "../usage-wrap.js";
import { withToolErrors } from "./errors.js";
import { PROVENANCE_MODE_SCHEMA, provenanceOutputShape } from "./shared.js";

export const UIS_SEARCH_INDICATORS = "uis_search_indicators";
export const UIS_LIST_GEO_UNITS = "uis_list_geo_units";
export const UIS_GET_DATA = "uis_get_data";

/**
 * Página vazia de uma lista que TEM resultados: até a 1.9.0 voltava sem dica (`offset` 500 num
 * total de 15), e o modelo lia como "nada encontrado" (sonda de 03/12/2026).
 */
function paginaAlemDoFim(offset: number, total: number): string {
  return `offset ${offset} is past the last match (${total} in total) — page from offset 0.`;
}

export function uisSearchIndicatorsHandler(env: Env) {
  return withToolErrors(
    async (args: {
      query: string;
      theme?: UisTheme | undefined;
      limit?: number | undefined;
      offset?: number | undefined;
      provenance_mode?: "concise" | "detailed" | undefined;
    }) => {
      const limit = args.limit ?? 20;
      const offset = args.offset ?? 0;
      const result = await searchUisCatalog(env, args.query, args.theme, limit, offset);
      const hasMore = result.total > offset + result.entries.length;
      const data = {
        total_matches: result.total,
        showing: result.entries.length,
        offset,
        indicators: result.entries.map((e) => ({
          code: e.code,
          name: e.name,
          theme: e.theme,
          last_data_update: e.last_data_update,
          records: e.record_count,
          years: e.year_min !== null && e.year_max !== null ? `${e.year_min}-${e.year_max}` : null,
          geo_types: e.geo_types,
        })),
        has_more: hasMore,
        ...(result.notes.length ? { vocabulary_notes: result.notes } : {}),
        ...(hasMore
          ? {
              next_offset: offset + result.entries.length,
              hint: `Showing ${result.entries.length} of ${result.total} matches (largest first) — add terms or a theme filter to narrow, or page with offset.`,
            }
          : {}),
        // Zero resultado sem explicação é beco sem saída: o catálogo é da UNESCO
        // e usa o vocabulário dela. Dizer o que fazer em seguida é parte da resposta.
        ...(result.total === 0
          ? {
              hint:
                "No indicator matches all terms. Try fewer or broader terms (the match is a substring AND over " +
                "the indicator name and code), drop the theme filter, or read the resource " +
                `${KEY_INDICATORS_URI} for verified codes by topic. UIS wording is British and statistical: ` +
                "enrolment (not enrollment), expenditure (not spending), pre-primary (not preschool), tertiary " +
                "(not university/college), completion (not graduation), female/male (not girls/boys). Labour " +
                "statistics are not published by the UIS — use the ILOSTAT sibling server.",
            }
          : {}),
        ...(result.total > 0 && result.entries.length === 0 ? { hint: paginaAlemDoFim(offset, result.total) } : {}),
      };
      const p = uisProvenance({
        dataset: {
          id: "UIS indicator catalogue",
          version: result.releaseVersion,
          name: "UNESCO UIS catalogue of indicators",
        },
        retrievedAt: result.retrievedAt,
        sourceUrl: result.sourceUrl,
        servedFromCache: true,
      });
      const r = provenance.result(data, p, { mode: args.provenance_mode ?? "concise" });
      return { ...r, structuredContent: { ...r.structuredContent, ...data } };
    },
  );
}

export function uisListGeoUnitsHandler(env: Env) {
  return withToolErrors(
    async (args: {
      search?: string | undefined;
      type?: "NATIONAL" | "REGIONAL" | undefined;
      limit?: number | undefined;
      offset?: number | undefined;
      provenance_mode?: "concise" | "detailed" | undefined;
    }) => {
      const limit = args.limit ?? 100;
      const offset = args.offset ?? 0;
      const result = await searchUisGeoUnits(env, args.search, args.type, limit, offset);
      const hasMore = result.total > offset + result.entries.length;
      const data = {
        total_matches: result.total,
        showing: result.entries.length,
        offset,
        geo_units: result.entries.map((g) => ({ id: g.id, name: g.name, type: g.type })),
        has_more: hasMore,
        ...(hasMore
          ? {
              next_offset: offset + result.entries.length,
              hint: `Showing ${result.entries.length} of ${result.total} — use search/type to narrow, or page with offset.`,
            }
          : {}),
        ...(result.total === 0
          ? {
              hint:
                "No geo unit matches. The filter is a substring of the English name (hyphens and case are " +
                'ignored: "guinea bissau") or an exact code (ISO alpha-3 such as "BRA"; ' +
                'regional aggregates have codes like "SDG: World") — try part of the name, or drop the type filter.',
            }
          : {}),
        ...(result.total > 0 && result.entries.length === 0 ? { hint: paginaAlemDoFim(offset, result.total) } : {}),
      };
      const p = uisProvenance({
        dataset: { id: "UIS geo units", version: result.releaseVersion, name: "UNESCO UIS list of geo units" },
        retrievedAt: result.retrievedAt,
        sourceUrl: result.sourceUrl,
        servedFromCache: true,
      });
      const r = provenance.result(data, p, { mode: args.provenance_mode ?? "concise" });
      return { ...r, structuredContent: { ...r.structuredContent, ...data } };
    },
  );
}

/**
 * Frases legíveis das flags de cada registro, na ordem dos enums `Magnitude` e
 * `Qualifier` da OpenAPI da UIS Data API (`/api/public/openapi/schema.json`), de
 * onde vem o sentido de cada código. `magnitude` diz a NATUREZA do valor (o que o
 * número exibido significa: 0 verdadeiro, 0 de "não se aplica", em branco…);
 * `qualifier` diz como o valor foi OBTIDO (estimativa nacional ou da UIS).
 * `one`/`many` completam "1 value …" / "N values …".
 */
const UIS_FLAG_PHRASES: Record<"magnitude" | "qualifier", Record<string, { one: string; many: string }>> = {
  magnitude: {
    NIL: { one: "is nil (true zero)", many: "are nil (true zero)" },
    NA: {
      one: "is not applicable to the reporting country (shown as 0)",
      many: "are not applicable to the reporting country (shown as 0)",
    },
    SUPP: { one: "is withheld at the country's request (blank)", many: "are withheld at the country's request (blank)" },
    LOWREL: { one: "is of low reliability", many: "are of low reliability" },
    INCLUDED: { one: "is blank, counted within another figure", many: "are blank, counted within another figure" },
    INCLUDES: { one: "also includes data of another category", many: "also include data of another category" },
  },
  qualifier: {
    NAT_EST: { one: "is a national estimate", many: "are national estimates" },
    UIS_EST: { one: "is a UIS estimate", many: "are UIS estimates" },
  },
};

function flagNotice(field: "magnitude" | "qualifier", code: string, n: number): string {
  const phrase = UIS_FLAG_PHRASES[field][code];
  const values = n === 1 ? "1 value" : `${n} values`;
  if (phrase) return `${values} ${n === 1 ? phrase.one : phrase.many}`;
  // Código fora do enum publicado: rótulo cru, sem inventar sentido.
  const label = field === "magnitude" ? "Magnitude" : "Qualifier";
  return `${label} ${code} (code not documented by UIS): ${values}`;
}

/**
 * Avisos da origem, com contagem: tipos/subtipos de footnote (o texto integral de
 * cada footnote permanece na linha correspondente) e as flags `magnitude`/`qualifier`
 * em frase legível. São avisos do DADO — dizem o que o número significa ou como foi
 * obtido —, por isso sobem ao `notices` do bloco (contrato 1.3).
 */
export function noticesFromUisRecords(records: UisRecord[]): string[] {
  const footnotes = new Map<string, number>();
  const flags: Record<"magnitude" | "qualifier", Map<string, number>> = { magnitude: new Map(), qualifier: new Map() };
  for (const r of records) {
    for (const f of r.footnotes ?? []) {
      const label = `${f.type ?? "Footnote"}${f.subtype ? ` (${f.subtype})` : ""}`;
      footnotes.set(label, (footnotes.get(label) ?? 0) + 1);
    }
    if (r.magnitude) flags.magnitude.set(r.magnitude, (flags.magnitude.get(r.magnitude) ?? 0) + 1);
    if (r.qualifier) flags.qualifier.set(r.qualifier, (flags.qualifier.get(r.qualifier) ?? 0) + 1);
  }
  const out = [...footnotes.entries()].map(([label, n]) => `${label}: ${n} record(s)`).sort();
  for (const field of ["magnitude", "qualifier"] as const) {
    // Ordem do enum da fonte; códigos não documentados depois, em ordem alfabética.
    const known = Object.keys(UIS_FLAG_PHRASES[field]);
    const codes = [...flags[field].keys()].sort((a, b) => {
      const ia = known.indexOf(a);
      const ib = known.indexOf(b);
      return (ia < 0 ? known.length : ia) - (ib < 0 ? known.length : ib) || a.localeCompare(b);
    });
    for (const code of codes) out.push(flagNotice(field, code, flags[field].get(code)!));
  }
  return out;
}

export function uisGetDataHandler(env: Env) {
  return withToolErrors(
    async (args: {
      indicators: string[];
      geo_units?: string[] | undefined;
      start_year?: number | undefined;
      end_year?: number | undefined;
      include_footnotes?: boolean | undefined;
      limit?: number | undefined;
      offset?: number | undefined;
      provenance_mode?: "concise" | "detailed" | undefined;
    }) => {
      if (args.indicators.length > UIS_LIMITS.maxIndicatorsPerCall) {
        throw new UisUserError(
          `Too many indicators (${args.indicators.length}) — maximum ${UIS_LIMITS.maxIndicatorsPerCall} per call. ` +
            "Split the indicators into batches.",
        );
      }
      // Intervalo invertido não é "sem dados": até a 1.9.0 ia à UIS, voltava vazio e a dica mandava
      // conferir os códigos, que estavam certos (sonda de 03/12/2026).
      if (args.start_year !== undefined && args.end_year !== undefined && args.start_year > args.end_year) {
        throw new UisUserError(
          `Invalid year range: start_year (${args.start_year}) is after end_year (${args.end_year}) — swap them, or pass only one ` +
            "to leave the other end open.",
        );
      }
      const { records, hints, retrievedAt, sourceUrl, release, releaseRetrievedAt, releaseServedFromCache } = await fetchUisData(env, {
        indicators: args.indicators,
        geoUnits: args.geo_units,
        start: args.start_year,
        end: args.end_year,
        footnotes: args.include_footnotes,
      });
      const dicasDaFonte = mensagensDeDica(hints);
      const inexistentes = mensagensDeInexistencia(hints);
      if (records.length > UIS_LIMITS.maxRecordsPerResponse) {
        // Nunca truncar silenciosamente: dado parcial apresentado como completo
        // viola o contrato anti-alucinação. Erro pedagógico com a contagem real.
        throw new UisUserError(
          `The query matched ${records.length} records — more than the ${UIS_LIMITS.maxRecordsPerResponse} ` +
            "this tool returns per call. Narrow it: specific geo_units, a shorter start_year/end_year " +
            "range, or fewer indicators.",
        );
      }

      // Código que EXISTE e não trouxe linha nenhuma, quando outros trouxeram. Até a 1.9.0 sumia
      // calado: BRA + ARG em 2018–2024 devolvia só o Brasil (a UIS tem CR.1 da Argentina só em 2010),
      // e o resultado passava por completo (sonda de 03/12/2026). Os inexistentes já têm aviso próprio.
      const citadoComoInexistente = (code: string): boolean => inexistentes.some((m) => m.endsWith(`, ${code}`));
      const semLinhas = [
        ...(args.geo_units ?? [])
          .filter((g) => !records.some((r) => r.geoUnit === g) && !citadoComoInexistente(g))
          .map((g) => `No records for geo unit ${g} in this selection — it exists, but the UIS publishes no value for these indicators and years.`),
        ...args.indicators
          .filter((i) => !records.some((r) => r.indicatorId === i) && !citadoComoInexistente(i))
          .map((i) => `No records for indicator ${i} in this selection — it exists, but the UIS publishes no value for these geo units and years.`),
      ];

      // Ordem estável (indicador na ordem pedida, geo unit, ano) — paginar exige que a página 2 seja a
      // continuação da 1 em toda chamada; a ordem da UIS não é contrato.
      const ordemDoIndicador = new Map(args.indicators.map((c, i) => [c, i]));
      const ordenados = [...records].sort(
        (a, b) =>
          (ordemDoIndicador.get(a.indicatorId) ?? 1e9) - (ordemDoIndicador.get(b.indicatorId) ?? 1e9) ||
          a.indicatorId.localeCompare(b.indicatorId) ||
          a.geoUnit.localeCompare(b.geoUnit) ||
          a.year - b.year,
      );
      const limit = args.limit ?? UIS_LIMITS.rowsDefault;
      const offset = args.offset ?? 0;
      const pagina = ordenados.slice(offset, offset + limit);
      const total = ordenados.length;
      const temMais = offset + pagina.length < total;

      const rows = pagina.map((r) => ({
        indicator: r.indicatorId,
        geo_unit: r.geoUnit,
        year: r.year,
        value: r.value,
        // Sempre presentes: `null` é a informação de que a UIS não publicou a marca
        // neste registro. Omitir a chave (até a 1.7.0) deixava o cliente sem saber
        // se o campo existe — ROADMAP, achados de 29/09/2026.
        magnitude: r.magnitude ?? null,
        qualifier: r.qualifier ?? null,
        ...(r.footnotes?.length ? { footnotes: r.footnotes } : {}),
      }));

      const data = {
        columns: ["indicator", "geo_unit", "year", "value"],
        total_rows: total,
        rows_count: rows.length,
        offset,
        has_more: temMais,
        ...(temMais ? { next_offset: offset + rows.length } : {}),
        rows,
        // A dica é da FONTE quando a fonte tem uma. Até 24/09/2026 saía sempre a
        // mesma frase genérica, e para código inexistente ela dizia o oposto do
        // que a UIS respondera. Quando o código não existe a chamada nem chega
        // aqui — `fetchUisData` lança —, então o que sobra é ausência de
        // cobertura, e a dica da fonte (HINT::004) ainda traz o intervalo
        // disponível do indicador, que a nossa nunca teve.
        ...(total > 0 && rows.length === 0 ? { hint: paginaAlemDoFim(offset, total) } : {}),
        ...(temMais
          ? {
              hint:
                `Showing ${rows.length} of ${total} records — page with offset (next_offset), or narrow the ` +
                "selection: specific geo_units, a shorter start_year/end_year range, or fewer indicators.",
            }
          : {}),
        ...(total === 0
          ? {
              hint:
                dicasDaFonte.length > 0
                  ? `${dicasDaFonte.join(" ")} (reported by the UIS API)`
                  : "No records for this selection. Check the indicator codes with uis_search_indicators " +
                    "and the geo unit codes with uis_list_geo_units — many indicators do not cover all " +
                    "countries or years.",
            }
          : {}),
        // Caso MISTO: parte dos códigos pedidos não existe, e o resto devolveu
        // dado. Sem esta ressalva o resultado parcial passa por completo.
        ...(rows.length > 0 && (inexistentes.length > 0 || semLinhas.length > 0)
          ? {
              warnings: [
                ...inexistentes.map(
                  (m) => `${m} (reported by the UIS API — the rows below cover only the codes that exist)`,
                ),
                ...semLinhas,
              ],
            }
          : {}),
      };

      const dimensionKey: Record<string, string> = {
        indicator: args.indicators.join(","),
        ...(args.geo_units?.length ? { geoUnit: args.geo_units.join(",") } : {}),
        ...(args.start_year !== undefined || args.end_year !== undefined
          ? { year: `${args.start_year ?? ""}-${args.end_year ?? ""}` }
          : {}),
      };
      const vintage = uisDataVintage(release);
      // Duas partes, dois endpoints, dois instantes: a release (quase sempre do KV,
      // até 24 h) dá `data_vintage`/`dataset.version`; os dados vêm agora. O topo é
      // o mais antigo e o `field_sources` diz qual é qual (contrato §3).
      const p = uisProvenance({
        dataset: { id: args.indicators.join(","), version: release.version, name: null },
        dimensionKey,
        dataVintage: vintage,
        retrievedAt,
        sourceUrl,
        notices: noticesFromUisRecords(pagina),
        parts: [
          {
            fields: ["data_vintage", "dataset.version"],
            sourceUrl: UIS_RELEASE_URL,
            dataVintage: vintage,
            retrievedAt: releaseRetrievedAt,
            servedFromCache: releaseServedFromCache,
          },
          {
            fields: ["rows", "rows_count"],
            sourceUrl,
            datasetId: args.indicators.join(","),
            dataVintage: vintage,
            retrievedAt,
            servedFromCache: false,
          },
        ],
      });
      const r = provenance.result(data, p, { mode: args.provenance_mode ?? "concise" });
      return { ...r, structuredContent: { ...r.structuredContent, ...data } };
    },
  );
}

export function registerUisTools(server: McpServer, env: Env, record: RecordUsage): void {
  server.registerTool(
    UIS_SEARCH_INDICATORS,
    {
      title: "Search UNESCO UIS indicators",
      description:
        `Search the UNESCO Institute for Statistics catalogue of ~${en(CATALOG_SIZE.indicators)} indicators — education, ` +
        "science/R&D, culture and communication — by keywords in the name or code, optionally " +
        "filtered by theme. All terms must match (AND, case-insensitive), so start with 2–3 words " +
        "and drop terms if you get 0 results. Everyday and US wording is resolved to the UIS's own " +
        "(enrollment→enrolment, spending→expenditure, preschool→pre-primary, university→tertiary, " +
        "graduation→completion, girls/boys→female/male); when that happens the response says so " +
        "in vocabulary_notes. Returns indicator codes to use with uis_get_data, plus each " +
        "indicator's data availability (years, record count). Searches the catalogue only — it " +
        "does not return statistical values (use uis_get_data). General " +
        "labour-market statistics are not covered.",
      inputSchema: z.object({
        query: z.string().min(1).describe('Keywords, matched against indicator name and code, AND between terms (e.g. "literacy rate youth")'),
        theme: z
          .enum(UIS_THEMES)
          .optional()
          .describe("Restrict to one UIS theme"),
        limit: z.number().int().min(1).max(100).optional().describe("Maximum results (default 20)"),
        offset: z.number().int().min(0).optional().describe("Results to skip, for pagination (default 0)"),
        provenance_mode: PROVENANCE_MODE_SCHEMA,
      }).strict(),
      outputSchema: z.looseObject({
        total_matches: z.number().describe("Indicators matching all terms, across every page"),
        showing: z.number().describe("Indicators returned in this page"),
        offset: z.number().describe("Results skipped before this page"),
        has_more: z.boolean().describe("True when more matches remain after this page"),
        next_offset: z.number().optional().describe("Offset for the next page; present only when has_more is true"),
        vocabulary_notes: z
          .array(z.string())
          .optional()
          .describe("Translations applied from everyday or US wording to UIS terms (e.g. enrollment → enrolment)"),
        hint: z.string().optional().describe("What to do next: how to narrow or page, or why nothing matched"),
        indicators: z.array(
          z.object({
            code: z.string(),
            name: z.string(),
            theme: z.string(),
            last_data_update: z.string().nullable(),
            records: z.number().nullable(),
            years: z.string().nullable(),
            geo_types: z.string().nullable(),
          }),
        ).describe("Matching indicators, largest record count first; use code with uis_get_data"),
        ...provenanceOutputShape(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    withUsage(UIS_SEARCH_INDICATORS, record, uisSearchIndicatorsHandler(env)),
  );

  server.registerTool(
    UIS_LIST_GEO_UNITS,
    {
      title: "List UNESCO UIS geo units",
      description:
        `Valid geographic codes for uis_get_data: ~${CATALOG_SIZE.geoUnits} geo units — countries (NATIONAL, ISO ` +
        "alpha-3 codes like BRA) and regional aggregates (REGIONAL). Filter by name/code and " +
        "type. Does not return statistical values; these codes apply only to uis_get_data, not " +
        "to other statistical servers.",
      inputSchema: z.object({
        search: z.string().min(1).optional().describe('Case-insensitive filter on name, or exact code (e.g. "BRA")'),
        type: z.enum(["NATIONAL", "REGIONAL"]).optional().describe("Only countries (NATIONAL) or only regional aggregates"),
        limit: z.number().int().min(1).max(500).optional().describe("Maximum results (default 100)"),
        offset: z.number().int().min(0).optional().describe("Results to skip, for pagination (default 0)"),
        provenance_mode: PROVENANCE_MODE_SCHEMA,
      }).strict(),
      outputSchema: z.looseObject({
        total_matches: z.number().describe("Geo units matching the filters, across every page"),
        showing: z.number().describe("Geo units returned in this page"),
        offset: z.number().describe("Results skipped before this page"),
        has_more: z.boolean().describe("True when more matches remain after this page"),
        next_offset: z.number().optional().describe("Offset for the next page; present only when has_more is true"),
        geo_units: z
          .array(z.object({ id: z.string(), name: z.string(), type: z.string() }))
          .describe("Geo units: id is the code for uis_get_data, type is NATIONAL or REGIONAL"),
        ...provenanceOutputShape(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    withUsage(UIS_LIST_GEO_UNITS, record, uisListGeoUnitsHandler(env)),
  );

  server.registerTool(
    UIS_GET_DATA,
    {
      title: "Get UNESCO UIS data",
      description:
        "Statistical records from the UNESCO Institute for Statistics Data API, filtered by " +
        "indicator codes (from uis_search_indicators, up to 25), geo unit codes (from " +
        "uis_list_geo_units) and year range. Set include_footnotes for per-record source notes. " +
        "Returns raw UIS records only — it does not aggregate, convert or otherwise transform " +
        "values. General labour-market statistics are not covered. " +
        `Returns at most ${UIS_LIMITS.rowsMax} records per call (default ${UIS_LIMITS.rowsDefault}), ordered by ` +
        "indicator, geo unit and year: page with offset (total_rows, has_more, next_offset). Selections above " +
        `${UIS_LIMITS.maxRecordsPerResponse.toLocaleString("en-US")} records are rejected with the count — narrow by geo unit or years. A code that does not ` +
        "exist is an error carrying the UIS API's own wording, never an empty result: zero rows " +
        "means the codes are real and the selection has no data, and the hint then relays what " +
        "the UIS reported (including the indicator's available year range). When only SOME of the " +
        "requested codes exist, the matching rows are returned with `warnings` naming the rest. Values are " +
        "those of the release named in data_vintage: a new UIS release can revise past years. On a " +
        "record, `magnitude` says what the value shown means (e.g. NA = not applicable, shown as 0; " +
        "SUPP = withheld, blank) and `qualifier` says how it was obtained (national or UIS estimate); " +
        "the provenance notices count them in plain words; both are null when the UIS publishes no flag. " +
        "The UIS publishes no unit field: the unit usually closes the indicator name in parentheses " +
        "(\"(%)\", \"(number)\", \"(years)\"), but not always — a parenthesis can also name a parity " +
        "index (GPIA), an estimate type or an education level, and some names have none.",
      inputSchema: z.object({
        indicators: z
          .array(z.string().min(1))
          .min(1)
          .max(UIS_LIMITS.maxIndicatorsPerCall)
          .describe('Indicator codes from uis_search_indicators (e.g. ["CR.1"])'),
        geo_units: z
          .array(z.string().min(1))
          .min(1)
          .optional()
          .describe('Geo unit codes from uis_list_geo_units (e.g. ["BRA","ARG"]); omit for all'),
        start_year: z.number().int().min(1900).max(2100).optional().describe("First year, e.g. 2015"),
        end_year: z.number().int().min(1900).max(2100).optional().describe("Last year, e.g. 2024"),
        include_footnotes: z.boolean().optional().describe("Include per-record footnotes (source notes); default false"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(UIS_LIMITS.rowsMax)
          .optional()
          .describe(`Maximum records returned (default ${UIS_LIMITS.rowsDefault}, max ${UIS_LIMITS.rowsMax}); total_rows says how many the selection has`),
        offset: z.number().int().min(0).optional().describe("Records to skip, for pagination (default 0)"),
        provenance_mode: PROVENANCE_MODE_SCHEMA,
      }).strict(),
      outputSchema: z.looseObject({
        columns: z.array(z.string()).describe("Core fields of each row, in reading order"),
        total_rows: z.number().describe("Records in the whole selection, before paging"),
        rows_count: z.number().describe("Records returned in this page"),
        offset: z.number().describe("Records skipped before this page"),
        has_more: z.boolean().describe("True when more records remain after this page"),
        next_offset: z.number().optional().describe("Offset for the next page; present only when has_more is true"),
        rows: z.array(
          z.looseObject({
            indicator: z.string(),
            geo_unit: z.string(),
            year: z.number(),
            value: z.number().nullable(),
            magnitude: z.string().nullable(),
            qualifier: z.string().nullable(),
          }),
        ).describe("Raw UIS records, one per indicator, geo unit and year; value is untransformed"),
        ...provenanceOutputShape(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    withUsage(UIS_GET_DATA, record, uisGetDataHandler(env)),
  );
}
