/**
 * A medição de OBTENÇÃO na linha de telemetria (blob11/double4/double5) — contrato de
 * proveniência 2.0 (tempo 1 na 2.0.0, ligado na 2.1.0, 04/12/2026).
 *
 * O que este arquivo guarda. O contrato 2.0 tira o `retrieval` (idas à origem, tentativas,
 * anomalias superadas) da resposta e o manda à telemetria, nas posições fixas do portfólio
 * (`colunasDeObtencao`, `@sbissoli/mcp-telemetry` 0.2.0). No tempo 1 o fio não mudou e a
 * telemetria passou a levar a MESMA medição; desde o tempo 2 a resposta sai SEM `retrieval`
 * e a telemetria é o único lugar da medição. A
 * dificuldade é a ponte: a linha é gravada depois que o coletor da chamada fechou (no
 * `finally` de `withUsage`; no `search`/`fetch`, pelo `record` do `@sbissoli/mcp-search`,
 * depois do handler). Por isso os casos atravessam o servidor REAL, de ponta a ponta, com a
 * rede dublada: (a) chamada que foi à origem — com um 503 superado — grava a medição real;
 * (b) chamada sem ida grava "", 0, 0; (c) o `structuredContent` sai SEM `retrieval`, sob o
 * contrato 2.0, enquanto a linha leva a medição.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { localEnv } from "../src/cli.js";
import { PROVENANCE_OPTIONS } from "../src/config.js";
import { tagRequest, withAnalytics } from "../src/analytics.js";
import { buildServer } from "../src/server.js";
import { resetIndex } from "../src/tools/deep-research.js";
import { upstreamIo } from "../src/uis/upstream.js";

interface Ponto {
  indexes?: string[];
  blobs?: string[];
  doubles?: number[];
}

const RELEASE = { version: "20260507-91260335", publicationDate: "2026-05-08T16:58:36.233Z" };
const DATA_BODY = {
  records: [{ indicatorId: "CR.1", geoUnit: "BRA", year: 2023, value: 96.7, magnitude: null, qualifier: null }],
  hints: [],
};
/** 1.000 indicadores: o catálogo em memória recusa menos que isso (o piso do seed). */
const INDICADORES = Array.from({ length: 1000 }, (_, i) => ({
  indicatorCode: i === 0 ? "CR.1" : `XX.${i}`,
  name: i === 0 ? "Completion rate, primary education, both sexes (%)" : `Indicator ${i}`,
  theme: "EDUCATION",
  lastDataUpdate: "12/11/2026",
  dataAvailability: { totalRecordCount: 10, timeLine: { min: 2000, max: 2023 }, geoUnits: { types: ["NATIONAL"] } },
}));

/** Rede dublada: a primeira ida aos dados responde 503 (`falhasNosDados` vezes), depois 200. */
function rede(falhasNosDados = 0) {
  let falhas = falhasNosDados;
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/versions/default")) return new Response(JSON.stringify(RELEASE), { status: 200 });
    if (url.includes("/definitions/indicators")) return new Response(JSON.stringify(INDICADORES), { status: 200 });
    if (url.includes("/definitions/")) return new Response("[]", { status: 200 });
    if (url.includes("/data/indicators")) {
      if (falhas > 0) {
        falhas -= 1;
        return new Response("indisponível", { status: 503 });
      }
      return new Response(JSON.stringify(DATA_BODY), { status: 200 });
    }
    return new Response("não dublado", { status: 404 });
  });
}

async function conectar() {
  const pontos: Ponto[] = [];
  const dataset = { writeDataPoint: (p: Ponto) => pontos.push(p) } as unknown as AnalyticsEngineDataset;
  const record = withAnalytics(() => {}, dataset, tagRequest(new Request("https://example.com/mcp")));
  const server = buildServer(localEnv(), record);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "telemetria-obtencao-test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { pontos, client };
}

/** A linha gravada para `tool` (o par tool_call/tool_error coalesce numa linha só). */
async function linhaDe(pontos: Ponto[], tool: string): Promise<Ponto> {
  await Promise.resolve(); // o "ok" descarrega no microtask
  const linhas = pontos.filter((p) => p.indexes?.[0] === tool);
  expect(linhas).toHaveLength(1);
  return linhas[0]!;
}

function provenanceDe(r: unknown): Record<string, unknown> {
  return (r as { structuredContent: { provenance: Record<string, unknown> } }).structuredContent.provenance;
}

beforeEach(() => {
  vi.spyOn(upstreamIo, "sleep").mockResolvedValue(undefined);
  resetIndex();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resetIndex();
});

describe("telemetria de obtenção: a medição da chamada chega a blob11/double4/double5", () => {
  it("(a) uis_get_data que foi à origem e superou um 503 grava a medição real", async () => {
    vi.stubGlobal("fetch", rede(1));
    const { pontos, client } = await conectar();
    try {
      const r = await client.callTool({
        name: "uis_get_data",
        arguments: { indicators: ["CR.1"], geo_units: ["BRA"], provenance_mode: "detailed" },
      });
      expect(r.isError).toBeFalsy();

      const linha = await linhaDe(pontos, "uis_get_data");
      // Release (KV vazio → origem) + dados = 2 idas; os dados levaram 2 tentativas.
      expect(linha.blobs).toHaveLength(11);
      expect(linha.blobs?.[10]).toBe("http_5xx:1");
      expect(linha.doubles).toEqual([0, 0, 0, 2, 3]);

      // (c) Contrato 2.0: a medição acima está SÓ na telemetria — a resposta (structured,
      // texto e _meta) não leva `retrieval` nem a linha "Obtenção instável"/"unstable".
      expect(PROVENANCE_OPTIONS.contractVersion).toBe("2.0");
      const p = provenanceDe(r);
      expect(p.contract_version).toBe("2.0");
      expect(p).not.toHaveProperty("retrieval");
      const fio = JSON.stringify({ content: r.content, _meta: r._meta });
      expect(fio).not.toMatch(/retrieval|unstable|http_5xx/i);
    } finally {
      await client.close();
    }
  });

  it("(a) search (registrado pelo mcp-search) também leva a medição da própria chamada", async () => {
    vi.stubGlobal("fetch", rede());
    const { pontos, client } = await conectar();
    try {
      const r = await client.callTool({ name: "search", arguments: { query: "completion rate" } });
      expect(r.isError).toBeFalsy();

      const linha = await linhaDe(pontos, "search");
      // O catálogo em memória foi baixado nesta chamada (indicadores + release): a linha
      // mede as duas idas; o fio não leva a medição.
      expect(provenanceDe(r)).not.toHaveProperty("retrieval");
      expect(linha.blobs?.[10]).toBe("");
      expect(linha.doubles).toEqual([0, 0, 0, 2, 2]);
    } finally {
      await client.close();
    }
  });

  it("(b) chamada sem ida à origem grava \"\", 0, 0", async () => {
    const f = rede();
    vi.stubGlobal("fetch", f);
    const { pontos, client } = await conectar();
    try {
      // Id fora do acervo: recusado sem tocar na fonte.
      const r = await client.callTool({ name: "fetch", arguments: { id: "sem-prefixo-nenhum" } });
      expect(r.isError).toBe(true);
      expect(f).not.toHaveBeenCalled();

      const linha = await linhaDe(pontos, "fetch");
      expect(linha.blobs?.[1]).toBe("error");
      expect(linha.blobs?.[10]).toBe("");
      expect(linha.doubles).toEqual([1, 0, 0, 0, 0]);
    } finally {
      await client.close();
    }
  });
});
