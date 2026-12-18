import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Na Cloudflare o dia da semana vai de 1 = domingo a 7 = sábado, diferente do cron comum
 * (0 = domingo). `* * 1` rodava no domingo com a documentação dizendo segunda (visto em
 * 18/12/2026: catálogo renovado em 13/12, domingo). Com o nome do dia não há o que confundir.
 */
const texto = readFileSync("wrangler.jsonc", "utf8");
const lista = /"crons"\s*:\s*\[([^\]]*)\]/.exec(texto)?.[1] ?? "";
const crons = [...lista.matchAll(/"([^"]+)"/g)].map((m) => m[1]);

describe("cron do catálogo", () => {
  it("existe e roda na segunda-feira, com o dia escrito por nome", () => {
    expect(crons).toHaveLength(1);
    expect(crons[0]?.split(/\s+/)[4]).toBe("MON");
  });
});
