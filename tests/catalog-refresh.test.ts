/**
 * O cron do catálogo (`src/uis/catalog-refresh.ts`) contra um SQLite DE VERDADE, com o `batch` numa
 * transação, como o D1. Medido com a UIS real em 03/12/2026: 5.302 indicadores e 467 geo units, todos
 * com framework, 5.781 comandos num batch, 0,4 s do download ao fim.
 */

import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { CatalogoRecusado, type BancoD1, type ComandoD1 } from "@sbissoli/mcp-catalog";
import { infoDoBrowser, linhasDoCatalogo, refreshCatalog, type RespostasDoCatalogo } from "../src/uis/catalog-refresh.js";

function banco(): { db: BancoD1; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(":memory:");
  const comando = (sql: string, v: unknown[] = []): ComandoD1 & { run(): void } => ({
    bind: (...x: unknown[]) => comando(sql, x),
    first: async <T>() => (sqlite.prepare(sql).get(...(v as SQLInputValue[])) ?? null) as T | null,
    run: () => void sqlite.prepare(sql).run(...(v as SQLInputValue[])),
  });
  return {
    sqlite,
    db: {
      prepare: (s) => comando(s),
      batch: async (cs) => {
        sqlite.exec("BEGIN");
        try {
          for (const c of cs) (c as ReturnType<typeof comando>).run();
          sqlite.exec("COMMIT");
        } catch (e) {
          sqlite.exec("ROLLBACK");
          throw e;
        }
        return [];
      },
    },
  };
}

const indicador = (code: string, name: string) => ({
  indicatorCode: code,
  name,
  theme: "EDUCATION",
  lastDataUpdate: "02/09/2026",
  dataAvailability: { totalRecordCount: 10, timeLine: { min: 2000, max: 2025 }, geoUnits: { types: ["NATIONAL"] } },
});

/** Respostas com `n` indicadores (o piso real é 1.000) — o primeiro é hifenizado. */
function respostas(n = 1000, geo = 100): RespostasDoCatalogo {
  return {
    indicators: [
      indicador("NER.02.CP", "Net enrolment rate, pre-primary, both sexes (%)"),
      ...Array.from({ length: n - 1 }, (_, i) => indicador(`X.${i}`, `Indicator ${i}`)),
      indicador("NER.02.CP", "duplicado — o primeiro vence"),
    ],
    geounits: [
      { id: "CIV", name: "Côte d'Ivoire", type: "NATIONAL" },
      ...Array.from({ length: geo - 1 }, (_, i) => ({ id: `G${i}`, name: `Geo ${i}`, type: "NATIONAL" })),
    ],
    release: { version: "20261125-0771d5ca", publicationDate: "2026-11-25T22:02:15.296Z" },
    browserVersion: "20261125-0771d5ca",
    definitions: Array.from({ length: 138 }, (_, k) => ({
      id: `IG-${k}`,
      name: `Grupo ${k}`,
      frameworkTags: [{ frameworkId: "UIS-EducationOPRI" }],
      mainIndicators: k === 0 ? [{ id: "NER.02.CP", frameworkTags: [{ frameworkId: "UIS-SDG4Monitoring" }], subIndicators: [{ id: "X.0" }] }] : [],
    })),
  };
}

describe("linhasDoCatalogo", () => {
  it("name_lc na forma da consulta, framework do indicador (o do grupo é fallback), código repetido descartado", () => {
    const l = linhasDoCatalogo(respostas(), "2026-12-03T00:00:00Z");
    expect(l.indicadores).toHaveLength(1000);
    expect(l.indicadores[0]).toEqual([
      "NER.02.CP", "Net enrolment rate, pre-primary, both sexes (%)", "ner.02.cp",
      "net enrolment rate, pre primary, both sexes (%)", "EDUCATION", "2026-02-09", 10, 2000, 2025, "NATIONAL",
      "UIS-SDG4Monitoring", "IG-0", "Grupo 0",
    ]);
    expect(l.indicadores[1]![10]).toBe("UIS-EducationOPRI"); // X.0: subindicador, tag do grupo
    expect(l.geo[0]).toEqual(["CIV", "Côte d'Ivoire", "cote d'ivoire", "NATIONAL"]);
    expect(l.semFramework).toBe(998);
  });

  it("sem as definições do Data Browser recusa: todo framework viraria NULL e a URL pública quebraria", () => {
    expect(() => linhasDoCatalogo({ ...respostas(), definitions: [] }, "x")).toThrow(/Data Browser suspeitas/);
  });

  it("infoDoBrowser: o primeiro visto vence", () => {
    const m = infoDoBrowser([
      { id: "A", name: "a", mainIndicators: [{ id: "I", frameworkTags: [{ frameworkId: "F1" }] }] },
      { id: "B", name: "b", mainIndicators: [{ id: "I", frameworkTags: [{ frameworkId: "F2" }] }] },
    ]);
    expect(m.get("I")).toEqual({ framework: "F1", groupId: "A", groupName: "a" });
  });
});

describe("refreshCatalog", () => {
  it("D1 vazio → catálogo inteiro, metadados com a release e o instante", async () => {
    const { db, sqlite } = banco();
    const r = await refreshCatalog(db, async () => respostas());
    expect(r.partes).toEqual([
      { tabela: "uis_indicators", antes: 0, depois: 1000 },
      { tabela: "uis_geounits", antes: 0, depois: 100 },
    ]);
    const meta = Object.fromEntries(sqlite.prepare("SELECT key, value FROM uis_meta").all().map((x) => [x.key, x.value]));
    expect(meta).toMatchObject({ release_version: "20261125-0771d5ca", indicator_count: "1000", geounit_count: "100", retrieved_at: r.retrievedAt });
  });

  it("resposta minguada da UIS NÃO substitui o catálogo bom (guarda do mcp-catalog)", async () => {
    const { db, sqlite } = banco();
    await refreshCatalog(db, async () => respostas(2000));
    await expect(refreshCatalog(db, async () => respostas(1500))).rejects.toThrow(CatalogoRecusado);
    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM uis_indicators").get()!.n).toBe(2000);
  });

  it("a renovação seguinte substitui: o que sumiu da UIS some do D1", async () => {
    const { db, sqlite } = banco();
    await refreshCatalog(db, async () => respostas(1000));
    const segunda = respostas(1000);
    (segunda.indicators as { indicatorCode: string }[])[5]!.indicatorCode = "NOVO.1";
    await refreshCatalog(db, async () => segunda);
    const codigos = sqlite.prepare("SELECT code FROM uis_indicators").all().map((x) => x.code);
    expect(codigos).toContain("NOVO.1");
    expect(codigos).not.toContain("X.4");
  });
});
