# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). Versões
seguem o `package.json` (espelhado em `server.json` e `src/config.ts` pelo hook
`version`). Uma versão = um deploy em `https://uis.sidneybissoli.com` e, desde
a 0.4.0, uma publicação no npm (`uis-mcp-server`, runtime stdio) e no MCP
Registry; a superfície de cada versão está travada em `surface.lock.json`.

## [Unreleased]

### Fixed

- **O catálogo passa a se renovar na segunda-feira, como documentado** (`0 7 * * MON`): na Cloudflare o dia `1` é domingo, e a renovação saía um dia antes. Nenhum dado servido estava errado. Guarda em `tests/cron-dia.test.ts`.

## [2.3.0] — 2026-12-18

### Fixed

- **O servidor anuncia o tamanho atual do catálogo.** As descrições de `uis_search_indicators`, `uis_list_geo_units` e `search`, as resources, a página inicial, os READMEs e o `package.json` diziam ~5.000 ou ~5.060 indicadores e 462 geo units; a UIS publica 5.556 e 467 (medido em 18/12/2026). Passam a dizer ~5.500 e ~470.
- **A resource de indicadores-chave dizia que ciência tem 12 indicadores: são 266.** As contagens por tema e por unidade foram medidas de novo. Os dados e a busca nunca dependeram desses números: o catálogo servido já era o atual.

### Added

- **Um lugar só para os tamanhos** (`src/uis/catalog-size.ts`), de onde os textos do servidor derivam, e duas guardas: `tests/tamanho-do-catalogo.test.ts` (READMEs e `package.json` dizem os mesmos números) e `tests/live/tamanho-do-catalogo.live.test.ts`, na integração semanal, que reprova quando a fonte se afasta mais de 5% do anunciado.

## [2.2.1] — 2026-12-16

### Changed

- **Descrições de `uis_search_indicators` e `uis_get_data` sem menção a outro servidor**: em vez de apontar o servidor irmão do ILOSTAT, dizem só que estatísticas gerais do mercado de trabalho não são cobertas. A política do Claude Connectors Directory pede descrições sem instrução sobre outras ferramentas.

## [2.2.0] — 2026-12-16

### Added

- **`annotations.title` em todas as tools**, igual ao `title` de cada uma. O Claude Connectors Directory lê o título ali (política do diretório, item 5E). O valor é copiado num ponto só (`mirrorTitleIntoAnnotations`, em `src/server.ts`), então os dois não divergem, e `search`/`fetch` entram junto.

### Changed

- **`PRIVACY.md` completa**: passa a dizer o que a telemetria por chamada grava (tool, desfecho e classe do erro, nomes dos parâmetros, país e organização da rede, idas ao UIS), sem IP nem conteúdo de consulta. O que se grava não mudou.
- **Sentinela dos `overrides` do npm**, pela peça comum (`@sbissoli/mcp-tool-tests` 0.6.0, `suiteDosOverrides`): o teste `overrides-sentinela.test.ts` reprova, dizendo qual remover, quando o terceiro consertou e um override ficou redundante, ou ninguém mais puxa a dependência. Todo remendo de terceiro passa a ter quem avise que pode sair (pedido do dono, 05/12/2026).
- **Removido o override `sharp`**: a sentinela, na estreia, mostrou que todo pacote que o puxa já pede dentro da faixa consertada; o miniflare passou a fixar o `sharp` 0.35.5, acima do piso 0.35.4 que o override garantia (GHSA-rgj7-g3m4-5g8c, libheif; override de 09/09/2026, "a remover quando o miniflare soltar pin novo"). Dev-only: sai o 0.35.6 que o override puxava e entra o 0.35.5 do pin, dentro da faixa consertada.
- **Removido o override `ws`**: a sentinela reprovou no PR do Dependabot #90 — o miniflare passou a fixar o `ws` 8.23.1, dentro da faixa consertada que o override garantia (`^8.23.0`, GHSA-37g9-w4hg-h9qr; override de 02/12/2026). Ninguém mais puxa o `ws` além do miniflare; dev-only: sai o 8.23.2 que o override levava à raiz e fica o 8.23.1 do pin, aninhado no miniflare.

## [2.1.0] — 2026-12-04

### Changed

- **Liga o contrato de proveniência 2.0** (`contractVersion: "2.0"` em `PROVENANCE_OPTIONS`,
  `src/config.ts`; tempo 2 do rollout aberto na 2.0.0). A medição de obtenção (`retrieval`: idas à
  origem, tentativas, anomalias superadas) sai da resposta — do `concise`, do `detailed`, do rodapé
  e do `_meta` — e fica só na telemetria (`blob11`/`double4`/`double5`, gravadas desde a 2.0.0 com a
  mesma medição). `contract_version` passa a `"2.0"`; as demais chaves da 1.3 (`revision`,
  `notices`, `field_sources`) não mudam. **Minor**: a chave removida já era declarada opcional no
  `outputSchema` desde a 2.0.0.
- Textos do servidor sem `retrieval`: a descrição do bloco no `outputSchema`, a resource
  `uis://guide/provenance` (o item `retrieval` saiu, e a descrição da resource), o README e o
  LEIA-ME.
- Testes: `tests/upstream.test.ts` e `tests/retrieved-at-mais-antigo.test.ts` conferem a mesma
  contagem de idas e tentativas, agora lida da linha de telemetria (ou do coletor) e com a
  ausência de `retrieval` no fio; `tests/telemetria-obtencao.test.ts` prova que a resposta sai sem
  `retrieval` (nem `unstable`/`http_5xx` no texto ou no `_meta`) enquanto a linha leva a medição;
  `tests/provenance-contrato.test.ts` prende a versão emitida em 2.0.

## [2.0.1] — 2026-12-04

### Changed

- **`search`/`fetch` medem a obtenção pela opção `withinCall` do `@sbissoli/mcp-search` 0.11.0,
  no lugar do Proxy local.** Na 2.0.0 o `record` que o pacote chama depois do handler rodava fora
  do coletor de rede, e entrou um Proxy sobre `registerTool` (`comColetorPorChamada`) para abrir o
  coletor um nível acima. O pacote agora aceita `withinCall`, que envolve o handler E o `record`;
  o servidor passa `withUpstreamCall` e o Proxy saiu. A telemetria grava a mesma medição
  (`tests/telemetria-obtencao.test.ts` segue verde sem o Proxy e falha sem o `withinCall`); a
  superfície MCP não muda.
- `@sbissoli/mcp-telemetry` 0.2.1: `ObtencaoMedida.anomalies` aceita `undefined` explícito, e a
  cópia campo a campo da medição antes de `colunasDeObtencao` (`src/analytics.ts`), que só existia
  por causa do tipo, saiu.

## [2.0.0] — 2026-12-04

### Changed

- **Bibliotecas do contrato de proveniência 2.0 (tempo 1: o fio não muda).** Subiu para
  `@sbissoli/mcp-provenance` 0.5.0, `@sbissoli/mcp-upstream` 0.5.3 e `@sbissoli/mcp-telemetry`
  0.2.0. O servidor continua emitindo o contrato 1.3, e toda resposta continua levando o
  `retrieval`. O que muda no `tools/list` é o schema publicado do bloco de proveniência:
  `retrieval` deixa de ser exigido e `contract_version` aceita também `"2.0"`. **Major** porque o
  schema do bloco deixou de garantir `retrieval` (quebra de contrato para quem valida pelo
  `outputSchema`), em preparação do contrato 2.0, que tira o diagnóstico de obtenção da resposta;
  as respostas em si saem iguais às da 1.11.1.
- **A telemetria passou a gravar a medição de obtenção** de cada chamada de tool nas posições fixas
  do portfólio (`colunasDeObtencao`): `blob11` = anomalias superadas (`"http_5xx:1"`), `double4` =
  idas à origem, `double5` = tentativas somadas; `double2`/`double3` gravam 0. Chamada que não foi
  à origem (cache, catálogo no D1, id recusado) e linhas de protocolo gravam `""`, 0, 0. A medição
  é a da própria chamada, lida dentro do coletor: em `withUsage` (`src/usage-wrap.ts`) para as
  `uis_*`; em `search`/`fetch`, o handler registrado pelo `@sbissoli/mcp-search` roda inteiro
  dentro do coletor (`comColetorPorChamada`, `src/tools/deep-research.ts`), para o `record` do
  pacote, chamado depois do handler, ainda enxergar a chamada. Provado em
  `tests/telemetria-obtencao.test.ts`.

## [1.11.1] — 2026-12-03

### Changed

- **Catálogo do stdio baixado por parte.** A primeira busca baixava indicadores, geo units e release
  juntos: listar países custava os ~2 MB de `/definitions/indicators` (medido em 03/12/2026: 2.008.271
  bytes, contra 39.992 das geo units). Agora cada parte baixa na primeira busca que precisa dela, e a
  release é comum às duas; falha ou resposta minguada de uma parte não prende as outras. As gravações
  da camada 3 caíram de ~574 KB para ~336 KB (as de geo unit, de 77 KB para 6 KB). Só o canal stdio
  muda; o Worker lê o D1.

## [1.11.0] — 2026-12-03

### Changed

- **`uis_get_data` pagina: até 200 registros por chamada (padrão 100), com `total_rows`, `has_more`,
  `next_offset` e `offset`**, em ordem estável (indicador na ordem pedida, geo unit, ano). Achado pelo
  portão de teto da camada ao vivo (03/12/2026): a tool devolvia a seleção inteira de até 5.000
  registros — 4.685 registros (4 indicadores, todos os países, 2017–2024) eram 870 mil caracteres,
  1,45 milhão com `include_footnotes`, onze a dezoito vezes os ~80 mil que o Claude Code repassa; o
  modelo lia uma fração cortada sem aviso. Seleção acima de 5.000 continua recusada com a contagem.
  Superfície nova (parâmetros e campos), daí a minor.

### Fixed

- **`last_data_update` era lido como MM/DD/AAAA; a UIS publica DD/MM/AAAA.** Medido na fonte em
  03/12/2026: 12 indicadores trazem "24/11/2026" (não há mês 24) e "12/11/2026" é a "November 2026 Data
  Release" — que o servidor servia como 2026-12-11, uma data no futuro (e "24/11/2026" como
  "2026-24-11"). `isoDateFromUis` lê DD/MM e devolve null para data que não existe; seed e cron usam a
  mesma regra, então o D1 se corrige na próxima renovação do cron.

### Added

- **Testes em quatro camadas** (plano do portfólio, sobre o `@sbissoli/mcp-tool-tests` 0.5.0 e o
  `@sbissoli/mcp-evals` 0.4.0): guarda de cobertura derivada do `tools/list`; 10 casos com conteúdo
  conferido (`tests/support/tool-cases.ts`) ao vivo (`integration.yml`, semanal) e em reprodução no
  `npm test` contra as respostas gravadas da UIS (`npm run fixtures:record`, ~570 KB); portões de
  tamanho e de teto ao vivo; perguntas de resposta (`npm run eval:answers`, `claude -p` contra a
  produção). Mutação provada: data MM/DD, aviso de país sem linhas calado, hífen sem normalizar e
  página sem corte reprovam a reprodução.
- **Cron semanal de renovação do catálogo D1** (segunda 07:00 UTC, `scheduled` em `src/index.ts`,
  `src/uis/catalog-refresh.ts`). O catálogo só mudava com o seed manual e estava parado desde
  03/09/2026 (release 20260507): a UIS publicava 5.302 indicadores e 467 geo units contra ~5.060 e
  462 servidos (sonda de 03/12/2026). O Worker baixa as mesmas quatro respostas do seed e troca as
  três tabelas num `db.batch` pelo `@sbissoli/mcp-catalog` 0.1.0 (guarda de tamanho: resposta
  minguada não substitui o catálogo; uma transação só); sem as definições do Data Browser, recusa
  (todo `framework_id` viraria NULL). O `name_lc` sai normalizado, como a busca compara desde a
  1.10.0. Medido com a UIS real: 5.781 comandos num batch, 18 ms de conversão, 0,4 s ao todo. Só o
  Worker muda.

## [1.10.0] — 2026-12-03

Achados da SONDA de 03/12/2026 (passo 0 das quatro camadas de teste: as cinco tools chamadas em
produção com argumentos plausíveis e errados, e a resposta lida). Minor porque a description do
`search` mudou (superfície publicada).

### Corrigido

- **A grafia da própria UIS dava zero na busca.** `uis_search_indicators "pre-primary"` e
  `"out-of-school"` respondiam 0 (enquanto `"out of school"` achava 131), e a dica do zero mandava
  escrever justamente `pre-primary`; `uis_list_geo_units "Guinea Bissau"` não achava Guinea-Bissau.
  A consulta já trocava hífen por espaço (`queryTerms` do `@sbissoli/mcp-search`), mas o D1
  comparava com o `name_lc` gravado só em minúsculas, com o hífen — 1.466 dos 5.302 nomes de
  indicador são hifenizados. O SQL agora compara o `name_lc` com hífen e travessão como espaço
  (vale já, sem regravar o D1), o seed grava `name_lc` na forma da consulta
  (`scripts/nome-comparavel.mjs`, preso ao pacote por teste) e o catálogo em memória (stdio) usa
  a mesma normalização. Provado em SQLite de verdade contra o `name_lc` antigo e o novo, com
  mutação (`tests/fronteira-de-palavra.test.ts`).
- **País ou indicador que existe e não trouxe linha sumia calado.** `uis_get_data` com BRA + ARG
  em 2018–2024 devolvia só o Brasil (a UIS publica CR.1 da Argentina só em 2010), e o resultado
  passava por completo. Agora cada código pedido sem linha ganha um aviso em `warnings`; o
  inexistente segue só com o aviso da fonte.
- **Intervalo de anos invertido** (`start_year` 2024, `end_year` 2018) ia à UIS e voltava vazio com
  a dica de conferir os códigos, que estavam certos. Agora é erro pedagógico, sem ida à fonte.
- **Página além do fim** (`offset` 500 num total de 15) voltava vazia sem dica, nas duas listas;
  agora diz o total e manda paginar do 0. `uis_list_geo_units` sem resultado ganha dica de como
  procurar.
- **`search` prometia "Portuguese or English"** e `"alfabetização"` devolvia lista vazia: o catálogo
  da UIS só tem nomes em inglês. A description agora diz "English" (`queryLanguages` do
  `@sbissoli/mcp-search` 0.10.0).

### Fica para a próxima

- O catálogo do D1 é de 03/09/2026 (release `20260507`): a UIS publica hoje 5.302 indicadores e
  467 geo units contra ~5.060 e 462 servidos. A renovação vira cron (item seguinte do ROADMAP),
  que também regrava o `name_lc` normalizado — até lá, `"Cote d'Ivoire"` sem acento só casa no
  stdio.

### Changed

- **A leitura do envelope para a telemetria passa a vir do `@sbissoli/mcp-telemetry` 0.1.0**
  (mcp-br-commons): os sete servidores copiavam o mesmo `src/envelope.ts`, e as cópias divergiam.
  Ganha o PRAZO da leitura medido no senado em 01/12/2026: o `subscriptions/listen` do protocolo
  2026-07-28 deixa o stream aberto, e a leitura em `waitUntil` era cancelada pela Cloudflare,
  perdendo a linha de telemetria. `src/envelope.ts` vira adaptador (a regra de classe daqui ligada
  ao pacote, mesmos nomes); os testes do envelope passam sem alteração. Só o Worker muda.

## [1.9.0] — 2026-10-27

Renumerada de 1.8.1 (nunca publicada) para 1.9.0: a superfície publicada mudou (descrições no `outputSchema`), e pela convenção do repositório isso é versão minor.

### Corrigido

- **Toda propriedade de primeiro nível dos `outputSchema` agora tem `description`.** Regra
  nova do `mcpscore` 1.29 (`tools_output_properties_documented`): eram 22 sem descrição —
  paginação e listas das três tools `uis_*` e o `attribution` do envelope de proveniência
  (que é a lista dos `source_url` dos blocos, não um texto de crédito). Produção estava em
  180/181 e o gate pós-deploy (piso 100) vermelho desde 27/10. Só descrição muda; nenhum
  campo, tipo ou valor.

### Mudado

- **Smoke pós-deploy: tool que falhou com a fonte de pé é chamada de novo antes de ser
  julgada** (`@sbissoli/mcp-live-source` ^0.4.0, dev; só o lock e esta nota mudam aqui).
  Decisão do dono em 22/10/2026 sobre uma medição no bcb: a sonda mínima respondia do cache
  enquanto pedidos pesados caíam por timeout, e checks saíam vermelhos "com a fonte no ar"
  numa rodada e verdes na seguinte. Agora `verificar` repete a chamada uma vez: passou na 2ª
  = soluço da origem (aviso `Fonte indisponível`); falhou de novo = vermelho. Fonte fora na
  sonda, erro esperado e asserção que lança não repetem.
- **Smoke pós-deploy: fonte fora NÃO é deploy quebrado.** `scripts/smoke-mcp.mjs` passa a
  decidir pelo `criarSmoke` do `@sbissoli/mcp-live-source` 0.3.0 (devDependency nova), não
  por frase. Defeito medido em 22/10/2026 nos irmãos: o bcb reprovou duas reexecuções com o
  SGS em 502 e o ibge ficou vermelho com o Worker na versão certa e o IBGE recusando
  conexões de parte das nuvens — o painel abriu "Deploy FALHOU" para deploy que não falhou.
  O smoke só vê o que viaja no fio (`isError` + texto; a classe do erro da origem não
  viaja). Agora: tool com `isError` inesperado → sonda direta na Data API (`createUpstream`
  sem retry, 8 s) → fonte fora = `::warning title=Fonte indisponível`, saída 0; fonte
  servindo = vermelho com o texto da tool. Asserção que lança (HTTP, JSON-RPC, contrato)
  continua defeito do deploy e sai vermelha sem sondar. Duas sondas, mesmo host
  (`api.uis.unesco.org`): `release` (`/versions/default`, corpo com `version`) e `dados`
  (`/data/indicators?indicator=CR.1&geoUnit=BRA&start=2015&end=2015`, corpo com `records`);
  `SMOKE_SONDA_RELEASE` / `SMOKE_SONDA_DADOS` apontam cada uma para outro lugar. Só
  `uis_get_data` e o `fetch` (amostra) as nomeiam; `uis_search_indicators`,
  `uis_list_geo_units`, a paginação e o `search` leem o D1 e declaram `sondas: []`. Erros
  pedagógicos (`>25` indicadores, `fetch` de id desconhecido) viram `esperaErro: true`.
  Cobertura mantida: rota pública `/mcp`, contrato de sessão, `initialize`, `tools/list` =
  `/status.tool_names` e as mesmas chamadas e asserções de antes; `fetch` e `uis_get_data`
  ficam "não medidos" (não vermelhos) quando o `search`/`uis_search_indicators` de que
  dependem falhou. Novo `--sonda`: só pergunta à UIS se ela está servindo (sai 0/2) — para
  ler um deploy vermelho. Conclusão e anotações vão ao `$GITHUB_STEP_SUMMARY`. Provado
  contra a produção (todas as verificações verdes), `--sonda` com as duas sondas servindo e
  com uma sonda desviada para porta fechada saindo 2.

## [1.8.0] — 2026-10-15

Dois achados da varredura de 29/09/2026 (ideias de leitores). Minor porque o `outputSchema` de
`uis_get_data`, a descrição dela, as instructions e o guia mudaram (trava regravada).

### Mudado

- **`magnitude` e `qualifier` saem em TODA linha de `uis_get_data`, `null` quando a UIS não
  publica a marca.** Até a 1.7.0 a linha omitia as chaves ausentes, contra a regra do
  portfólio (normalização nunca omite chave; `null` é a informação de que a fonte não
  publicou). O `outputSchema` passa a declarar a linha — `indicator`, `geo_unit`, `year`,
  `value` (número ou `null`), `magnitude` e `qualifier` (texto ou `null`), obrigatórios — em
  vez de `z.record` livre; `footnotes` continua só com `include_footnotes`. Novo teste no
  percurso do cliente: registro magro leva as duas chaves `null`, e linha sem elas no fio é
  reprovada.
- **Unidade: o servidor diz que a fonte não a publica, em vez de inventar um campo.** Medido em
  15/10/2026 em `/definitions/indicators` (5.063 indicadores): nem a definição nem o registro
  trazem unidade. O fim do nome entre parênteses é unidade na maioria (`%` 2.358, `number` 954,
  `years` 42, `millions` 40…), mas não sempre — índices de paridade (`GPIA` 902, `LPIA` 368,
  `WPIA` 171, `NPIA`, `DPIA`, `LTPIA`), tipo de estimativa (`UIS estimate`, `modelled data`),
  nível de ensino — e 91 nomes não têm parêntese. Extrair um `unit` dali seria publicar
  palpite como campo. A descrição de `uis_get_data`, as instructions e o guia
  (`uis://guide`, "Reading the codes") passam a dizer isso.

## [1.7.0] — 2026-10-15

Tempo 2 do contrato de proveniência 1.3: o que a 1.5.1 passou a ACEITAR no esquema passa a
SAIR nas respostas, sete dias depois, como manda o rollout em dois tempos. Minor porque a
descrição de `uis_get_data` e as instructions mudaram (trava regravada); as chaves e os
esquemas das tools não mudaram.

### Mudado

- **O servidor emite o contrato 1.3.** O bloco `concise` leva `revision` em toda resposta
  (`current`, com a nota de que uma release nova da UIS revisa anos passados) e `notices`
  quando os registros têm footnote ou flag — ausente, e não vazio, quando não há. `derived`
  nunca: o servidor não transforma valores. O rodapé ganha a linha dos avisos só quando há
  aviso; `current` não ganha linha.
- **As flags dos registros viram frase legível nos `notices`**, com o sentido que a OpenAPI da
  UIS Data API dá a cada código (`Magnitude`, `Qualifier`), em vez de `Magnitude NA: 1
  record(s)`: "1 value is not applicable to the reporting country (shown as 0)", "2 values are
  UIS estimates" — NIL, NA, SUPP, LOWREL, INCLUDED, INCLUDES, NAT_EST, UIS_EST. Código fora do
  enum publicado sai cru, marcado "(code not documented by UIS)". As footnotes seguem como
  estavam (`Source (Data sources): 3 record(s)`).
- **Descrição de `uis_get_data` e instructions corrigidas:** diziam que `magnitude` e
  `qualifier` contam "como o valor foi obtido". Só o `qualifier` diz isso; o `magnitude` diz o
  que o número exibido significa (um 0 pode ser zero de verdade ou "não se aplica"; um branco
  pode ser retido a pedido do país ou contado em outra cifra).
- O guia `uis://guide/provenance` descreve `revision` e `notices`.

## [1.6.0] — 2026-10-13

Visibilidade (ação `geo:uis-mcp-server`, aprovada em 05/10/2026): a sigla "UIS" é opaca, e
a busca por "UNESCO education statistics MCP" achava o ator da Apify e o `uisapi`, não este
servidor.

### Mudado

- **Título de exibição: "UNESCO UIS Education Statistics MCP"** (era "UNESCO UIS — Education,
  Science & Culture Statistics (provenance-first)"), no handshake (`serverInfo.title`), no
  `server.json` (MCP Registry) e no `lhm.plugin.json` (LobeHub). Muda a superfície declarada:
  trava regravada. `tests/serverinfo-sync.test.ts` agora prende os três títulos juntos. O
  mesmo nome abre o README/LEIA-ME e a descrição do npm.
- README e LEIA-ME: link para `/examples` e duas linhas novas na comparação (`unesco-mcp` e o
  ator da Apify), medidas em 13/10/2026.

### Adicionado

- **Página `/examples`** no domínio próprio: três perguntas (matrícula no ensino superior,
  alfabetização de jovens por sexo, gasto público em educação como % do PIB) com o caminho de
  ferramentas e um trecho do que voltou — rodadas em produção em 13/10/2026, release da UIS
  `20260507-91260335` nomeada na página —, dados estruturados `FAQPage` e comparação medida no
  mesmo dia com o ator da Apify (não existe um servidor MCP dedicado da Apify para a UIS: é um
  ator raspador, pago por resultado, exposto pelo servidor MCP geral da Apify), `unesco-mcp`,
  `global-education-mcp` e os clientes `uisapi`/`unesco-reader`. Listada no `sitemap.xml` e
  linkada da landing. Guarda: `tests/examples.test.ts` (código citado existe no catálogo; rota
  no sitemap, na landing e antes da auth).

## [1.5.1] — 2026-10-08

Conserto de contrato de proveniência (§3, `retrieved_at` e `field_sources`). Duas tools
juntavam partes extraídas em momentos distintos e informavam o instante da parte MAIS NOVA:

- `uis_get_data` junta a release corrente (`/versions/default`, quase sempre do KV, com até
  24 h — é dela que saem `data_vintage` e `dataset.version`) com os dados buscados agora. O
  `retrieved_at` era o dos dados, `served_from_cache` saía `false` fixo e o instante da
  release, devolvido por `getDefaultRelease`, era descartado. Medido em produção em
  08/10/2026: `retrieval.requests: 1` (release do KV) e `retrieved_at` = agora, sem
  `field_sources`.
- `fetch` (Deep Research) com amostra junta ainda a linha do catálogo (seed — semanas ou
  meses: título, anos, contagem de registros, e o recorte da amostra sai de `year_max`) e
  fazia o mesmo.

### Corrigido

- Nas duas, o `retrieved_at` do bloco passa a ser o **mais antigo** entre as partes;
  `served_from_cache` é `true` só se todas vieram do cache; e `field_sources` traz uma
  entrada por parte (campos que ela produziu, URL, `data_vintage`, instante próprio e se
  veio do cache). O servidor emite o contrato 1.2, então `field_sources` sai também no
  `concise`. A citação continua embutindo a data de extração da URL citada (a dos dados).
- O acerto de KV da release e a linha do catálogo entram no coletor do
  `@sbissoli/mcp-upstream` por `recordCache` (não contam no `retrieval` — acerto de cache não
  é ida à origem); `uisProvenance` monta as sub-fontes por `call.fieldSource`, com o instante
  declarado pela parte como piso fora de um coletor.
- A resource `uis://reference/provenance`, README e LEIA-ME explicam o caso misto.

Inalterados: `tools/list`, as tools de catálogo e `search` (uma parte só), licença
CC BY-SA, `derived: false`.

### Testes

- `tests/retrieved-at-mais-antigo.test.ts`: release do KV + dados (topo = release,
  `field_sources` com os dois instantes, `served_from_cache` honesto, `retrieval` conta só a
  ida de dados, também no `concise` e fora de um coletor); KV frio (duas idas, nada do
  cache); `fetch` com seed + KV + amostra (topo = seed, três sub-fontes, a release do seed
  visível); todas as partes do cache → `served_from_cache: true`. Seis dos oito casos
  falham no código da 1.5.0.
- `tests/provenance-contrato.test.ts`: o texto deixa de dizer que o uis não funde
  sub-fontes; o caso agora prende a regra do bloco de uma parte só.

## [1.5.0] — 2026-10-08

Contrato de proveniência: tempo 2 do rollout da v1.2 e tempo 1 da v1.3
(`@sbissoli/mcp-provenance` 0.4.0, contrato §8). **O que o leitor recebe não muda**: este
servidor nunca funde sub-fontes, então o bloco `concise` e o rodapé de texto saem byte a
byte iguais; só o `contract_version` do bloco `detailed` passa de 1.1 a 1.2.

### Alterado

- O servidor passa a emitir o contrato **1.2** (`contractVersion` em `PROVENANCE_OPTIONS`).
  A resource `uis://guide/provenance` lê a versão do contexto de proveniência, não do
  padrão da lib.
- `@sbissoli/mcp-provenance` `^0.4.0` e `@sbissoli/mcp-upstream` `^0.4.2`.
- O `outputSchema` de toda tool declara as quatro chaves opcionais da v1.3 (`notices`,
  `derived`, `derivation_note`, `revision`), vindas verbatim do pacote — no dia em que o
  servidor ligar a 1.3, os conectores já guardam um esquema que as aceita.
- Todo bloco canônico carrega `revision: { status: "current", note }`, com a nota
  reaproveitando o que o servidor já diz sobre releases da UIS reverem anos passados. Não
  sai no fio enquanto o servidor emitir menos que 1.3. `derived` segue `false` (tratamento
  do CC BY-SA inalterado).
- Textos escritos à mão deixam de fixar uma versão do contrato ("contract v1.1"): a
  descrição do `outputSchema` de proveniência, README/LEIA-ME e comentários do código.
- Superfície declarada nova: trava, `server.json` e `lhm.plugin.json` regravados.

### Testes

- `tests/provenance-contrato.test.ts`: a versão emitida é a escolhida pelo servidor (e a
  resource a mostra); ligar a 1.2 deixa `concise` e rodapé byte a byte iguais aos da 1.1;
  o bloco canônico carrega a `revision` decidida; uma prévia do que a 1.3 vai mostrar
  (avisos de qualifier/magnitude da UIS no `concise` e no rodapé); o esquema LISTADO de
  toda tool aceita um bloco 1.3 completo, `concise` e `detailed`.

## [1.4.0] — 2026-10-08

Em que versão está cada número. Um leitor do artigo do bcb no dev.to (Daniel Oliveira,
sobre os dados XBRL da SEC) apontou que o servidor tem de dizer se o número é revisável.
Medido aqui: toda consulta já fixa a release da UIS e o `data_vintage` a nomeia, mas o
texto só dizia que "a mesma consulta devolve os mesmos números até a UIS publicar outra" —
não que a release nova pode rever anos passados.

### Alterado

- `uis_get_data` e as `instructions` dizem que todo valor é o da release nomeada no
  `data_vintage`, que uma release nova pode rever anos passados (dado nacional novo,
  reestimação), e que `qualifier`/`magnitude` dizem como o valor foi obtido (ex.:
  estimativa da UIS).
- Superfície declarada nova: trava, `server.json` e `lhm.plugin.json` regravados.

## [1.3.2] — 2026-10-07

A impressão digital da superfície passa a ir **na entrada do MCP Registry**, para o
cliente conferir. **Nenhuma tool, resource ou resposta muda** — o sha da superfície
declarada é o mesmo travado em 1.3.0 (`5478ce4b7500`).

### Adicionado

- `server.json` publica, sob `_meta["io.modelcontextprotocol.registry/publisher-provided"]`,
  o sha256 da superfície declarada e quem responde sem credencial no endpoint
  publicado (forma `mcp-surface/1`, SPEC.md do `@sbissoli/mcp-surface` 0.5.0). Um host
  pode recalcular na primeira conexão e recusar, ou pedir nova aprovação, se divergir.
  Ideia de dois leitores do artigo do replay (Mike Dabydeen e Valentina Koniukhova, dev.to).
- `npm run surface:lock` grava o bloco (`mcp-surface registro`); o teste da trava
  reprova `server.json` que publique outra coisa que a trava.
- `publish.yml`: depois do `mcp-publisher publish`, `mcp-surface conferir-registro` lê
  a entrada desta versão no registro e a compara com o endpoint no ar, como um cliente
  faria, sem ler a trava.
- README / LEIA-ME: como conferir por conta própria (`verify.mjs`, sem dependência).

## [1.3.1] — 2026-10-06

Versão **patch**, só dependências: SDK do MCP 2.1.0 → 2.3.0 e `agents`
0.24.0 → 0.26.0. Nenhuma resposta e nenhum esquema mudam (a trava de
superfície passou sem regravar).

### Segurança

- **GHSA-6qxp-vccf-f47h (high) em `@modelcontextprotocol/client`
  2.0.0–2.1.0** ("OAuth client could send credentials to an authorization
  server chosen by the MCP server"): o `client` sobe a 2.3.0. Aqui ele é
  devDependency, importado só pelos testes (nenhum `src/` de runtime), sem
  OAuth — o pacote publicado nunca o carregou.
- `source-map-js` 1.2.1 → 1.2.2 (GHSA-68fv-2mgg-jv7q), só de
  desenvolvimento.

### Alterado

- **`@modelcontextprotocol/server` 2.1.0 → 2.3.0 e `agents` 0.24.0 →
  0.26.0**, no mesmo diretório; `wrangler` 4.147.0. O `agents` ainda declara
  o SDK 2.0.0 como peer exato; com o `legacy-peer-deps` do `.npmrc` os dois
  resolvem a MESMA cópia 2.3.0 — conferido em runtime antes do merge.

## [1.3.0] — 2026-10-05

Versão **minor**: proveniência `@sbissoli/mcp-provenance` 0.3.0 (contrato
v1.2) no **tempo 1** — o servidor passa a DECLARAR a v1.2 no `outputSchema`,
mas continua EMITINDO a v1.1. Nenhuma resposta de tool muda, byte a byte;
ligar a emissão da 1.2 é o tempo 2. A diferença de superfície são 15 nós de
schema, três em cada uma das cinco tools com `outputSchema`, travada em
`surface.lock.json`, registrada em `baselines/surface-stdio-1.3.0.json`
(contra `surface-stdio-1.2.0.json`: só esses nós) e espelhada em
`lhm.plugin.json`. Entra também o server card, acumulado desde a 1.2.2.

### Alterado

- **Proveniência 0.3.0 (contrato v1.2) no tempo 1.**
  `@sbissoli/mcp-provenance` ^0.2.0 → ^0.3.0 e `@sbissoli/mcp-upstream`
  ^0.3.0 → ^0.4.0 (lock só toca os dois pacotes; cópia única da
  proveniência). O `outputSchema` declara a chave opcional `field_sources` no
  bloco concise, `served_from_cache` opcional em cada item de `field_sources`,
  e o `contract_version` do bloco detailed passa de `const: "1.1"` a
  `enum: ["1.1", "1.2"]`. O contexto de proveniência continua no padrão
  (`contractVersion` "1.1"), `retrieved_at` é calculado como antes e nenhum
  `field_sources` passa a ser preenchido: as respostas são as mesmas da 1.2.2.
- A resource `uis://reference/provenance` cita a versão que o servidor
  **emite**, lida do contexto (`provenance.contractVersion`), e não mais a
  constante do pacote. O texto continua "contract v1.1"; o vínculo fica certo
  para o tempo 2.

### Adicionado

- **`/.well-known/mcp/server-card.json`** — antes 404. O card que scanners de
  diretório (Smithery) leem quando a varredura do `/mcp` não completa, montado
  pelo gerador comum `@sbissoli/mcp-surface/card` 0.3.0 a partir do
  `initialize` e das listas reais do mesmo `buildServer` do `/mcp` (forma da
  Smithery: `serverInfo` com a versão), com `authentication.required` lido da
  seção `semToken` do `surface.lock.json`. Público, antes da auth e do rate
  limit. `prompts` fica fora do card: o servidor não serve `prompts/list`.
  `tests/server-card.test.ts` prova que o card normalizado tem o mesmo sha256
  da seção `declarada` da trava.

### Testes

- **O contrato de saída tem forma de cliente** (ideia de leitor,
  https://dev.to/arhancanli/comment/3g4i4), e com isso cai uma armadilha que
  `tests/output-contract.test.ts` tinha: cada caso abria um `Client` novo e
  chamava `callTool` sem `listTools` antes, e o `Client` só valida contra o
  schema que tem em cache do `tools/list` — **a validação do cliente estava
  desligada**. Quem validava era um `CfWorkerJsonSchemaValidator` nosso, sobre
  um `structuredContent` serializado à mão. Agora o servidor de verdade
  (`buildServer`) é interrogado pelo `Client` do SDK pelo
  `@sbissoli/mcp-surface/cliente` 0.2.0, comum aos sete servidores: `tools/list`
  antes do `tools/call`, toda mensagem passada por JSON como na rede, e o
  resultado reprovado contra o schema **listado**, como a sessão do usuário
  reprovaria.
- Entram controles negativos em `uis_search_indicators` (resultado quebrado no
  fio tem de reprovar, com a armadilha do `tools/list` fixada como veredito), e
  o campo a mais é provado onde o schema fecha o objeto (cada item de
  `indicators`; o nível de cima é aberto). Eles substituem o teste do "schema
  desonesto", que usava o validador nosso.

Os itens de testes não mudam a superfície: só testes e dependência de
desenvolvimento.

## [1.2.2] — 2026-10-02

Versão **patch**, só de empacotamento: a 1.2.1 levou o README novo ao npm, mas
a página do pacote passou a exibir o README em **português**
(`readmeFilename: README.pt-BR.md`). O npm empacota SEMPRE todo `README*` da
raiz, ignorando o campo `files` (a negação `!README.pt-BR.md` foi testada e não
funciona), e entre os dois escolheu o traduzido. Superfície inalterada.

### Corrigido

- **O par em português passa a se chamar `LEIA-ME.md`**, fora do padrão
  `README*`: o tarball leva só o `README.md`. Links do README em inglês e o
  teste de paridade apontam para o nome novo.
- Teste novo `tests/pacote-npm-readme.test.ts`: roda `npm pack --dry-run` e
  exige exatamente um README no pacote, o `README.md` (falha no layout antigo).

## [1.2.1] — 2026-10-02

Versão **patch**, só de documentação: leva ao npm o README novo (a página do
pacote mostra o README da última release). Nenhuma tool, resource, parâmetro,
campo ou mensagem muda — a superfície é a da 1.2.0 (`surface.lock.json`
inalterado).

### Documentação

- **README em inglês, com par em português** (`README.pt-BR.md`), no molde do
  `ilo-mcp-server` (#28). "UNESCO Institute for Statistics (UIS)" e "UIS Data
  API" por extenso; saem as notas internas do projeto.
- **Comparação com as alternativas**, versões medidas em 2026-10-02: uisapi
  0.1.1 (R), unesco-reader 3.1.1 (Python), global-education-mcp 0.4.0, clientes
  WDI do Banco Mundial, os arquivos em lote da UIS e a Data API. SDMX entra só
  como aposentado: a UIS declarou o fim de vida da API SDMX em 2020-06-23 e o
  endpoint responde 404.
- Teste de paridade pt/en (`tests/contagem-nos-textos.test.ts`): os dois
  READMEs citam as mesmas tools e resources e têm o mesmo esqueleto de seções.

## [1.2.0] — 2026-10-02

Versão **minor**: a superfície muda em dois nós — o `inputSchema` de `search` e
de `fetch` passa a declarar `additionalProperties: false`. A diferença está
travada em `surface.lock.json`, registrada em `baselines/surface-stdio-1.2.0.json`
(contra `surface-stdio-1.1.0.json`: 2 diferenças, essas duas) e espelhada em
`lhm.plugin.json`. Nenhuma outra tool, parâmetro, campo ou mensagem muda.
Entram também a telemetria do canal hospedado e a trava de CI da superfície,
acumuladas desde a 1.1.0 (última publicada no npm).

### Adicionado

- **Impressão digital da superfície: mudou sem subir a versão = build vermelho
  e deploy recusado** (`@sbissoli/mcp-surface`). `surface.lock.json` trava o
  sha256 de `initialize` (instructions, capabilities, identidade sem a versão)
  + tools/resources/templates/prompts e, numa segunda seção, QUAIS MÉTODOS
  RESPONDEM SEM TOKEN em `/mcp` e na rota privada, com e sem `API_KEY`.
  `tests/surface-lock.test.ts` fica vermelho se a superfície mudar sob a mesma
  versão, e `npm run surface:lock` se recusa a regravar. O deploy, que já
  rodava os testes antes do wrangler, termina conferindo o endpoint no ar
  contra a trava (`mcp-surface verificar`). Proposta de um leitor (dev.to,
  3g5m4 e 3g607); molde no bcb-br-mcp.

### Corrigido

- **`search`/`fetch` descartavam em silêncio a chave que não existe.** O
  conserto de 11/09/2026 (parâmetro desconhecido é RECUSADO, nunca tirado)
  cobriu as três `uis_*`, mas os dois esquemas do contrato Deep Research vêm
  de `@sbissoli/mcp-search`, que os montava com `z.object`: `search` com
  `{query, year: 2020}` respondia a busca sem o ano, sem aviso. Com
  `@sbissoli/mcp-search` 0.9.0 os dois são `z.strictObject`, publicam
  `additionalProperties: false` e a recusa nomeia a chave. A varredura de
  `tests/output-contract.test.ts` deixa de olhar só as `uis_*` e passa a
  cobrir toda tool anunciada, com um caso de `search` recusando `year`.
- **Toda falha da origem era gravada como erro de classe `contrato`.** Medido
  em 30/09/2026 rodando o classificador sobre o texto que `toToolError` monta:
  timeout, rede, abort, 429, 5xx, 4xx, 404 e corpo que não é JSON saíam
  `contrato`, porque o sufixo "…not an invalid query…" casa `\binvalid` no
  ramo de contrato — e `contrato` fica fora da taxa de erro do painel, então a
  queda da UIS sumia da saúde. Agora `UisUpstreamError` nasce com a classe
  (404 → `nao_encontrado`, o resto → `fonte`), ela viaja numa chave-símbolo
  que não é serializada, e o hook a lê antes da frase. Mesmo conserto do
  bcb-br-mcp (#45) e do ilo-mcp-server. Gate em `tests/classe-do-erro.test.ts`.

## [1.1.0] — 2026-09-27

Versão **minor**: a superfície muda num nó só — o `provenance` do `outputSchema`
das 5 tools deixa de ser `{}` e passa a ser a forma publicada pelo contrato
v1.1 (`baselines/surface-stdio-1.1.0.json` contra `surface-stdio-1.0.0.json`,
gravado nesta versão como primeiro baseline stdio: 11 diferenças, todas no
`provenance` e na descrição do recurso `uis://reference/provenance`).

### Adicionado

- **Fetch comum com timeout, retry e diagnóstico de origem** (`src/uis/upstream.ts`,
  sobre `@sbissoli/mcp-upstream` 0.3.0). Até a 1.0.0 nenhuma das três idas à
  UIS (release corrente, dados, catálogo em memória do stdio) tinha timeout,
  retry ou `AbortSignal`. Política **medida** contra a API viva em 27/09/2026
  (release 1,1 s; consulta pequena 0,8 s; cinco indicadores inteiros 2,9 s e
  3,5 MB; o 400 do teto de 100k registros chega em 0,9 s — a UIS conta antes
  de servir; nenhum 504 observado): 35 s por tentativa (acima dos 29 s do API
  Gateway da AWS que está na frente da UIS), até 3 tentativas em 5xx, 429 com
  `Retry-After` e falha de rede, backoff 1 s → 4 s, 45 s por chamada. Timeout,
  HTTP 504, o 400 pedagógico e 404 não repetem; 200 que não é JSON não repete
  (paridade — nunca medido na UIS).
- **`retrieval` no bloco de proveniência** (contrato v1.1, `@sbissoli/mcp-provenance`
  0.2.0): idas, tentativas, anomalias superadas e `unstable`, medidos por
  chamada — o coletor abre em `withUsage` para as tools `uis_*` e nos próprios
  handlers de `search`/`fetch`. `null` quando nada foi à UIS (catálogo D1,
  release em cache). Os três downloads paralelos do catálogo do stdio contam
  como 3 idas na primeira busca.
- `tests/upstream.test.ts` (18 testes): política, tradução do erro e a
  contagem pelo servidor inteiro, com o backoff calado e contado.

### Alterado

- **Timeout e falha de rede viram erro legível**, não exceção crua: antes o
  `TypeError` do fetch escapava como erro JSON-RPC e a telemetria o gravava
  como `defeito`; agora é `UisUpstreamError` com status 0 ("upstream
  unreachable … retrying later may succeed"), classe `fonte`. O erro genérico
  do catálogo em memória ("UNESCO UIS catalogue HTTP …") vira o mesmo erro.
- `UisUpstreamError` passa a viver em `src/uis/upstream.ts` (reexportada por
  `api.ts`); `USER_AGENT` idem.
- `outputSchema`: `provenance` é a união `ConciseBlockSchema | DetailedBlockSchema`
  do pacote (nunca transcrita), com descrição em inglês.
- Recurso `uis://reference/provenance` e README documentam `retrieval` e a política.

### Adicionado (pendente desde a 1.0.0)

- **Ficha do LobeHub derivada da superfície.** `lhm.plugin.json` (identidade,
  endpoint hospedado, tools e resources) e `scripts/gen-lhm-manifest.mjs`, que
  o regenera a partir do dump stdio — o mesmo dos baselines. Medido em
  25/09/2026: a ficha `sidneybissoli-uis-mcp-server` no LobeHub tinha nascido de
  uma leitura automática do repositório em 08/08 (0.1.0, instalação "clonar e
  semear", zero tools) e estava "Unvalidated" — sem letra no badge — enquanto o
  produto chegava à 1.0.0 e os irmãos com manifesto tinham letra A. O LobeHub não
  relê o repositório: só ingere o que `lhm plugin update` publica. A versão do
  manifesto entrou no espelho de `scripts/sync-version.mjs` (hook `version`), e
  `tests/lhm-manifest.test.ts` compara o arquivo com o `tools/list` real e com a
  identidade do `server.json` — manifesto velho reprova antes do release.

## [1.0.0] — 2026-09-25

Primeira versão **major**. A superfície publicada não muda: o dump stdio da
1.0.0 contra o baseline de produção da 0.3.0 tem UMA diferença, a descrição
de `uis_get_data`, que é a mudança já publicada na 0.7.0. O número afirma que
a superfície — 5 tools com `outputSchema` e gates de contrato de saída —
passa a ser tratada como contrato: quebra de chamador vira major, e a
convenção "superfície muda → minor" segue valendo abaixo disso. Decisão do
dono em 25/09/2026 (item `mcp:mcpindex-100` do portfólio): o mcpindex dá os
10 pontos de `stability` só a versão semver >= 1.0.0, e o uis estava em 95
perdendo exatamente esses 5 e nada mais.

### Corrigido

- **A recusa de esquema deixava de ser contada — nem como chamada nem como
  erro.** A reconciliação entre o hook de tools e a camada HTTP era por
  status e supunha que 200 implica hook gravado; a recusa do zod é respondida
  pelo SDK ANTES do handler, então ninguém gravava. Medido em produção em
  24/09/2026: recusa de esquema (`isError`, sem código), ferramenta
  inexistente (JSON-RPC −32602) e método inexistente (−32601) são três
  formas em HTTP 200, e as três sumiam. A reconciliação passou a ser por NOME
  contra um recibo do hook (contagem por nome, não `Set`), e o desfecho sai
  do ENVELOPE da resposta casado por `id`, com `tee()` + `ctx.waitUntil` —
  recusa de esquema → `contrato`, −32603 → `defeito`. Cópia do desenho
  provado no `ilo` no mesmo dia. Só o Worker muda; o canal stdio não alcança
  este código. (#17)

### Verificação

- 284 testes, `tsc --noEmit` e build limpos.
- Superfície stdio da 1.0.0 = superfície da 0.7.0 (única diferença contra o
  baseline 0.3.0 é a descrição de `uis_get_data`, publicada na 0.7.0).

## [0.7.0] — 2026-09-24

Bump MINOR porque a superfície publicada muda: a descrição de `uis_get_data`
passa a documentar as três respostas de ausência (erro com a frase da fonte,
zero com a dica da fonte, dados com `warnings`). A tag leva o master inteiro, e
a **0.5.0 e a 0.6.0 foram numeradas no `package.json` e nunca viraram release** —
quem estiver na 0.4.0 do npm recebe tudo de uma vez.

### Corrigido

- **Código inexistente devolvia zero linhas com um conselho que dizia o
  CONTRÁRIO do que a fonte respondera.** Medido em 24/09/2026 (item
  `mcp:ausencia-com-200` do portfólio). A Data API da UNESCO distingue três
  ausências, com código próprio para cada uma, e o servidor jogava as três fora
  para responder sempre a mesma frase — *"many indicators do not cover all
  countries or years"*:

  | dica da fonte | o que ela diz | o que saía |
  |---|---|---|
  | `UIS::HINT::001` | *The indicator could not be found, XX.INDICADOR.FALSO* | "o indicador pode não cobrir esses países ou anos" |
  | `UIS::HINT::003` | *The geoUnit could not be found, ZZZ* | idem |
  | `UIS::HINT::004` | *No data for the given time range, available time range for indicator LR.AG15T99= start: 1970, end: 2024* | idem, **sem** o intervalo disponível |

  Nas duas primeiras o código **não existe**, e quem perguntava saía achando
  que existia e não tinha cobertura. A defesa foi para a **borda da rede**
  (`fetchUisData`), não para os formatadores: os `hints` passam a ser lidos, e
  ausência de identificador com zero registro vira `UisUserError` com a frase
  da própria UIS na frente. Os dois sítios que repetiam a frase enganosa
  (`uis_get_data` e o `fetch` do Deep Research) passam a relatar a dica da
  fonte — que no caso 004 ainda traz o intervalo de anos que a nossa nunca
  teve.

  O caso **misto** foi medido e tratado à parte: pedir um indicador bom e um
  falso na mesma chamada devolve `records: 2` **mais** a dica 001. Lançar ali
  apagaria dado real, e calar a dica faria um resultado parcial passar por
  completo — então os dados voltam com `warnings` nomeando os códigos que não
  existem.

  **Mudança de superfície:** a descrição de `uis_get_data` passa a documentar
  as três respostas (erro, zero com a dica da fonte, dados com `warnings`).

## [0.6.0] — 2026-09-23

Esta versão carrega tudo o que entrou desde a 0.4.0: a 0.5.0 foi numerada no
`package.json` e nunca publicada, e a tag leva o master inteiro.

### Adicionado

- **Classe `defeito` na telemetria, e `classifyThrown()`.** `classifyError`
  classifica pela MENSAGEM, e a frase de uma exceção de runtime não casa com
  padrão nenhum do vocabulário: um `TypeError` ia para `outro`, a classe que a
  própria definição do tipo descreve como alarme. O sinal honesto é o TIPO
  (`TypeError`, `RangeError`, `ReferenceError`, `SyntaxError` são bug nosso, não
  condição da fonte); caçar por texto fossilizaria a mensagem do V8, que muda
  entre versões de Node. `classifyThrown(error)` entra só no `catch`, onde o
  objeto do erro existe. **`classifyError` fica INTACTA** — é ela que o
  `@sbissoli/mcp-search` recebe, onde não há objeto —, então nenhum consumidor
  muda. Nenhuma tool, nenhum esquema e nenhuma resposta mudam: é telemetria.
  Conserto nascido no `ibge-br-mcp` 5.1.2 e portado igual aos cinco irmãos.

### Corrigido

- **A busca do catálogo casava o MIOLO de uma palavra (0.5.0, não publicada).**
  `searchUisCatalog` montava `name_lc LIKE '%p%'`, e casamento sem fronteira
  inventa resultado sem dar erro. O defeito estava DOCUMENTADO na própria tabela
  de vocabulário desde que ela nasceu (`boys -> male (palavra inteira)`): a
  mecânica não sabia fazer palavra inteira, então `boy` casava também os 1.252
  nomes com `female` ao lado dos 1.196 de `male` — mais da metade da resposta
  era o sexo OPOSTO ao perguntado, calado. A fronteira passa a valer no INÍCIO
  da palavra (`@sbissoli/mcp-search` 0.6.0).

### Alterado

- Grupo de dependências menores e de correção (6 pacotes).
- `glama.json` passa a declarar o mantenedor.

## [0.4.0] — 2026-09-17

### Adicionado

- **Runtime stdio local e publicação no npm.** `src/cli.ts` roda o MESMO
  `buildServer` do Worker sem a Cloudflare no caminho: release corrente em
  memória do processo no lugar do KV; catálogo de indicadores e geo units
  baixado dos endpoints oficiais na primeira busca (`src/uis/catalog-memory.ts`,
  mesma semântica de busca, ordenação e paginação do D1, `retrieved_at` real do
  download; sem as colunas do Data Browser — `fetch` cita a home do Data
  Browser). Superfície idêntica ao endpoint hospedado, conferida contra o
  baseline `surface-http-prod-0.3.0.json`. Pacote `uis-mcp-server` (`bin`,
  `files: dist/`, `mcpName`, licença MIT), `server.json` com `packages[]` npm ao
  lado do `remotes`, `Dockerfile` para o Glama, `npm run build` + fumaça stdio
  no CI. `agents` vira devDependency (só o Worker o usa; o wrangler o resolve
  no `npm ci`). Molde: ilo-mcp-server (Sessão 09 de lá).

## [0.3.1] — 2026-09-16

### Alterado

- **A mecânica do vocabulário da pergunta sobe para `@sbissoli/mcp-search` 0.5.0.**
  `src/uis/vocabulary.ts` fica só com a tabela medida e os nomes de sempre;
  expansão, stopwords, singular, nota e ponta inversa vêm de `createVocabulary`
  (locale `en`, fonte "the UIS"). Cinco servidores carregavam a mesma receita em
  cópia — regra da Fase 0. Sem mudança de comportamento nem de superfície: os
  34 testes de `tests/vocabulary.test.ts` passam iguais. (O PR #11 entrou sem
  esta nota e sem o bump; este commit completa a 0.3.1.)

## [0.3.0] — 2026-09-16

### Corrigido

- **A busca devolvia ZERO quando a palavra do usuário não era a da UNESCO.**
  `uis_search_indicators` casa substrings do que o usuário escreveu contra o
  nome e o código do indicador, em AND; quem perguntava com a palavra de todo
  dia, ou com a grafia americana, não recebia um resultado ruim — recebia zero,
  sem explicação. Achado em 13/09/2026 na produção deste servidor (a mesma
  classe do irmão `ilo-mcp-server`, consertada lá na 0.6.0) e medido nos
  5.063 indicadores do catálogo oficial em 16/09/2026: `enrollment` **0**
  contra enrolment 227 (enrolled 160); `spending`/`budget` **0** contra
  expenditure 116; `wages`/`salaries` **0** contra salary 4; `preschool`/
  `kindergarten` **0** contra pre-primary 64; `university`/`college` **0**
  contra tertiary 448; `elementary` **0** contra primary 886; `scientists`
  **0** contra researchers 11; `girls`/`women` **0** contra female 1.252;
  `graduation` 4 contra completion 342; `pupil-teacher` **0** contra
  "teacher ratio" 10; `foreign` **0** contra "internationally mobile" 979;
  `illiteracy`, `maths`, `tvet`, `phd`, `stem`, `kids`, `teenagers`,
  `migrants`, `toilets`, `hygiene`, `certified`, `r&d` **0**, com o
  indicador existindo sob a grafia da UNESCO. E `school` (499) contra
  `education` (1.736): "primary school completion" achava zero.

  Conserto em `src/uis/vocabulary.ts` — tabela só de par **medido** (palavra
  perguntada ausente do catálogo, palavra da fonte presente), servindo as duas
  pontas: a busca expande o termo (OR dentro do termo, AND entre termos —
  expandir só aumenta o recall, nunca perde casamento que já havia) e o índice
  de `search` (Deep Research) recebe a palavra perguntada como keyword do
  indicador cujo nome traz a palavra da fonte. A tradução é **dita** na
  resposta (`vocabulary_notes`) e zero resultado deixa de ser beco sem saída
  (`hint` com o vocabulário da UIS e o resource de códigos verificados).
  Termo que a UIS não publica fica de fora (`dropout`, `tuition`,
  `unemployment`, `labor`): apelido para dado inexistente promete o que a
  fonte não tem. Rodado sobre o catálogo inteiro pelo código construído:
  enrollment 0 → 387, education spending 0 → 57, university enrollment
  0 → 114, girls 0 → 1.252, primary school completion 0 → 114; dropout e
  unemployment seguem em 0. 34 testes novos em `tests/vocabulary.test.ts`,
  com pares código/nome reais do catálogo conferidos contra a lista
  versionada do seed. Mesma receita do ilo; se um terceiro servidor precisar
  dela, o lugar passa a ser `@sbissoli/mcp-search`.

- **As tools `uis_*` recusam parâmetro que não existe.** Sem isso o zod
  descartava a chave desconhecida em silêncio, aplicava o default do parâmetro
  que ficou faltando e a tool respondia OUTRA pergunta com cara de resposta.
  Medido no irmão `ibge-br-mcp` em 11/09/2026: `periodo` no singular, que o
  esquema não tem, devolveu a população de **2026** para uma pergunta sobre
  2023, com `p/last` na URL de procedência e nenhum aviso — um agente reporta
  isso como o número de 2023. Resposta errada é pior que erro: erro o modelo
  corrige na chamada seguinte, resposta errada vira número em relatório.
  Singular/plural é o engano mais comum que existe.

  A recusa vem do SDK como `Unrecognized key: "<nome>"`, que **nomeia a chave**,
  então o modelo se corrige sozinho. **Mudança de superfície:** as três tools
  `uis_*` publicam agora `additionalProperties: false`. `search` e `fetch`
  ficam de fora — o contrato é da OpenAI e quem os registra é
  `@sbissoli/mcp-search`. Guarda em `tests/output-contract.test.ts`.

  Preço consciente: erro de validação de esquema é respondido pelo SDK ANTES do
  callback, então não passa pela instrumentação e não aparece na telemetria.
  Troca-se visibilidade por prevenção.

### Alterado

- **Superfície:** a descrição de `uis_search_indicators` diz que os termos
  são AND e que a grafia de todo dia é traduzida; o `outputSchema` ganha
  `vocabulary_notes` e `hint` (opcionais). As instruções do handshake dizem
  que a UIS escreve em inglês britânico e que a busca traduz. Baseline de
  superfície a recapturar após o deploy (`baselines/surface-http-prod-0.3.0.json`).

### Adicionado

Levado pelo `main` sem publicar desde a 0.2.0 (datas do git):

- Telemetria no Analytics Engine: a FORMA de cada chamada (10/09/2026), a
  classe de erro de `search`/`fetch` (10/09), os métodos de protocolo e o
  id de sessão e nome do cliente, blobs 9 e 10, como o sih (16/09).
- Rota privada do dono, para o uso próprio não virar adoção na telemetria; o
  smoke de produção passa a falar por ela (11/09/2026).
- Auditoria semanal do mcpscore, para regra nova do auditor não esperar o
  deploy (11/09/2026).

## [0.2.0] — 2026-09-03

### Adicionado

- `search` e `fetch` — o contrato ChatGPT Deep Research (OpenAI) por cima das
  tools `uis_*`, via `@sbissoli/mcp-search` 0.3.0 (`locale: "en"`). `search`
  ranqueia a consulta contra o catálogo inteiro (índice em memória construído
  do D1 no primeiro uso, 24 h; ids `ind:<code>`); `fetch` devolve o indicador
  em Markdown (entrada do catálogo + amostra de dados — Brasil e `SDG: World`,
  últimos cinco anos, 1 chamada à Data API com release fixada) com a página
  pública do UIS Data Browser como `url`. Ambas carregam o bloco de proveniência
  em `structuredContent`/`_meta`. 3 → 5 tools.
- Seed do catálogo grava `framework_id`, `group_id` e `group_name` de cada
  indicador, tirados das definições do UIS Data Browser
  (`/api/data-browser/resources/<versão>/indicators/indicator-definitions-en.json`)
  — o framework é obrigatório na URL pública do indicador
  (`/view#indicatorPaths=<framework>%3A0%3A<code>`). O seed agora recria as
  tabelas (DROP + CREATE) em vez de só esvaziá-las.
- `GET /status` expõe `tools` e `tool_names` (lista de `src/tools/index.ts`,
  presa ao `tools/list` real por teste); o smoke pós-deploy confronta produção
  com ela em vez de pinar uma contagem.
- Gate no `server.json`: `description` ≤ 100 caracteres (limite do MCP
  Registry, que só valida no publish).
- Este CHANGELOG.

### Alterado

- Guia (`uis://guide`) e instruções do handshake mencionam `search`/`fetch`.
- Smoke em produção exercita `search` → `fetch` e id desconhecido.

## [0.1.0] — 2026-09-01

Primeira versão com baseline de superfície: 3 tools (`uis_search_indicators`,
`uis_list_geo_units`, `uis_get_data`), 3 resources, 0 prompts.
