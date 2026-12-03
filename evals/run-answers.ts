/**
 * Executor da avaliação de respostas (camada 4b; perguntas em `answers.ts`).
 *
 *   npm run eval:answers                                     # produção
 *   npm run eval:answers -- --url http://localhost:8787/mcp
 *   npm run eval:answers -- --only a-get_data a-fetch
 *
 * O executor é o `@sbissoli/mcp-evals/answers`: cada pergunta é uma sessão `claude -p` que vê SÓ este
 * servidor, na ASSINATURA do CLI logado (o executor tira ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN do
 * ambiente do filho). Rodada parcial (`--only`) se acrescenta ao relatório do dia
 * (`evals/results/answers-<data>.md`). Sai 1 quando alguma pergunta reprova.
 *
 * Não confundir com `npm run eval` (`evals/run.ts`, escolha de tool pela API da Anthropic, que COBRA).
 */

import { passed, runAnswerEval } from "@sbissoli/mcp-evals/answers";
import { ANSWER_QUESTIONS } from "./answers.js";

const { outcomes, file } = await runAnswerEval({
  server: "uis",
  defaultUrl: "https://uis.sidneybissoli.com/mcp",
  questions: ANSWER_QUESTIONS,
});
const falhas = outcomes.filter((o) => !passed(o)).length;
console.log(`\n${outcomes.length - falhas}/${outcomes.length} passaram — ${file}`);
process.exit(falhas > 0 ? 1 : 0);
