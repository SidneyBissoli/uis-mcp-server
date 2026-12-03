/**
 * A fronteira de palavra, provada nos DOIS caminhos de busca deste servidor.
 *
 * `searchUisCatalog` empurra o filtro para o D1 quando há banco, e cai em
 * `CATALOG_MEMORY` no runtime stdio. Os dois têm de responder igual — senão a
 * resposta muda com o transporte, que é pior que errar nos dois.
 *
 * Até a 0.4.x o SQL era `name_lc LIKE '%p%'`, substring em qualquer posição. O
 * defeito deste catálogo estava até DOCUMENTADO na tabela de vocabulário —
 * `boys → male (palavra inteira)` — só que a mecânica não sabia fazer palavra
 * inteira: `boy` casava também os 1.252 nomes com `female`, e mais da metade da
 * resposta era o sexo oposto ao perguntado, calado.
 *
 * O D1 falso de `tests/vocabulary.test.ts` roteia por trechos de SQL e NÃO
 * executa SQL — ele abençoaria um `GLOB` errado do mesmo jeito que abençoava o
 * `LIKE`. Aqui o WHERE de PRODUÇÃO é capturado e rodado contra um SQLite DE
 * VERDADE (`node:sqlite`, o mesmo motor do D1).
 */

import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { searchUisCatalog } from "../src/uis/catalog.js";
import { expandQuery, matchesTerm } from "../src/uis/vocabulary.js";
import type { Env } from "../src/types.js";

/** Como `name_lc` e `code_lc` são de fato construídos (scripts/seed-uis-catalog.mjs). */
const lc = (s: string): string => s.toLowerCase();

/** D1 falso que só CAPTURA o SQL — o elo entre o código de produção e o SQLite. */
function capturaSql(): { db: D1Database; visto: { sql: string; params: unknown[] }[] } {
  const visto: { sql: string; params: unknown[] }[] = [];
  const db = {
    prepare(sql: string) {
      const stmt = {
        bind: (...params: unknown[]) => {
          visto.push({ sql, params });
          return stmt;
        },
        async first() {
          return sql.includes("COUNT(*)") ? { n: 0 } : null;
        },
        async all() {
          if (sql.includes("uis_meta")) {
            return { results: [{ key: "retrieved_at", value: "2026-09-22T00:00:00Z" }] };
          }
          return { results: [] };
        },
      };
      return stmt;
    },
  } as unknown as D1Database;
  return { db, visto };
}

/** O WHERE REAL de `searchUisCatalog`, pronto para rodar no SQLite. */
async function whereReal(query: string): Promise<{ sql: string; params: string[] }> {
  const { db, visto } = capturaSql();
  await searchUisCatalog({ CATALOG_DB: db } as Env, query, undefined, 20, 0);
  const sel = visto.find((v) => v.sql.includes("SELECT code"));
  if (!sel) throw new Error("searchUisCatalog não emitiu o SELECT do catálogo");
  const m = /WHERE ([\s\S]+?) ORDER BY/.exec(sel.sql);
  const where = m?.[1];
  if (!where) throw new Error(`WHERE não encontrado em: ${sel.sql}`);
  return { sql: where, params: sel.params as string[] };
}

/** Nomes REAIS de indicadores da UIS, e os vizinhos que o defeito trazia junto. */
const NOMES = [
  "Gross enrolment ratio, primary, male (%)",
  "Gross enrolment ratio, primary, female (%)",
  "Completion rate, primary education, male (%)",
  "Completion rate, primary education, female (%)",
  "Youth illiterate population, 15-24 years, both sexes (number)",
  "Government expenditure on education as % of GDP (%)",
  "Enrolment in vocational education, both sexes (number)",
  "Immigrant students as a percentage of total students",
];

const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE uis_indicators (code TEXT, name TEXT, name_lc TEXT, code_lc TEXT)");
const ins = db.prepare("INSERT INTO uis_indicators VALUES (?, ?, ?, ?)");
for (const [i, nome] of NOMES.entries()) ins.run(`IND.${i}`, nome, lc(nome), `ind.${i}`);

/** O caminho do D1: o WHERE que `catalog.ts` monta, rodado no SQLite. */
const noSql = async (query: string): Promise<string[]> => {
  const { sql, params } = await whereReal(query);
  return db
    .prepare(`SELECT name FROM uis_indicators WHERE ${sql}`)
    .all(...params)
    .map((r) => String(r.name));
};

/** O caminho de memória: o casador de `@sbissoli/mcp-search`. */
const naMemoria = (query: string): string[] => {
  const expanded = expandQuery(query);
  return NOMES.filter((n) => expanded.every((t) => matchesTerm(lc(n), t)));
};

describe("o padrão casa o INÍCIO de uma palavra, nunca o miolo", () => {
  it("'boys' não traz mais os indicadores de 'female' — o defeito que a tabela já previa", () => {
    // A tabela diz `boys → male (palavra inteira)` desde sempre; só agora é verdade.
    // Antes, `boy` casava os 1.252 nomes com `female` junto com os 1.196 de `male`.
    return expect(noSql("boys")).resolves.toEqual([
      "Gross enrolment ratio, primary, male (%)",
      "Completion rate, primary education, male (%)",
    ]);
  });

  it("e 'girls' continua trazendo os de 'female'", async () => {
    expect(await noSql("girls")).toEqual([
      "Gross enrolment ratio, primary, female (%)",
      "Completion rate, primary education, female (%)",
    ]);
  });

  it("RADICAL da tabela segue valendo — é prefixo de palavra, não miolo", async () => {
    // illiteracy → illiterate; tvet → vocational; migrants → immigrant.
    expect(await noSql("illiteracy")).toContain(
      "Youth illiterate population, 15-24 years, both sexes (number)",
    );
    expect(await noSql("tvet")).toContain("Enrolment in vocational education, both sexes (number)");
    expect(await noSql("migrants")).toContain(
      "Immigrant students as a percentage of total students",
    );
    // spending → expenditure
    expect(await noSql("spending")).toContain(
      "Government expenditure on education as % of GDP (%)",
    );
  });

  it("separador que não é espaço abre palavra: vírgula, parêntese e hífen", async () => {
    expect(await noSql("primary")).toHaveLength(4);
    expect(await noSql("number")).toHaveLength(2);
    expect(await noSql("24")).toHaveLength(1);
  });

  it("consulta feita só de metacaractere de GLOB não casa TUDO", async () => {
    // Sem a guarda o padrão vira "" e `GLOB '*'` traz o catálogo inteiro — o
    // oposto de zero, e mais difícil de perceber.
    const { sql } = await whereReal("***");
    expect(sql).toContain("0 = 1");
    expect(await noSql("***")).toEqual([]);
  });
});

describe("o SQL de produção é GLOB, não LIKE", () => {
  it("`LIKE '%p%'` É o casamento sem fronteira — não pode voltar", async () => {
    const { sql, params } = await whereReal("boys");
    expect(sql).toContain("GLOB");
    expect(sql).not.toContain("LIKE");
    expect(params).toContain("male*");
    expect(params).toContain("*[^a-z0-9]male*");
  });
});

describe("os dois caminhos de busca respondem igual", () => {
  // Se divergirem, a resposta muda conforme o transporte (HTTP com D1 × stdio
  // em memória), que é a pior forma de errar: nem sempre, e sem aviso.
  it.each([
    "boys",
    "girls",
    "illiteracy",
    "tvet",
    "migrants",
    "spending",
    "enrollment",
    "primary",
    "completion",
  ])("'%s' devolve o mesmo no D1 e em memória", async (query) => {
    expect((await noSql(query)).sort()).toEqual(naMemoria(query).sort());
  });
});

/**
 * Hífen: a grafia da PRÓPRIA UIS dava zero até a 1.9.0 (sonda de 03/12/2026). A consulta troca o
 * hífen por espaço (`queryTerms` do mcp-search: "pre-primary" vira a frase "pre primary"), mas o D1
 * guardava `name_lc` só minúsculo, com o hífen — nenhum dos 1.466 nomes hifenizados casava pela sua
 * forma escrita. Provado nas três formas do texto: o D1 ANTIGO (minúsculo, que segue em produção até
 * a próxima semeadura), o D1 NOVO (`nomeComparavel` do seed) e a memória.
 */
describe("consulta hifenizada acha o nome hifenizado — D1 antigo, D1 novo e memória", async () => {
  const { nomeComparavel } = await import("../scripts/nome-comparavel.mjs");
  const { normalizeName } = await import("../src/uis/vocabulary.js");
  const { searchUisGeoUnits } = await import("../src/uis/catalog.js");

  const HIFENIZADOS = [
    "Net enrolment rate, pre-primary, both sexes (%)",
    "Out-of-school rate for children of primary school age, both sexes (%)",
    "Proficiency in environmental science – Cognitive dimension, female (%)",
    "Total net enrolment rate, primary, both sexes (%)",
  ];

  const bancoCom = (forma: (s: string) => string): DatabaseSync => {
    const b = new DatabaseSync(":memory:");
    b.exec("CREATE TABLE uis_indicators (code TEXT, name TEXT, name_lc TEXT, code_lc TEXT)");
    const i = b.prepare("INSERT INTO uis_indicators VALUES (?, ?, ?, ?)");
    for (const [k, nome] of HIFENIZADOS.entries()) i.run(`H.${k}`, nome, forma(nome), `h.${k}`);
    return b;
  };
  const antigo = bancoCom(lc);
  const novo = bancoCom(nomeComparavel);
  const sqlEm = async (b: DatabaseSync, query: string): Promise<string[]> => {
    const { sql, params } = await whereReal(query);
    return b.prepare(`SELECT name FROM uis_indicators WHERE ${sql}`).all(...params).map((r) => String(r.name));
  };
  const memoria = (query: string): string[] => {
    const expanded = expandQuery(query);
    return HIFENIZADOS.filter((n) => expanded.every((t) => matchesTerm(normalizeName(n), t)));
  };

  it.each([
    ["pre-primary", [HIFENIZADOS[0]]],
    ["out-of-school", [HIFENIZADOS[1]]],
    ["out of school", [HIFENIZADOS[1]]],
    ["cognitive dimension female", [HIFENIZADOS[2]]],
  ] as const)("'%s' casa igual nos três", async (query, esperado) => {
    expect(await sqlEm(antigo, query)).toEqual(esperado);
    expect(await sqlEm(novo, query)).toEqual(esperado);
    expect(memoria(query)).toEqual(esperado);
  });

  it("'primary' segue achando o pre-primary pela fronteira do hífen (comportamento de antes)", async () => {
    expect((await sqlEm(novo, "primary")).length).toBe(3);
  });

  it("o seed grava o nome na MESMA forma que a consulta compara", () => {
    for (const nome of [...HIFENIZADOS, "Côte d'Ivoire", "Saint-Barthélemy", "Åland Islands", "Guinea-Bissau"]) {
      expect(nomeComparavel(nome)).toBe(normalizeName(nome));
    }
  });

  it("geo unit: 'Guinea Bissau' e 'guinea-bissau' acham Guinea-Bissau no D1 antigo e no novo", async () => {
    for (const forma of [lc, nomeComparavel]) {
      const b = new DatabaseSync(":memory:");
      b.exec("CREATE TABLE uis_geounits (id TEXT, name TEXT, name_lc TEXT, type TEXT)");
      for (const [id, nome] of [["GNB", "Guinea-Bissau"], ["GIN", "Guinea"], ["CIV", "Côte d'Ivoire"]] as const) {
        b.prepare("INSERT INTO uis_geounits VALUES (?, ?, ?, 'NATIONAL')").run(id, nome, forma(nome));
      }
      for (const busca of ["Guinea Bissau", "guinea-bissau"]) {
        const visto: { sql: string; params: unknown[] }[] = [];
        const d1 = {
          prepare(sql: string) {
            const stmt = {
              bind: (...params: unknown[]) => (visto.push({ sql, params }), stmt),
              first: async () => ({ n: 0 }),
              all: async () =>
                sql.includes("uis_meta") ? { results: [{ key: "retrieved_at", value: "2026-12-03T00:00:00Z" }] } : { results: [] },
            };
            return stmt;
          },
        } as unknown as D1Database;
        await searchUisGeoUnits({ CATALOG_DB: d1 } as Env, busca, undefined, 100, 0);
        const sel = visto.find((v) => v.sql.includes("FROM uis_geounits") && v.sql.includes("ORDER BY"))!;
        const where = /WHERE ([\s\S]+?) ORDER BY/.exec(sel.sql)![1];
        const ids = b.prepare(`SELECT id FROM uis_geounits WHERE ${where}`).all(...(sel.params as string[])).map((r) => r.id);
        expect(ids, `${busca} sobre name_lc ${forma === lc ? "antigo" : "novo"}`).toEqual(["GNB"]);
      }
    }
  });
});
