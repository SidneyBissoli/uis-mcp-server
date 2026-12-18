/**
 * Os tamanhos que os textos públicos anunciam (`src/uis/catalog-size.ts`) ainda descrevem a fonte.
 * Só com `INTEGRATION_TESTS=1`. Vermelho aqui = o texto do PRODUTO envelheceu: atualizar o módulo, os
 * READMEs e o package.json, e subir a versão (a descrição das tools muda). Fonte fora = aviso.
 */

import { suiteAoVivo } from "@sbissoli/mcp-live-source/vitest";
import { describe, expect } from "vitest";
import { UIS_CATALOG_SOURCE_URL, UIS_GEOUNITS_SOURCE_URL } from "../../src/uis/catalog.js";
import { CATALOG_SIZE } from "../../src/uis/catalog-size.js";
import { upstreamCall } from "../../src/uis/upstream.js";

const { aoVivo } = suiteAoVivo();

/** Folga: 5% do anunciado, ou 5 unidades nos conjuntos pequenos. */
const folga = (n: number) => Math.max(5, n * 0.05);

const ler = (url: string) =>
  upstreamCall().json(url, { headers: { accept: "application/json", "user-agent": "catalog-size-check" } });

describe.runIf(process.env.INTEGRATION_TESTS === "1")("tamanho do catálogo anunciado × fonte", () => {
  aoVivo(
    "cada contagem dos textos está a até 5% da fonte",
    async () => {
      const [indicadores, geo] = (await Promise.all([ler(UIS_CATALOG_SOURCE_URL), ler(UIS_GEOUNITS_SOURCE_URL)])) as [
        { name: string; theme: string }[],
        unknown[],
      ];
      const tema = (t: string) => indicadores.filter((i) => i.theme === t).length;
      const nome = (r: RegExp) => indicadores.filter((i) => r.test(i.name.trim())).length;
      const fonte: Record<keyof typeof CATALOG_SIZE, number> = {
        indicators: indicadores.length,
        geoUnits: geo.length,
        education: tema("EDUCATION"),
        science: tema("SCIENCE_TECHNOLOGY_INNOVATION"),
        culture: tema("CULTURE"),
        demographic: tema("DEMOGRAPHIC_SOCIOECONOMIC"),
        percentNames: nome(/\(%\)$/),
        numberNames: nome(/\(number\)$/),
        parityNames: nome(/\([A-Z]PIA\)$/),
        bareNames: nome(/^[^(]*$/),
      };
      const velhos = (Object.keys(CATALOG_SIZE) as (keyof typeof CATALOG_SIZE)[])
        .filter((k) => Math.abs(fonte[k] - CATALOG_SIZE[k]) > folga(CATALOG_SIZE[k]))
        .map((k) => `${k}: texto diz ${CATALOG_SIZE[k]}, fonte tem ${fonte[k]}`);
      expect(velhos).toEqual([]);
    },
    { endpoint: "uis-definitions", timeout: 120_000 },
  );
});
