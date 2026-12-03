/**
 * Os casos de cada tool, com o CONTEÚDO conferido: a tabela única por trás de três das quatro camadas de
 * teste (plano do portfólio de 29/11/2026, aqui desde 03/12/2026; até então os testes por tool rodavam
 * sobre respostas da UIS escritas à mão e o smoke do deploy só via a tool responder):
 *
 *  - camada 1, guarda de cobertura (`tests/tool-coverage.test.ts`): toda tool do `tools/list` tem caso
 *    aqui, gravação, consulta de escolha (4a) e pergunta de resposta (4b);
 *  - camada 2, ao vivo (`tests/live/tools-live.live.test.ts`): cada caso contra a Data API real da UIS —
 *    vermelho lá e verde na reprodução = a FONTE mudou;
 *  - camada 3, reprodução (`tests/tools/tool-replay.test.ts`): cada caso dentro do `npm test`, contra a
 *    resposta GRAVADA da fonte (`tests/fixtures/tools/<id>.json[.gz]`, escrita só por
 *    `scripts/record-tool-fixtures.ts`) — vermelho lá = o NOSSO código.
 *
 * O `check` afirma o que um leitor usaria (o código, o valor, o nome, o aviso), nunca só "não deu
 * isError". Os argumentos são fixos e no passado. A UIS revisa anos passados a cada release (instruções
 * do servidor), então valor vira FAIXA ou RELAÇÃO, e o que não muda (código, nome, ordem) é exato.
 *
 * Vários checks guardam defeitos das sondas de 03/12/2026: a busca hifenizada que dava zero
 * ("pre-primary", "guinea-bissau"; 1.10.0), o país sem linhas calado (ARG), e a data da UIS lida como
 * MM/DD quando é DD/MM ("12/11/2026" servido como 2026-12-11, no futuro).
 *
 * Os checks usam `node:assert/strict` (não o `expect` do vitest) para o gravador importar a tabela fora
 * do vitest.
 */

import assert from "node:assert/strict";
import { algum, todos, type CasoDeTool, type Json } from "@sbissoli/mcp-tool-tests";

/** De onde a tool lê: o catálogo (indicadores, geo units), a release corrente, os dados. */
export type Fonte = "catalogo" | "release" | "dados";

export type ToolCase = CasoDeTool<Fonte>;

/** Data ISO real e não posterior à extração — a leitura MM/DD servia novembro como dezembro. */
function dataPublicada(d: unknown, extraidoEm: string): void {
  assert.match(String(d), /^\d{4}-\d{2}-\d{2}$/, `data ${String(d)}`);
  assert.ok(String(d) <= extraidoEm.slice(0, 10), `data ${String(d)} depois da extração ${extraidoEm}`);
}

export const TOOL_CASES: ToolCase[] = [
  // ── Catálogo de indicadores ──────────────────────────────────────────────
  {
    id: "search-youth-literacy",
    tool: "uis_search_indicators",
    args: { query: "literacy rate youth", limit: 10 },
    fontes: ["catalogo"],
    protege: "a alfabetização de jovens (LR.AG15T24) está na 1ª página, a lista pagina e a data é real",
    check: (s) => {
      assert.ok(s.total_matches >= 30, `total_matches ${s.total_matches}`);
      assert.equal(s.showing, 10);
      assert.equal(s.indicators.length, 10);
      algum(
        s.indicators,
        (i: Json) => i.code === "LR.AG15T24" && /^Youth literacy rate, population 15-24 years, both sexes \(%\)$/.test(i.name),
        "LR.AG15T24 com o nome oficial",
      );
      todos(s.indicators, (i: Json) => /literacy/i.test(i.name), "todos de alfabetização");
      assert.equal(s.has_more, true);
      assert.equal(s.next_offset, 10);
      todos(s.indicators, (i: Json) => (dataPublicada(i.last_data_update, s.provenance.retrieved_at), true), "datas reais");
    },
  },
  {
    id: "search-enrollment-pre-primary",
    tool: "uis_search_indicators",
    args: { query: "enrollment pre-primary", limit: 10 },
    fontes: ["catalogo"],
    protege: '"enrollment" (a UIS diz enrolment) e o hífen de "pre-primary" acham a matrícula na pré-escola',
    check: (s) => {
      assert.ok(s.total_matches >= 10, `total_matches ${s.total_matches} — o hífen voltou a zerar a busca?`);
      algum(s.vocabulary_notes, (n: Json) => /enrolment/.test(n), "nota de vocabulário com enrolment");
      algum(s.indicators, (i: Json) => i.code === "NER.02.CP", "NER.02.CP (taxa líquida, pré-primária)");
      todos(s.indicators, (i: Json) => /enrol/i.test(i.name) && /pre-primary/i.test(i.name), "todos de matrícula pré-primária");
    },
  },
  // ── Geo units ────────────────────────────────────────────────────────────
  {
    id: "geo-guinea-bissau",
    tool: "uis_list_geo_units",
    args: { search: "guinea-bissau" },
    fontes: ["catalogo"],
    protege: "o nome hifenizado resolve para GNB, e só ele",
    check: (s) => {
      assert.equal(s.total_matches, 1);
      assert.deepEqual(s.geo_units, [{ id: "GNB", name: "Guinea-Bissau", type: "NATIONAL" }]);
    },
  },
  {
    id: "geo-cote-divoire-sem-acento",
    tool: "uis_list_geo_units",
    args: { search: "cote d'ivoire" },
    fontes: ["catalogo"],
    protege: "o nome sem acento acha Côte d'Ivoire (CIV)",
    check: (s) => {
      assert.equal(s.total_matches, 1);
      assert.deepEqual(s.geo_units, [{ id: "CIV", name: "Côte d'Ivoire", type: "NATIONAL" }]);
    },
  },
  {
    id: "geo-regional-pagina",
    tool: "uis_list_geo_units",
    args: { type: "REGIONAL", limit: 5 },
    fontes: ["catalogo"],
    protege: "só agregados regionais, 5 por página, com o total da seleção e a próxima página",
    check: (s) => {
      assert.ok(s.total_matches >= 100, `total_matches ${s.total_matches}`);
      assert.equal(s.geo_units.length, 5);
      todos(s.geo_units, (g: Json) => g.type === "REGIONAL", "todos REGIONAL");
      assert.equal(s.has_more, true);
      assert.equal(s.next_offset, 5);
    },
  },
  // ── Dados ────────────────────────────────────────────────────────────────
  {
    id: "data-cr1-bra-2015-2020",
    tool: "uis_get_data",
    args: { indicators: ["CR.1"], geo_units: ["BRA"], start_year: 2015, end_year: 2020 },
    fontes: ["release", "dados"],
    protege: "conclusão do primário no Brasil 2015–2020: 6 anos em ordem, em %, subindo, com a release",
    check: (s) => {
      assert.equal(s.rows_count, 6);
      assert.deepEqual(s.rows.map((r: Json) => r.year), [2015, 2016, 2017, 2018, 2019, 2020]);
      todos(s.rows, (r: Json) => r.indicator === "CR.1" && r.geo_unit === "BRA", "CR.1 do Brasil");
      todos(s.rows, (r: Json) => r.value > 85 && r.value <= 100, "entre 85% e 100%");
      assert.ok(s.rows[5].value > s.rows[0].value, "2020 acima de 2015");
      assert.match(String(s.provenance.data_vintage), /^\d{8}-[0-9a-f]+ \(published \d{4}-\d{2}-\d{2}\)$/);
      assert.equal(s.provenance.license, "CC-BY-SA-4.0");
      assert.equal(s.warnings, undefined);
    },
  },
  {
    id: "data-arg-sem-linhas",
    tool: "uis_get_data",
    args: { indicators: ["CR.1"], geo_units: ["BRA", "ARG"], start_year: 2018, end_year: 2019 },
    fontes: ["release", "dados"],
    protege: "a Argentina, sem valor publicado de CR.1 nesses anos, vem AVISADA — não some calada",
    check: (s) => {
      todos(s.rows, (r: Json) => r.geo_unit === "BRA", "só linhas do Brasil");
      assert.deepEqual(s.rows.map((r: Json) => r.year), [2018, 2019]);
      algum(s.warnings, (w: Json) => /No records for geo unit ARG/.test(w), "aviso de ARG sem linhas");
    },
  },
  {
    id: "data-cr1-mundo-2019-pagina",
    tool: "uis_get_data",
    args: { indicators: ["CR.1"], start_year: 2019, end_year: 2019, limit: 50 },
    fontes: ["release", "dados"],
    protege: "seleção larga vem em PÁGINA com o total, a próxima página e a ordem por geo unit (1.11.0)",
    check: (s) => {
      assert.ok(s.total_rows > 50, `total_rows ${s.total_rows}`);
      assert.equal(s.rows_count, 50);
      assert.equal(s.rows.length, 50);
      assert.equal(s.offset, 0);
      assert.equal(s.has_more, true);
      assert.equal(s.next_offset, 50);
      assert.match(s.hint, /Showing 50 of \d+ records — page with offset/);
      const geos = s.rows.map((r: Json) => String(r.geo_unit));
      assert.deepEqual(geos, [...geos].sort((a, b) => a.localeCompare(b)), "em ordem de geo unit");
      todos(s.rows, (r: Json) => r.indicator === "CR.1" && r.year === 2019, "CR.1 de 2019");
    },
  },
  // ── Deep Research ────────────────────────────────────────────────────────
  {
    id: "search-dr-youth-literacy",
    tool: "search",
    args: { query: "youth literacy rate" },
    fontes: ["catalogo"],
    protege: "o contrato Deep Research devolve ids ind:<código> e o título oficial",
    check: (s) => {
      assert.ok(s.results.length >= 5, `results ${s.results.length}`);
      algum(
        s.results,
        (r: Json) => r.id === "ind:LR.AG15T24" && r.title === "Youth literacy rate, population 15-24 years, both sexes (%)",
        "ind:LR.AG15T24",
      );
      todos(s.results, (r: Json) => /^ind:/.test(r.id) && /^https:\/\//.test(r.url), "id ind:… e URL");
    },
  },
  {
    id: "fetch-cr1",
    tool: "fetch",
    args: { id: "ind:CR.1" },
    fontes: ["catalogo", "release", "dados"],
    protege: "o documento de CR.1 traz o nome, a amostra do Brasil e do mundo e como consultar",
    check: (s) => {
      assert.equal(s.id, "ind:CR.1");
      assert.equal(s.title, "Completion rate, primary education, both sexes (%)");
      assert.match(s.text, /\*\*Indicator code:\*\* CR\.1/);
      assert.match(s.text, /\| BRA \| 20\d\d \| 9\d(\.\d+)? \|/);
      assert.match(s.text, /\| SDG: World \| 20\d\d \| [78]\d(\.\d+)? \|/);
      assert.match(s.text, /uis_get_data/);
      assert.equal(s.metadata.code, "CR.1");
      dataPublicada(s.metadata.last_data_update, s.provenance.retrieved_at);
    },
  },
];
