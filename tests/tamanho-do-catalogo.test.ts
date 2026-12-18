/**
 * Os textos que não importam `src/uis/catalog-size.ts` (READMEs, package.json) dizem os mesmos números
 * que ele, e nenhum texto do servidor volta a escrever a contagem à mão.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATALOG_SIZE, en } from "../src/uis/catalog-size.js";

const leia = (f: string) => readFileSync(f, "utf8");
const ptBR = (n: number) => en(n).replace(",", ".");

/** Contagens afirmadas: "~5,500 UIS indicators", "~5.500 indicadores", "~470 country and regional codes". */
const INDICADORES = /[~≈]\s?(\d[\d.,]*)\s+(?:UIS )?(?:indicators|indicadores)/g;
const GEO = /[~≈]?\s?(\d{3})\s+(?:country and regional codes|códigos de país|geo units)/g;

describe("tamanho do catálogo nos textos públicos", () => {
  for (const [arquivo, numero, vezes] of [
    ["README.md", en(CATALOG_SIZE.indicators), 3],
    ["LEIA-ME.md", ptBR(CATALOG_SIZE.indicators), 3],
    ["package.json", en(CATALOG_SIZE.indicators), 1],
  ] as const) {
    it(`${arquivo} diz ${numero} indicadores`, () => {
      expect([...leia(arquivo).matchAll(INDICADORES)].map((m) => m[1])).toEqual(Array(vezes).fill(numero));
    });
  }

  for (const arquivo of ["README.md", "LEIA-ME.md"]) {
    it(`${arquivo} diz ${CATALOG_SIZE.geoUnits} geo units`, () => {
      expect([...leia(arquivo).matchAll(GEO)].map((m) => m[1])).toEqual([String(CATALOG_SIZE.geoUnits)]);
    });
  }

  it("os textos do servidor derivam a contagem, não a escrevem", () => {
    for (const f of ["src/config.ts", "src/resources.ts", "src/tools/uis.ts", "src/tools/deep-research.ts"]) {
      expect([...leia(f).matchAll(INDICADORES), ...leia(f).matchAll(GEO)].map((m) => m[0]), f).toEqual([]);
    }
  });
});
