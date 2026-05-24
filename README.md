# FURY Click Hero

Mini API REST em Node.js + TypeScript que simula o processamento de violações de anúncios do FURY.

A aplicação recebe webhooks, valida o payload com Zod, enfileira jobs de takedown com BullMQ, processa os jobs com retry/timeout e expõe um endpoint para consultar o status de cada job.

## Stack

- Node.js 20
- TypeScript em modo strict
- Fastify
- Zod
- BullMQ
- Redis 7
- Vitest
- Docker Compose
- Pino/Fastify logger

## Pré-requisitos

- Docker
- Docker Compose

Não é necessário instalar Node.js, Redis ou dependências npm diretamente na máquina host. Tudo roda via Docker.

## Variáveis de Ambiente

O arquivo `.env` é opcional, porque o `docker-compose.yml` já define valores padrão. Se quiser customizar localmente, crie um `.env` a partir do exemplo:

```bash
cp .env.example .env
```

Variáveis disponíveis:

```env
PORT=3000
REDIS_HOST=redis
REDIS_PORT=6379
NODE_ENV=development
LOG_LEVEL=debug
TAKEDOWN_QUEUE_NAME=takedown
```

`LOG_LEVEL` aceita valores como `trace`, `debug`, `info`, `warn` e `error`.
`TAKEDOWN_QUEUE_NAME` permite alterar o nome da fila quando necessário, por exemplo em testes.

## Como Rodar Localmente

```bash
# 1. Clone o repositório
git clone <url-do-repositorio>
cd desafio-click-hero

# 2. Opcional: crie o .env local
cp .env.example .env

# 3. Suba a API e o Redis
docker compose up
```

A API ficará disponível em:

```text
http://localhost:3000
```

Para rodar em segundo plano:

```bash
docker compose up -d
```

Para acompanhar os logs:

```bash
docker compose logs -f app
```

Para parar os containers:

```bash
docker compose down
```

Se você já tinha containers antigos rodando e alguma dependência nova não aparecer dentro do container, recrie os volumes anônimos:

```bash
docker compose up -d --build --renew-anon-volumes
```

## Como Testar

Rodar a suíte completa:

```bash
docker compose run --rm test
```

Rodar grupos específicos:

```bash
docker compose run --rm test npm run test:unit
docker compose run --rm test npm run test:integration
docker compose run --rm test npm run test:e2e
```

Rodar cobertura:

```bash
docker compose run --rm test npm run test:coverage
```

A suíte cobre schema Zod, worker, rotas, idempotência e fluxo completo E2E com Redis real.
O serviço `test` fica em um profile separado, então ele não sobe junto com `docker compose up`.

## Endpoints

| Método | Rota | Descrição |
| --- | --- | --- |
| `POST` | `/webhook/violation` | Valida uma violação e enfileira um job de takedown. |
| `GET` | `/jobs/:id` | Consulta o status atual de um job. |

## POST /webhook/violation

Payload esperado:

```json
{
  "adId": "ad-001",
  "tenantId": "tenant-abc",
  "violationType": "PROHIBITED_TERM",
  "severity": "HIGH",
  "detectedAt": "2026-05-22T12:00:00.000Z"
}
```

Valores aceitos:

- `violationType`: `PROHIBITED_TERM`, `BRAND_VIOLATION`, `COMPLIANCE_FAIL`
- `severity`: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`
- `detectedAt`: string ISO 8601 com offset

Exemplo:

```bash
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{
    "adId": "ad-001",
    "tenantId": "tenant-abc",
    "violationType": "PROHIBITED_TERM",
    "severity": "HIGH",
    "detectedAt": "2026-05-22T12:00:00.000Z"
  }'
```

Resposta de sucesso:

```json
{
  "jobId": "ad-001:tenant-abc",
  "status": "queued"
}
```

Resposta de validação:

```json
{
  "error": "Validation failed",
  "details": [
    {
      "field": "tenantId",
      "message": "Required"
    }
  ]
}
```

## GET /jobs/:id

Use o `jobId` retornado pelo webhook.

```bash
curl http://localhost:3000/jobs/ad-001:tenant-abc
```

Resposta possível:

```json
{
  "jobId": "ad-001:tenant-abc",
  "status": "completed",
  "attempts": 1,
  "result": {
    "statusCode": 200,
    "processedAt": "2026-05-22T12:00:05.000Z"
  },
  "error": null
}
```

Quando o job não existe:

```json
{
  "error": "Job not found",
  "jobId": "nao-existe"
}
```

## Fluxo Manual de Validação

1. Suba o projeto:

```bash
docker compose up -d
```

2. Envie um webhook válido:

```bash
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{
    "adId": "teste-001",
    "tenantId": "tenant-local",
    "violationType": "BRAND_VIOLATION",
    "severity": "CRITICAL",
    "detectedAt": "2026-05-22T12:00:00.000Z"
  }'
```

3. Consulte o status usando o `jobId` retornado:

```bash
curl http://localhost:3000/jobs/teste-001:tenant-local
```

4. Envie o mesmo payload novamente para validar idempotência. A resposta deve manter o mesmo `jobId`.

5. Teste um payload inválido:

```bash
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{"adId": "teste-erro"}'
```

6. Consulte um job inexistente:

```bash
curl http://localhost:3000/jobs/nao-existe
```

## Observabilidade

A aplicação usa o logger Pino integrado ao Fastify.

Em desenvolvimento, os logs são formatados com `pino-pretty`. Em produção, os logs saem em JSON puro via `stdout`, prontos para coleta por ferramentas externas.

Principais campos:

- `requestId`: identifica uma requisição HTTP.
- `jobId`: identifica um job da fila.
- `attempt`: tentativa atual do worker.
- `durationMs`: duração de chamadas HTTP feitas pelo worker.
- `err`: erro serializado em logs de falha.

Eventos relevantes são logados em todas as camadas: HTTP, validação, fila e worker.

## Segurança e Robustez

Algumas proteções foram adicionadas sem sair do escopo do desafio:

- `.env` não é versionado; apenas `.env.example` vai para o repositório.
- `package-lock.json` garante instalação reproduzível de dependências.
- O Dockerfile usa `npm ci` para builds previsíveis.
- O stage de produção do Docker roda com usuário `node`, não como root.
- Variáveis de ambiente são validadas no startup com Zod.
- O webhook aceita apenas `Content-Type: application/json`.
- O Fastify usa limite de body de 10 KB para reduzir risco de payload excessivo.
- A aplicação trata `SIGTERM` e `SIGINT` para fechar Fastify, worker, fila e Redis de forma graciosa.
- Logs de `info` e `error` não incluem payload completo.

## Decisões Técnicas

- Fastify foi escolhido pela boa tipagem, baixo overhead e integração nativa com Pino.
- Zod centraliza a validação do payload e permite respostas 400 consistentes.
- BullMQ usa Redis como backend da fila e permite retry/backoff de forma simples.
- O `jobId` público é determinístico no formato `adId:tenantId`, garantindo idempotência.
- Internamente, o `jobId` é codificado porque o BullMQ não aceita `:` em IDs customizados.
- O worker usa `fetch` nativo do Node.js 20 e `AbortController` para timeout de 5 segundos.
- Os testes usam Vitest e `app.inject()` do Fastify para testar rotas sem subir servidor real nos testes de integração.
- Logs estruturados usam a mesma instância Pino do Fastify para evitar loggers duplicados.
- O startup valida variáveis de ambiente com Zod para falhar cedo com erro claro.
- O build Docker usa `npm ci` com `package-lock.json` para reproduzibilidade.

## Estrutura do Projeto

```text
.
├── Dockerfile
├── docker-compose.yml
├── package.json
├── package-lock.json
├── tsconfig.json
├── vitest.config.ts
├── .env.example
├── README.md
└── src/
    ├── index.ts
    ├── config/
    │   ├── env.ts
    │   └── http.ts
    ├── lib/
    │   ├── correlation.ts
    │   └── logger.ts
    ├── routes/
    │   ├── webhook.ts
    │   └── jobs.ts
    ├── schemas/
    │   └── violation.ts
    ├── queue/
    │   ├── connection.ts
    │   ├── takedown.queue.ts
    │   └── takedown.worker.ts
    ├── types/
    │   └── index.ts
    └── tests/
        ├── helpers/
        ├── unit/
        ├── integration/
        └── e2e/
```

- `src/index.ts`: inicialização do Fastify, rotas e worker.
- `src/config/env.ts`: validação das variáveis de ambiente.
- `src/config/http.ts`: constantes HTTP compartilhadas, como limite de body.
- `src/lib/logger.ts`: logger Pino compartilhado.
- `src/lib/correlation.ts`: geração e propagação de `requestId`.
- `src/routes/webhook.ts`: rota `POST /webhook/violation`.
- `src/routes/jobs.ts`: rota `GET /jobs/:id`.
- `src/schemas/violation.ts`: schema Zod do payload.
- `src/queue/connection.ts`: conexão Redis compartilhada.
- `src/queue/takedown.queue.ts`: fila BullMQ e criação idempotente de jobs.
- `src/queue/takedown.worker.ts`: processamento, retry, timeout e chamada HTTP externa.
- `src/tests`: testes unitários, integração e E2E.
