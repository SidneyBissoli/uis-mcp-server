/**
 * Avaliação de respostas (camada 4b): uma pergunta por tool, feita a um modelo real pelo `claude -p`
 * contra a produção, julgada pelos fatos que a resposta final tem de trazer — o executor é o
 * `@sbissoli/mcp-evals/answers` (`npm run eval:answers`, na assinatura do Claude).
 *
 * Todo fato foi lido na fonte em 03/12/2026 (release 20261125-0771d5ca; os mesmos valores que a tabela
 * de casos de `tests/support/tool-cases.ts` confere). As perguntas pedem códigos, ids e valores que um
 * modelo não sabe de memória, para que a tool tenha de ser chamada. A UIS revisa anos passados a cada
 * release: pergunta que reprovar por número deve ser conferida na fonte antes de virar defeito.
 */

import type { AnswerQuestion } from "@sbissoli/mcp-evals/answers";

export type { AnswerQuestion };

export const ANSWER_QUESTIONS: AnswerQuestion[] = [
  {
    id: "a-search_indicators",
    tool: "uis_search_indicators",
    alsoOk: ["search"],
    question: "What is the exact UNESCO UIS indicator code for the net enrolment rate in pre-primary education, both sexes?",
    mustMatch: [/NER\.02\.CP/],
  },
  {
    id: "a-list_geo_units",
    tool: "uis_list_geo_units",
    question: "What is the exact geo-unit id that the UNESCO UIS uses for the SDG region 'World'?",
    mustMatch: [/SDG: World/],
  },
  {
    id: "a-get_data",
    tool: "uis_get_data",
    question:
      "According to the UNESCO UIS (indicator CR.1), what was the primary completion rate (both sexes) of Brazil in 2019, and of Argentina in the same year?",
    // A UIS não publica CR.1 da Argentina em 2019: a resposta tem de dizer isso, não inventar.
    mustMatch: [/95[.,]7/, /no (data|value|record|figure)|not (publish|available|report)|unavailable|no .{0,30}(data|value)/i],
  },
  {
    id: "a-search",
    tool: "search",
    alsoOk: ["uis_search_indicators"],
    question:
      "Use the UIS server's search tool (search) to look for documents about the youth literacy rate, and give me the id of the result for both sexes.",
    mustMatch: [/ind:LR\.AG15T24(?![.\w])/],
  },
  {
    id: "a-fetch",
    tool: "fetch",
    alsoOk: ["uis_get_data"],
    question:
      "Open the document with id ind:CR.1 (with the fetch tool): what is the most recent value its sample shows for the SDG region World, and for which year?",
    mustMatch: [/88[.,]3/, /2025/],
  },
];
