# CLAUDE.md

Orientação para o Claude Code neste repositório. O histórico por versão está no
`CHANGELOG.md`; o que foi medido e decidido, fase a fase, no `ROADMAP.md` (gitignored,
cópia no portfolio-monitor).

## O que é

Servidor MCP da **UNESCO UIS** (UIS Data API, `api.uis.unesco.org`): educação, ciência,
cultura e comunicação, por país e ano. Cinco tools — `uis_search_indicators`,
`uis_list_geo_units`, `uis_get_data`, mais `search`/`fetch` (contrato Deep Research da
OpenAI, únicas sem o prefixo `uis_`) — e três resources (`uis://…`); **nenhum prompt**
(`prompts/list` não é servido). Idioma do servidor: inglês; fuso: UTC (`src/config.ts`).
Licença dos dados: CC BY-SA 4.0 — por isso a UIS vive num servidor separado do ILOSTAT
(CC BY): os dois regimes nunca coabitam (`src/uis/provenance.ts`).

Dois canais, o MESMO servidor (`buildServer`, `src/server.ts`):

- **Hospedado** — `https://uis.sidneybissoli.com/mcp`, Cloudflare Worker. O repositório
  INTEIRO é o Worker: `wrangler.jsonc` na raiz, `main` = `src/index.ts`; não há
  subprojeto `worker/`.
- **npm** — `uis-mcp-server`, stdio (`src/cli.ts` → `dist/cli.js`, `bin`). Sem bindings
  da Cloudflare: release corrente em `Map` com TTL no lugar do KV, catálogo baixado dos
  endpoints oficiais na primeira busca no lugar do D1 (`src/uis/catalog-memory.ts`), sem
  uso, rate limit nem auth. Tools, validações, limites e proveniência são idênticos.
  O `Dockerfile` existe só para o Glama (roda o stdio).

## Comandos

```bash
npm run typecheck && npm test   # suíte offline (vitest)
npm run dev                     # wrangler dev — http://localhost:8787/mcp
npm run build                   # runtime stdio → dist/cli.js (o que vai ao npm)
node scripts/dump-surface.mjs --stdio   # fumaça do build: initialize → tools/resources/prompts
npm run deploy                  # wrangler deploy (o CI faz isso; ver CI)
node scripts/smoke-mcp.mjs      # smoke contra PRODUÇÃO
node scripts/smoke-mcp.mjs --sonda   # só pergunta à UIS Data API se ela está servindo (sai 0/2) — para ler um deploy vermelho
npm run surface:lock            # regrava surface.lock.json + o bloco do server.json (ver Trava)
npm run manifest:lhm            # regenera lhm.plugin.json (ficha do LobeHub) da superfície real
npm run eval                    # eval com MODELO REAL — CUSTA DINHEIRO
```

O smoke roda sobre o `criarSmoke` do `@sbissoli/mcp-live-source` (dev): tool que responde
`isError` inesperado dispara uma sonda direta na Data API que a verificação nomeia
(`sondas: ["release", "dados"]` em `uis_get_data` e `fetch`; `sondas: []` nas que só leem o
D1); fonte fora = `::warning title=Fonte indisponível`, saída 0 (o passo do deploy fica
verde); fonte servindo = vermelho com o texto da tool. Verificação que lança (asserção,
HTTP, JSON-RPC) é defeito do deploy e nunca sonda. `SMOKE_SONDA_RELEASE` /
`SMOKE_SONDA_DADOS` desviam cada sonda para outra URL.

**`npm run eval` cobra a API da Anthropic, à parte de qualquer assinatura.** Nunca rodar
sem o dono pedir a rodada; sem `ANTHROPIC_API_KEY` o script só imprime instruções e sai
com 0 (`evals/run.ts`). O sinal offline das 22 fixtures roda dentro do `npm test`.

Seed do catálogo (D1) — só para D1 local ou primeiro deploy; em produção o cron semanal renova
(`src/uis/catalog-refresh.ts`, ver "Pontos que mordem"):

```bash
npm run seed:sql    # = node scripts/seed-uis-catalog.mjs → scripts/seed-uis-catalog.sql
npx wrangler d1 execute uis-catalog --local  --file=scripts/seed-uis-catalog.sql
npx wrangler d1 execute uis-catalog --remote --file=scripts/seed-uis-catalog.sql
```

## Arquitetura

| Módulo | Responsabilidade |
|:--|:--|
| `src/index.ts` | Entrada do Worker: rotas públicas (landing, `/health`, `/status`, `/metrics`, server card) → Bearer opcional → rate limit por cliente → `createMcpHandler` stateless (McpServer novo por request, SDK v2) |
| `src/cli.ts` | Entrada stdio (npm). Logs em stderr: stdout é só JSON-RPC |
| `src/server.ts` | `buildServer`: anotações em toda tool, envelope de proveniência, uso fora do caminho crítico |
| `src/config.ts` | Identidade e tunáveis (`SERVER_CONFIG`, `RATE_LIMIT`…) — o arquivo que uma instância nova edita, com `wrangler.jsonc` e `package.json` |
| `src/tools/uis.ts` | As três `uis_*` |
| `src/tools/deep-research.ts` | `search`/`fetch` sobre o catálogo (contrato, ranking e registro no `@sbissoli/mcp-search`) |
| `src/tools/errors.ts` | `toToolError`: erro de uso volta pedagógico; de origem, com status; o resto relança. Anexa a classe do erro |
| `src/tools/index.ts` | Lista declarada das tools, presa ao servidor real por `tests/server.test.ts` (o SDK não expõe as registradas) |
| `src/uis/api.ts` | Cliente da Data API: release corrente (`/versions/default`, KV 24 h) fixada em toda consulta |
| `src/uis/upstream.ts` | Ponto único de rede (`@sbissoli/mcp-upstream`, desde a 1.1.0): timeout, retry, orçamento e a contagem de obtenção (vai à telemetria) |
| `src/uis/catalog.ts` / `catalog-memory.ts` | Busca no catálogo: D1 no Worker, memória no stdio — mesma semântica |
| `src/uis/vocabulary.ts` | Vocabulário da pergunta × da fonte (enrollment → enrolment, spending → expenditure…) |
| `src/uis/provenance.ts` | Contexto de proveniência (`@sbissoli/mcp-provenance`) |
| `src/analytics.ts`, `usage*.ts` | Telemetria (Analytics Engine `uis_mcp_tool_calls`) e uso (Durable Object `UsageTracker`); `SELF_ROUTE = /mcp/uso-proprio` marca o uso do dono |

Bindings (`wrangler.jsonc`): KV `UIS_CACHE`, D1 `CATALOG_DB` (`uis-catalog`), DO `USAGE`,
Analytics Engine `ANALYTICS`, `CF_VERSION_METADATA`. Auth: sem `API_KEY` configurada o acesso
é aberto (`src/auth.ts`) — é assim em produção.

**Proveniência:** toda resposta leva o envelope do contrato (a versão emitida é `contractVersion` em `PROVENANCE_OPTIONS`, `src/config.ts` — 2.0 desde a 2.1.0, que tira o `retrieval` da resposta: a medição de obtenção vai só à telemetria, blob11/double4/double5; quem a mostra ao cliente lê `provenance.contractVersion`); `revision` é sempre `current` (`UIS_REVISION`, `src/uis/provenance.ts`) e sai em todo `concise`; `notices` conta footnotes e as flags `magnitude`/`qualifier` em frase legível (`noticesFromUisRecords`, `src/tools/uis.ts`, frases da OpenAPI da UIS); `retrieved_at` é sempre o
instante REAL da extração (para o catálogo, o do seed, gravado em `uis_meta`; respostas do
catálogo são `served_from_cache: true`). Resposta que junta partes (`uis_get_data`: release do KV +
dados; `fetch`: + linha do catálogo) leva `field_sources` (uma entrada por parte, `parts` em
`uisProvenance`), `retrieved_at` = o MAIS ANTIGO e `served_from_cache` = todas do cache — desde a
1.5.1; o acerto de KV vai ao coletor por `recordCache` e NÃO conta como ida à origem. `derived` é sempre `false`: o servidor não transforma
valores (README, "Behaviour and limits").

## Testes

### Quatro camadas (desde 03/12/2026, PR do 1.11.0)

O plano do portfólio de 29/11/2026, sobre o `@sbissoli/mcp-tool-tests` 0.5.0 (as funções vêm do
commons; aqui só as tabelas e o cliente). A tabela única é `tests/support/tool-cases.ts` (10 casos, um
`check` de CONTEÚDO por caso, `node:assert` para o gravador importar fora do vitest):

1. **Guarda de cobertura** — `tests/tool-coverage.test.ts` (no `npm test`): toda tool do `tools/list`
   tem caso, gravação da MESMA chamada, consulta de escolha (4a, `evals/fixtures/queries.ts`), pergunta
   de resposta (4b, `evals/answers.ts`) e caso amplo; toda tool com `limit` tem `offset`.
2. **Ao vivo** — `tests/live/tools-live.live.test.ts` + `tamanho.live.test.ts` (portões de tamanho e
   de teto, casos em `tests/support/casos-amplos.ts`), só com `INTEGRATION_TESTS=1`;
   `integration.yml` semanal no desktop. ~7 s.
3. **Reprodução** — `tests/tools/tool-replay.test.ts` (no `npm test`) contra
   `tests/fixtures/tools/<id>.json[.gz]`, escritas SÓ por `npm run fixtures:record [-- <trecho do id>]`
   (grava só quando o check passa ao vivo). ~340 KB: caso de indicador grava o
   `/definitions/indicators` inteiro (~71 KB comprimido); caso de geo unit, só as geo units (~6 KB) —
   desde a 1.11.1 o catálogo em memória baixa cada parte quando alguém a pede (era ~570 KB). Mutação provada em 03/12 (4 de 4): data MM/DD, aviso de
   país sem linhas calado, busca sem normalizar o hífen, página sem corte.
4. **Avaliações** — 4a `npm run eval` (API PAGA, só com ordem do dono); 4b `npm run eval:answers`
   (`claude -p` na assinatura, contra a produção; `--only <id>` para parte).

Cliente comum: `tests/support/chamar-tool.ts` (troca cache e catálogo em memória antes de CADA
chamada, senão a gravação do 2º caso sai vazia; `nomesDosParametros: { limite: "limit",
paginadores: ["offset"] }`). Valor muda a cada release da UIS: check afirma faixa/relação, e
código/nome/ordem exatos. Reprodução verde + ao vivo vermelho = a FONTE mudou (regravar depois de
entender).

### Os demais

`tests/` (vitest), todos offline. Os que guardam uma classe de defeito, e por quê (cada um
explica no cabeçalho):

- `surface-lock.test.ts` — a trava (próxima seção).
- `output-contract.test.ts` — `structuredContent` obedece ao `outputSchema` LISTADO, pelo
  `Client` do SDK; cliente que valida rejeita a resposta inteira quando não obedece.
- `classe-do-erro.test.ts`, `sem-iserror-literal.test.ts` — a classe do erro sai do TIPO da
  falha, nunca da frase; `isError: true` montado fora de `toToolError` nasce sem classe.
- `fronteira-de-palavra.test.ts`, `vocabulary.test.ts` — busca por fronteira de palavra, igual
  no D1 e na memória.
- `version-sync.test.ts`, `serverinfo-sync.test.ts`, `icon-sync.test.ts` — o que é declarado em
  vários lugares (versão, site, ícone) não pode discordar.
- `contagem-nos-textos.test.ts` — toda contagem de tools escrita para humano bate com a
  superfície real.
- `tamanho-do-catalogo.test.ts` — o tamanho do catálogo (indicadores, geo units, temas) se escreve SÓ em
  `src/uis/catalog-size.ts`, arredondado; READMEs e `package.json` o repetem. O par ao vivo
  (`live/tamanho-do-catalogo.live.test.ts`) reprova quando a fonte se afasta mais de 5%.
- `pacote-npm-readme.test.ts` — o pacote leva um README só (o npm empacota todo `README*`).
- `lhm-manifest.test.ts` — `lhm.plugin.json` é derivado da superfície, nunca mantido à mão.
- `retrieved-at-mais-antigo.test.ts` — resposta que junta partes (release do KV + dados; +
  catálogo no `fetch`) informa o instante MAIS ANTIGO, `field_sources` por parte e
  `served_from_cache` honesto (até a 1.5.0 saía o mais novo).

## Trava da superfície e impressão digital no registro

`surface.lock.json` (`@sbissoli/mcp-surface`) guarda duas seções, cada uma com a versão em que
foi travada e o sha256: `declarada` (initialize + tools + resources + templates + prompts, do
`buildServer`) e `semToken` (quem responde sem credencial em `POST /mcp` e
`POST /mcp/uso-proprio`, com `API_KEY` ausente e presente). A superfície se registra só
nela (`npm run surface:lock`), conferida contra o ar no deploy (`mcp-surface verificar`). **Mudou a superfície sem subir a
versão = teste vermelho, e o deploy não roda.** Fluxo: `npm version <nível>
--no-git-tag-version` → `npm run surface:lock` → commitar a trava e o `server.json` juntos.

**Desde a 1.3.2** o `server.json` publica, sob
`_meta["io.modelcontextprotocol.registry/publisher-provided"]["io.github.sidneybissoli/mcp-surface"]`,
o sha da `declarada` e o mapa de quem responde sem token em produção, com a sonda
`uis_search_indicators {"query":"literacy"}` (forma `mcp-surface/1`, SPEC.md do pacote). O
`surface:lock` termina com `mcp-surface registro`, que grava o bloco; o teste da trava reprova
`server.json` defasado — **fora do modo de escrita**, porque no `surface:lock` o arquivo de
teste roda antes do `registro`. Qualquer um confere de fora:
`node verify.mjs io.github.SidneyBissoli/uis-mcp-server` (script em `exemplos/` do pacote).

## CI

- `ci.yml` — push em `main` e PR: typecheck, testes, build, dump da superfície pelo stdio e
  `wrangler deploy --dry-run`.
- `deploy-worker.yml` — push em `main` **filtrado por caminho** (`src/**`, `package*.json`,
  `wrangler.jsonc`, `surface.lock.json`, o próprio workflow) e dispatch: testes ANTES do
  wrangler, deploy, versão hospedada = `package.json`, smoke de produção e
  `mcp-surface verificar` (o no ar = a trava). Sem os secrets da Cloudflare, o job se pula.
- `integration.yml` — camadas 2 e portões ao vivo (Testes → Quatro camadas), segunda 08:15 UTC,
  no executor `desktop-br`.
- `mcpscore.yml` — catraca de conformidade em dois jobs. `stdio`: o CÓDIGO DO PR, por
  `dist/cli.js`, piso 87 (medido em 08/10/2026; a diferença para o 88 do ilo é só o
  denominador, sem prompts aqui) — em PR, push e semanal. `remoto`: PRODUÇÃO, piso 100, no
  TÉRMINO do deploy (`workflow_run`), não no push — senão auditaria o código anterior — e
  toda semana.
- `publish.yml` — tag `v*`: npm (trusted publishing/OIDC) → espera o npm expor a versão →
  MCP Registry → `mcp-surface conferir-registro` (a entrada da versão × o ar, como um
  cliente). **Não cria a release do GitHub.**

## Release

1. `npm view uis-mcp-server version` é a versão publicada de verdade; numerar a partir dela.
2. Entrada no `CHANGELOG.md` cobrindo tudo desde a última PUBLICADA.
3. `npm version <patch|minor|major> --no-git-tag-version`. O hook `version`
   (`scripts/sync-version.mjs && git add -u`) espelha a versão em `server.json` (raiz e
   `packages[0]`), `lhm.plugin.json` e `src/config.ts`, e os põe em stage.
4. Se a superfície mudou: `npm run surface:lock`.
5. PR → merge em `main` → **`gh release create v<versão> --target main --generate-notes`**.
   Ele cria a tag pela API, e o push da tag dispara o `publish.yml`. **Nunca empurrar a tag
   sozinha:** o `publish.yml` não cria a release do GitHub, e a versão fica sem página — foi o
   que aconteceu com a 1.3.2 em 07/10/2026. Conserto sem republicar:
   `gh release create v<x> --verify-tag --generate-notes`.

O deploy do Worker não depende da tag: sai no push em `main` (caminhos acima).

## Pontos que mordem

- **Toda consulta de dados fixa `version=`.** A Data API fica atrás de um CloudFront com cache
  agressivo pela URL completa; a release corrente vem de `/versions/default` (KV, 24 h)
  (`src/uis/api.ts`, medições do mini-spike de 07/08/2026).
- **Teto da origem: 100.000 registros por consulta**, devolvido como HTTP 400 pedagógico com a
  contagem — repassado ao cliente. O servidor corta antes: 5.000 registros por resposta e 25
  indicadores por chamada, com erro explicativo; **nunca trunca em silêncio** (README).
- **Política de rede medida** (1.1.0, 27/09/2026): 35 s por tentativa, até 3 tentativas em 5xx,
  429 (respeitando `Retry-After`) e erro de rede, 45 s no total; timeout, 504, o 400 do teto e
  404 não são repetidos (`src/uis/upstream.ts`, README).
- **A data da UIS é DD/MM/AAAA.** `lastDataUpdate` "24/11/2026" (não há mês 24) e "12/11/2026" =
  "November 2026 Data Release" (medido 03/12/2026). Até a 1.10.0 o servidor lia MM/DD e servia
  2026-12-11, no futuro (`isoDateFromUis`, seed e cron com a mesma regra).
- **Resposta inteira estoura o cliente.** O Claude Code repassa ~80 mil caracteres; o
  `uis_get_data` devolvia até 5.000 registros de uma vez (~175 caracteres por linha, ~310 com notas
  = até 1,45 milhão). Desde a 1.11.0, páginas de 100 (máx. 200) com `total_rows`; o portão de teto
  ao vivo guarda.
- **A palavra do usuário não é a da UIS.** Substring sobre o nome devolvia ZERO para
  `enrollment`, `spending`, `preschool` (a UIS escreve `enrolment`, `expenditure`,
  `pre-primary`); medido no catálogo de 5.063 indicadores em 16/09/2026
  (`src/uis/vocabulary.ts`).
- **O catálogo envelhece; os dados não — por isso há cron.** Consultas de dados seguem a release
  padrão sozinhas; o catálogo só mudava com o seed manual e ficou de 03/09 a 03/12/2026 parado
  (~240 indicadores invisíveis à busca). Desde então o `scheduled` (`src/uis/catalog-refresh.ts`,
  segunda 07:00 UTC) o renova pelo `@sbissoli/mcp-catalog`: guarda de tamanho e troca numa
  transação. Falha = catálogo antigo mantido, execução vermelha no painel de Cron Triggers. O seed
  fica para D1 local e primeiro deploy.
- **Medir o mcpscore localmente engana:** em `wrangler dev` não há `CF-Connecting-IP`, todas as
  requisições caem no mesmo balde e o burst de 20 (`RATE_LIMIT.clientBurst`) estoura — o
  auditor lê como regra de segurança reprovada; e o TLS não se aplica a `http://localhost`
  (−5 pontos, não é regressão) (`ROADMAP.md`, "Duas armadilhas de medição local").
- **`npm install` no Windows apaga os campos `libc` do `package-lock.json`**, e o `npm ci` do
  Linux no CI quebra. Restaurar com `node C:\dev\skills\scripts\restore-libc.mjs <lock do HEAD>
  package-lock.json` antes de commitar.
- **O README do npm é o `README.md`** (inglês); o português é `LEIA-ME.md`, fora do prefixo
  `README*` de propósito (`tests/pacote-npm-readme.test.ts`).
