import { afterEach, describe, expect, it, vi } from "vitest";
import { uisGetDataHandler, uisListGeoUnitsHandler, uisSearchIndicatorsHandler, noticesFromUisRecords } from "../src/tools/uis.js";
import type { Env } from "../src/types.js";

/** D1 fake mínimo: roteia pelos trechos de SQL usados por src/uis/catalog.ts. */
function fakeDb(opts: { rows: unknown[]; total: number; retrievedAt: string | null; release?: string }): D1Database {
  const db = {
    prepare(sql: string) {
      const stmt = {
        bind: (..._params: unknown[]) => stmt,
        async first() {
          if (sql.includes("COUNT(*)")) return { n: opts.total };
          return null;
        },
        async all() {
          if (sql.includes("uis_meta")) {
            const results = [];
            if (opts.retrievedAt !== null) {
              results.push({ key: "retrieved_at", value: opts.retrievedAt });
              if (opts.release) results.push({ key: "release_version", value: opts.release });
            }
            return { results };
          }
          return { results: opts.rows };
        },
      };
      return stmt;
    },
  };
  return db as unknown as D1Database;
}

const INDICATOR_ROW = {
  code: "CR.1",
  name: "Completion rate, primary education, both sexes (%)",
  theme: "EDUCATION",
  last_data_update: "2026-02-09",
  record_count: 3000,
  year_min: 2000,
  year_max: 2024,
  geo_types: "NATIONAL,REGIONAL",
};

describe("uisSearchIndicatorsHandler", () => {
  it("retorna indicadores + proveniência UIS segregada (CC BY-SA, served_from_cache)", async () => {
    const env: Env = {
      CATALOG_DB: fakeDb({ rows: [INDICATOR_ROW], total: 1, retrievedAt: "2026-08-07T18:00:00Z", release: "20260507-91260335" }),
    };
    const r = (await uisSearchIndicatorsHandler(env)({
      query: "completion rate",
      provenance_mode: "detailed",
    })) as { structuredContent: Record<string, unknown> };

    const sc = r.structuredContent;
    expect(sc.total_matches).toBe(1);
    expect((sc.indicators as Array<Record<string, unknown>>)[0]).toMatchObject({
      code: "CR.1",
      theme: "EDUCATION",
      years: "2000-2024",
    });
    const p = sc.provenance as Record<string, Record<string, unknown>> & Record<string, unknown>;
    expect(p.served_from_cache).toBe(true);
    expect(p.retrieved_at).toBe("2026-08-07T18:00:00Z");
    expect((p.license as Record<string, unknown>).id).toBe("CC-BY-SA-4.0");
    // Atribuição UIS obrigatória: URL completa + data de extração (docs/02).
    expect(String(p.citation)).toBe(
      "Source: UNESCO Institute for Statistics (UIS), " +
        "https://api.uis.unesco.org/api/public/definitions/indicators, date of extraction 2026-08-07.",
    );
  });

  it("query vazia → erro pedagógico", async () => {
    const env: Env = { CATALOG_DB: fakeDb({ rows: [], total: 0, retrievedAt: "x" }) };
    const r = (await uisSearchIndicatorsHandler(env)({ query: "  " })) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("Empty query");
  });

  it("catálogo sem seed → erro de servidor (lança, não isError)", async () => {
    const env: Env = { CATALOG_DB: fakeDb({ rows: [INDICATOR_ROW], total: 1, retrievedAt: null }) };
    await expect(uisSearchIndicatorsHandler(env)({ query: "literacy" })).rejects.toThrow(/seed/);
  });
});

describe("uisListGeoUnitsHandler", () => {
  it("lista geo units com proveniência do catálogo", async () => {
    const env: Env = {
      CATALOG_DB: fakeDb({
        rows: [{ id: "BRA", name: "Brazil", type: "NATIONAL" }],
        total: 1,
        retrievedAt: "2026-08-07T18:00:00Z",
      }),
    };
    const r = (await uisListGeoUnitsHandler(env)({ search: "brazil" })) as {
      structuredContent: Record<string, unknown>;
    };
    const sc = r.structuredContent;
    expect((sc.geo_units as unknown[])[0]).toEqual({ id: "BRA", name: "Brazil", type: "NATIONAL" });
    const p = sc.provenance as Record<string, unknown>;
    expect(p.source_url).toBe("https://api.uis.unesco.org/api/public/definitions/geounits");
  });
});

const RELEASE_BODY = {
  version: "20260507-91260335",
  publicationDate: "2026-05-08T16:58:36.233Z",
  themeDataStatus: [{ theme: "EDUCATION", lastUpdate: "02/09/2026", description: "February 2026 Data Release" }],
};

function mockUisFetch(dataBody: unknown, dataStatus = 200) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/versions/default")) {
      return new Response(JSON.stringify(RELEASE_BODY), { status: 200 });
    }
    return new Response(JSON.stringify(dataBody), { status: dataStatus });
  });
}

describe("uisGetDataHandler", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retorna registros com release fixada na URL e proveniência CC BY-SA", async () => {
    const fetchMock = mockUisFetch({
      records: [
        {
          indicatorId: "CR.1",
          geoUnit: "BRA",
          year: 2024,
          value: 97.6,
          magnitude: null,
          qualifier: null,
          footnotes: [{ type: "Source", subtype: "Data sources", value: "PNAD-C 2024" }],
        },
      ],
    });
    vi.stubGlobal("fetch", fetchMock);

    const r = (await uisGetDataHandler({} as Env)({
      indicators: ["CR.1"],
      geo_units: ["BRA"],
      start_year: 2020,
      end_year: 2024,
      include_footnotes: true,
      provenance_mode: "detailed",
    })) as { structuredContent: Record<string, unknown> };

    const sc = r.structuredContent;
    expect(sc.rows_count).toBe(1);
    expect((sc.rows as Array<Record<string, unknown>>)[0]).toMatchObject({
      indicator: "CR.1",
      geo_unit: "BRA",
      year: 2024,
      value: 97.6,
    });

    const p = sc.provenance as Record<string, unknown>;
    // A URL canônica fixa a release (pinagem + cache CloudFront keyed pela URL).
    expect(String(p.source_url)).toContain("version=20260507-91260335");
    expect(String(p.source_url)).toContain("indicator=CR.1");
    expect(p.data_vintage).toBe("20260507-91260335 (published 2026-05-08)");
    expect((p.license as Record<string, unknown>).id).toBe("CC-BY-SA-4.0");
    expect(String(p.citation)).toMatch(/^Source: UNESCO Institute for Statistics \(UIS\), https:\/\/api\.uis\.unesco\.org\/.+, date of extraction \d{4}-\d{2}-\d{2}\.$/);
    expect(p.served_from_cache).toBe(false);
    expect(p.notices).toEqual(["Source (Data sources): 1 record(s)"]);
  });

  it("mais registros que o teto → erro pedagógico com a contagem (nunca trunca)", async () => {
    const many = Array.from({ length: 5001 }, (_, i) => ({
      indicatorId: "CR.1",
      geoUnit: "BRA",
      year: 1900 + (i % 100),
      value: i,
      magnitude: null,
      qualifier: null,
    }));
    vi.stubGlobal("fetch", mockUisFetch({ records: many }));

    const r = (await uisGetDataHandler({} as Env)({ indicators: ["CR.1"] })) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("5001 records");
    expect(r.content[0]?.text).toContain("Narrow");
  });

  it("HTTP 400 do upstream (teto de 100k) → mensagem pedagógica repassada", async () => {
    vi.stubGlobal(
      "fetch",
      mockUisFetch({ message: "Too much data requested (124982 records), please reduce the amount of records queried to less than 100000 by using the available filter options." }, 400),
    );
    const r = (await uisGetDataHandler({} as Env)({ indicators: ["20062", "SAP.02"] })) as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("124982 records");
    expect(r.content[0]?.text).toContain("Narrow the query");
  });

  it("seleção sem registros → hint pedagógico, não erro", async () => {
    vi.stubGlobal("fetch", mockUisFetch({ records: [] }));
    const r = (await uisGetDataHandler({} as Env)({ indicators: ["CR.1"], geo_units: ["XKX"] })) as {
      structuredContent: Record<string, unknown>;
    };
    expect(r.structuredContent.rows_count).toBe(0);
    expect(String(r.structuredContent.hint)).toContain("No records");
  });
});

/**
 * As três ausências que a UIS distingue — e que até 24/09/2026 saíam todas com
 * a MESMA frase nossa ("many indicators do not cover all countries or years"),
 * que para as duas primeiras afirma o contrário do que a fonte respondeu.
 * Os `hints` abaixo são as respostas literais da API, medidas em 24/09/2026.
 */
describe("ausência: a palavra é da fonte, não a nossa", () => {
  afterEach(() => vi.unstubAllGlobals());

  const HINT_INDICADOR = { code: "UIS::HINT::001", message: "The indicator could not be found, XX.INDICADOR.FALSO" };
  const HINT_GEO = { code: "UIS::HINT::003", message: "The geoUnit could not be found, ZZZ" };
  const HINT_PERIODO = {
    code: "UIS::HINT::004",
    message: "No data for the given time range, available time range for indicator LR.AG15T99= start: 1970, end: 2024",
  };

  it("indicador inexistente é erro com a frase da fonte, nunca zero com conselho de cobertura", async () => {
    vi.stubGlobal("fetch", mockUisFetch({ records: [], hints: [HINT_INDICADOR] }));
    const r = (await uisGetDataHandler({} as Env)({ indicators: ["XX.INDICADOR.FALSO"], geo_units: ["BRA"] })) as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("The indicator could not be found");
    expect(r.content[0]?.text).toContain("was not found");
    // A conclusão OPOSTA não pode sobrar em lugar nenhum da resposta.
    expect(r.content[0]?.text).not.toContain("do not cover all");
  });

  it("geo unit inexistente segue o mesmo caminho", async () => {
    vi.stubGlobal("fetch", mockUisFetch({ records: [], hints: [HINT_GEO] }));
    const r = (await uisGetDataHandler({} as Env)({ indicators: ["LR.AG15T99"], geo_units: ["ZZZ"] })) as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("The geoUnit could not be found");
  });

  it("período sem dado NÃO é erro — e a dica da fonte traz o intervalo disponível", async () => {
    vi.stubGlobal("fetch", mockUisFetch({ records: [], hints: [HINT_PERIODO] }));
    const r = (await uisGetDataHandler({} as Env)({
      indicators: ["LR.AG15T99"],
      geo_units: ["BRA"],
      start_year: 1900,
      end_year: 1901,
    })) as { structuredContent: Record<string, unknown> };
    expect(r.structuredContent.rows_count).toBe(0);
    expect(String(r.structuredContent.hint)).toContain("start: 1970, end: 2024");
    expect(String(r.structuredContent.hint)).toContain("reported by the UIS API");
  });

  it("caso MISTO: o dado real volta, e a ressalva viaja com ele", async () => {
    // Medido: um indicador bom e um falso na mesma chamada devolvem
    // `records: 2` MAIS a dica 001. Lançar aqui apagaria dado real; calar a
    // dica faria um resultado parcial passar por completo.
    vi.stubGlobal(
      "fetch",
      mockUisFetch({
        records: [
          { indicatorId: "LR.AG15T99", geoUnit: "BRA", year: 2015, value: 92.6, magnitude: null, qualifier: null },
          { indicatorId: "LR.AG15T99", geoUnit: "BRA", year: 2016, value: 93.0, magnitude: null, qualifier: null },
        ],
        hints: [{ code: "UIS::HINT::001", message: "The indicator could not be found, XX.FALSO" }],
      }),
    );
    const r = (await uisGetDataHandler({} as Env)({
      indicators: ["LR.AG15T99", "XX.FALSO"],
      geo_units: ["BRA"],
    })) as { structuredContent: Record<string, unknown>; isError?: boolean };
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.rows_count).toBe(2);
    const warnings = r.structuredContent.warnings as string[];
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("XX.FALSO");
    expect(warnings[0]).toContain("only the codes that exist");
  });

  it("resposta sem ressalva nenhuma não ganha campo novo", async () => {
    vi.stubGlobal(
      "fetch",
      mockUisFetch({
        records: [{ indicatorId: "LR.AG15T99", geoUnit: "BRA", year: 2016, value: 93.0, magnitude: null, qualifier: null }],
        hints: [],
      }),
    );
    const r = (await uisGetDataHandler({} as Env)({ indicators: ["LR.AG15T99"], geo_units: ["BRA"] })) as {
      structuredContent: Record<string, unknown>;
    };
    expect(r.structuredContent.rows_count).toBe(1);
    expect(r.structuredContent).not.toHaveProperty("warnings");
    expect(r.structuredContent).not.toHaveProperty("hint");
  });
});

describe("noticesFromUisRecords", () => {
  const rec = (magnitude: string | null, qualifier: string | null, footnotes: { type: string; subtype: null; value: string }[] = []) =>
    ({ indicatorId: "X", geoUnit: "BRA", year: 2020, value: 0, magnitude, qualifier, footnotes });

  it("agrega footnotes com contagem e as flags em frase legível", () => {
    const notices = noticesFromUisRecords([
      rec("NIL", null, [{ type: "Source", subtype: null, value: "a" }]),
      rec(null, "UIS_EST", [{ type: "Source", subtype: null, value: "b" }]),
    ]);
    expect(notices).toEqual(["Source: 2 record(s)", "1 value is nil (true zero)", "1 value is a UIS estimate"]);
  });

  it("singular e plural; ordem do enum da fonte, magnitude antes de qualifier", () => {
    const notices = noticesFromUisRecords([
      rec(null, "UIS_EST"),
      rec("INCLUDES", "NAT_EST"),
      rec("INCLUDES", null),
      rec("SUPP", "UIS_EST"),
    ]);
    expect(notices).toEqual([
      "1 value is withheld at the country's request (blank)",
      "2 values also include data of another category",
      "1 value is a national estimate",
      "2 values are UIS estimates",
    ]);
  });

  it("toda flag documentada pela UIS tem frase própria", () => {
    const codigos = { magnitude: ["NIL", "NA", "SUPP", "LOWREL", "INCLUDED", "INCLUDES"], qualifier: ["NAT_EST", "UIS_EST"] };
    for (const m of codigos.magnitude) expect(noticesFromUisRecords([rec(m, null)])[0]).not.toMatch(/not documented|Magnitude/);
    for (const q of codigos.qualifier) expect(noticesFromUisRecords([rec(null, q)])[0]).not.toMatch(/not documented|Qualifier/);
    expect(noticesFromUisRecords([rec("LOWREL", null), rec("INCLUDED", null)])).toEqual([
      "1 value is of low reliability",
      "1 value is blank, counted within another figure",
    ]);
  });

  it("código fora do enum: rótulo cru, sem inventar sentido, depois dos documentados", () => {
    expect(noticesFromUisRecords([rec("XYZ", "ABC"), rec("XYZ", null), rec("NIL", null)])).toEqual([
      "1 value is nil (true zero)",
      "Magnitude XYZ (code not documented by UIS): 2 values",
      "Qualifier ABC (code not documented by UIS): 1 value",
    ]);
  });

  it("sem footnote nem flag, nenhum aviso", () => {
    expect(noticesFromUisRecords([rec(null, null)])).toEqual([]);
  });
});

/** Achados da sonda de 03/12/2026 (1.9.1): o que a resposta calava. */
describe("sonda de 03/12: o que a resposta calava", () => {
  afterEach(() => vi.unstubAllGlobals());

  const BRA = { indicatorId: "CR.1", geoUnit: "BRA", year: 2022, value: 97.1, magnitude: null, qualifier: null };

  it("código que existe e não trouxe linha avisa — BRA + ARG em 2018–2024 voltava só o Brasil, calado", async () => {
    vi.stubGlobal("fetch", mockUisFetch({ records: [BRA], hints: [] }));
    const r = (await uisGetDataHandler({} as Env)({
      indicators: ["CR.1"],
      geo_units: ["BRA", "ARG"],
      start_year: 2018,
      end_year: 2024,
    })) as { structuredContent: Record<string, unknown> };
    expect(r.structuredContent.rows_count).toBe(1);
    expect(r.structuredContent.warnings).toEqual([
      "No records for geo unit ARG in this selection — it exists, but the UIS publishes no value for these indicators and years.",
    ]);
  });

  it("indicador sem linha também, e o inexistente fica só com o aviso da fonte (sem aviso dobrado)", async () => {
    vi.stubGlobal(
      "fetch",
      mockUisFetch({ records: [BRA], hints: [{ code: "UIS::HINT::001", message: "The indicator could not be found, XX.FALSO" }] }),
    );
    const r = (await uisGetDataHandler({} as Env)({
      indicators: ["CR.1", "NER.02.CP", "XX.FALSO"],
      geo_units: ["BRA"],
    })) as { structuredContent: Record<string, unknown> };
    const warnings = r.structuredContent.warnings as string[];
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain("XX.FALSO");
    expect(warnings[1]).toContain("indicator NER.02.CP");
    expect(warnings.join(" ")).not.toContain("No records for indicator XX.FALSO");
  });

  it("ano inicial depois do final é erro pedagógico, sem ida à fonte", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const r = (await uisGetDataHandler({} as Env)({ indicators: ["CR.1"], start_year: 2024, end_year: 2018 })) as {
      content: Array<{ text: string }>;
      isError?: boolean;
    };
    expect(r.isError).toBe(true);
    expect(r.content[0]?.text).toContain("Invalid year range: start_year (2024) is after end_year (2018)");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("página além do fim diz que há resultados antes, nas duas listas", async () => {
    const env = { CATALOG_DB: fakeDb({ rows: [], total: 15, retrievedAt: "2026-09-03T16:17:44Z" }) } as unknown as Env;
    const ind = (await uisSearchIndicatorsHandler(env)({ query: "expenditure", offset: 500 })) as {
      structuredContent: Record<string, unknown>;
    };
    expect(ind.structuredContent.hint).toBe("offset 500 is past the last match (15 in total) — page from offset 0.");
    const geo = (await uisListGeoUnitsHandler(env)({ offset: 500 })) as { structuredContent: Record<string, unknown> };
    expect(geo.structuredContent.hint).toBe("offset 500 is past the last match (15 in total) — page from offset 0.");
  });

  it("país não achado ganha dica de como procurar", async () => {
    const env = { CATALOG_DB: fakeDb({ rows: [], total: 0, retrievedAt: "2026-09-03T16:17:44Z" }) } as unknown as Env;
    const geo = (await uisListGeoUnitsHandler(env)({ search: "Brasil" })) as { structuredContent: Record<string, unknown> };
    expect(String(geo.structuredContent.hint)).toContain("substring of the English name");
  });
});
