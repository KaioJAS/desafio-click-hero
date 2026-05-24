# 07 · Observabilidade — Logging Estruturado

## Objetivo

Implementar um sistema de logging estruturado em todas as camadas da aplicação:
HTTP, validação, fila e worker. Sem adicionar complexidade desnecessária — o Fastify
já usa Pino internamente, então o custo real de dependência nova é apenas `pino-pretty`
para leitura humana em desenvolvimento.

Ao final, cada evento relevante da aplicação terá um log em JSON com contexto
suficiente para rastrear qualquer problema em produção sem precisar reproduzir o erro.

---

## Contexto

- Fastify já carrega Pino como dependência interna — não é uma lib nova
- O projeto tem três camadas distintas com eventos distintos: HTTP, Queue, Worker
- Redis e BullMQ têm seus próprios logs internos — não duplicar
- Ambiente dev: logs legíveis no terminal; produção: JSON puro para ingestão

---

## Escopo

Criar:

- `src/lib/logger.ts` — instância Pino compartilhada com configuração por ambiente
- `src/lib/correlation.ts` — geração e propagação de `requestId`

Atualizar:

- `src/index.ts` — configurar Fastify para usar o logger centralizado + log de startup
- `src/routes/webhook.ts` — logs de request recebido, validação falhou, job enfileirado
- `src/routes/jobs.ts` — logs de consulta, job não encontrado
- `src/queue/takedown.worker.ts` — logs do ciclo de vida do job inteiro
- `src/queue/takedown.queue.ts` — log de enfileiramento com dados do job
- `package.json` — adicionar `pino-pretty` como devDependency

---

## Fora do escopo

Não criar:

- OpenTelemetry, Jaeger ou tracing distribuído
- Prometheus, Grafana ou métricas de série temporal
- ELK Stack (Elasticsearch, Logstash, Kibana)
- Winston ou qualquer outro logger além do Pino
- Arquivo de log em disco (`pino/file`) — stdout basta
- Alertas ou notificações automáticas
- Dashboard de logs
- Rotação de arquivos de log
- Sampling ou rate limiting de logs

---

## Dependências

**Produção:** nenhuma nova — Pino já é dependência do Fastify

**Desenvolvimento:**
```
pino-pretty
```

Apenas isso. `pino-pretty` é somente para formatar no terminal em dev.
Em produção o JSON puro vai direto para stdout — qualquer coletor (Datadog,
CloudWatch, Loki) lê assim.

---

## Restrições técnicas

### Formato de log

**Desenvolvimento** (`NODE_ENV=development`):
```
[10:30:45.123] INFO (fury-api/42): webhook received
    requestId: "req-abc123"
    adId: "ad-001"
    tenantId: "tenant-xyz"
```

**Produção** (`NODE_ENV=production`):
```json
{"level":30,"time":1705312245123,"pid":42,"name":"fury-api","requestId":"req-abc123","adId":"ad-001","tenantId":"tenant-xyz","msg":"webhook received"}
```

### Níveis de log e quando usar cada um

| Nível   | Quando usar                                                           |
|---------|-----------------------------------------------------------------------|
| `trace` | Detalhe interno muito granular — desativado por padrão                |
| `debug` | Informação útil em desenvolvimento (payload completo, headers)        |
| `info`  | Evento de negócio normal — job enfileirado, job completado            |
| `warn`  | Situação degradada mas recuperável — retry, timeout, resposta lenta   |
| `error` | Falha com impacto — job falhou após todos os retries, erro inesperado |

### Nível mínimo por ambiente

```typescript
const level = process.env.LOG_LEVEL
  ?? (process.env.NODE_ENV === 'production' ? 'info' : 'debug')
```

### Campos obrigatórios em todo log

Esses campos devem estar presentes sempre que aplicável — não todos em todo log,
mas de forma consistente dentro do contexto:

```typescript
// Contexto HTTP (sempre presente em logs de rota)
requestId: string   // ID único da requisição — gerado pelo Fastify automaticamente

// Contexto de job (sempre presente em logs de worker/fila)
jobId: string       // ID do job no BullMQ
adId: string        // ID do anúncio
tenantId: string    // ID do tenant

// Contexto de erro (sempre presente em logs de nível error)
err: {
  message: string
  stack?: string    // apenas em desenvolvimento
  type: string      // nome da classe do erro
}

// Contexto de performance (quando relevante)
durationMs: number  // quanto tempo levou a operação
```

### O que NÃO logar

```typescript
// NUNCA logar — mesmo que pareça útil:
// - Payloads HTTP completos em produção (volume excessivo)
// - Stack traces completos em produção (expõe estrutura interna)
// - Dados que poderiam ser sensíveis no futuro (mesmo que hoje não sejam)

// Em produção: logar apenas os identificadores (adId, tenantId, jobId)
// Em desenvolvimento: pode logar o payload completo no nível debug
```

---

## Implementação detalhada

### src/lib/logger.ts

```typescript
// Exportar uma instância Pino configurada por ambiente
// Em dev: usar pino-pretty via transport
// Em prod: JSON puro, sem transport
// Expor também uma função createChildLogger(context) para criar loggers com contexto fixo

import pino from 'pino'

const isDev = process.env.NODE_ENV !== 'production'

export const logger = pino({
  name: 'fury-api',
  level: process.env.LOG_LEVEL ?? (isDev ? 'debug' : 'info'),
  // Em produção: stack trace não vai para o log
  formatters: {
    level: (label) => ({ level: label }),  // usar string ao invés de número
  },
  // Redação de campos sensíveis (preparação para o futuro)
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie'],
    remove: true,
  },
  transport: isDev
    ? { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss.l' } }
    : undefined,
})

// Factory para child loggers com contexto fixo
export const createChildLogger = (context: Record<string, unknown>) =>
  logger.child(context)
```

### src/index.ts — integração com Fastify

```typescript
// Fastify deve usar o mesmo logger Pino — não criar dois loggers separados
// Passar a instância existente via loggerInstance

import Fastify from 'fastify'
import { logger } from './lib/logger.js'

const app = Fastify({ loggerInstance: logger })

// Log de startup com contexto útil
logger.info({
  port: process.env.PORT ?? 3000,
  env: process.env.NODE_ENV,
  nodeVersion: process.version,
}, 'server starting')

// Após listen():
logger.info({ port, host }, 'server ready')

// Tratamento de encerramento gracioso
process.on('SIGTERM', () => {
  logger.info('SIGTERM received — shutting down')
  // fechar conexões...
})
```

### src/routes/webhook.ts — logs da rota POST

Eventos a logar em ordem de execução:

```typescript
// 1. Request recebido (debug — volume alto em produção)
logger.debug({ requestId: req.id, body: req.body }, 'webhook request received')

// 2. Validação falhou (warn — indica client errado, não falha do sistema)
logger.warn({
  requestId: req.id,
  errors: details,          // array de { field, message }
  fieldsReceived: Object.keys(body),  // quais campos vieram
}, 'webhook validation failed')

// 3. Job enfileirado com sucesso (info — evento de negócio)
logger.info({
  requestId: req.id,
  jobId,
  adId,
  tenantId,
  violationType,
  severity,
  isDuplicate: /* se o jobId já existia */,
}, 'job queued')
```

### src/routes/jobs.ts — logs da rota GET

```typescript
// 1. Job não encontrado (warn — pode ser bug no client)
logger.warn({ requestId: req.id, jobId: params.id }, 'job not found')

// 2. Job encontrado (debug — consulta de leitura, volume alto)
logger.debug({
  requestId: req.id,
  jobId: params.id,
  status,
  attempts,
}, 'job status retrieved')
```

### src/queue/takedown.worker.ts — logs do ciclo de vida do job

Este é o arquivo mais importante para observabilidade — cada etapa do worker
deve ser rastreável individualmente:

```typescript
// 1. Job iniciado (info)
logger.info({
  jobId: job.id,
  adId: job.data.adId,
  tenantId: job.data.tenantId,
  violationType: job.data.violationType,
  severity: job.data.severity,
  attempt: job.attemptsMade + 1,
  maxAttempts: 3,
}, 'job processing started')

// 2. Chamada HTTP iniciada (debug)
const httpStart = Date.now()
logger.debug({ jobId: job.id, url: META_API_URL }, 'http request started')

// 3a. Chamada HTTP com sucesso (info)
logger.info({
  jobId: job.id,
  statusCode: response.status,
  durationMs: Date.now() - httpStart,
}, 'http request succeeded')

// 3b. Chamada HTTP falhou com status HTTP (warn — vai fazer retry)
logger.warn({
  jobId: job.id,
  statusCode: response.status,
  attempt: job.attemptsMade + 1,
  durationMs: Date.now() - httpStart,
  willRetry: job.attemptsMade + 1 < 3,
}, 'http request failed with error status')

// 3c. Timeout (warn)
logger.warn({
  jobId: job.id,
  timeoutMs: 5000,
  attempt: job.attemptsMade + 1,
  willRetry: job.attemptsMade + 1 < 3,
}, 'http request timed out')

// 3d. Erro de rede (error — pode ser problema de infraestrutura)
logger.error({
  jobId: job.id,
  err: { message: error.message, type: error.constructor.name },
  attempt: job.attemptsMade + 1,
}, 'http request failed with network error')

// 4. Job completado (info)
logger.info({
  jobId: job.id,
  adId: job.data.adId,
  tenantId: job.data.tenantId,
  totalAttempts: job.attemptsMade + 1,
}, 'job completed successfully')

// 5. Job falhou definitivamente — após todos os retries (error)
// Usar evento do worker: worker.on('failed', ...)
logger.error({
  jobId: job.id,
  adId: job.data.adId,
  tenantId: job.data.tenantId,
  totalAttempts: job.attemptsMade,
  err: { message: error.message, type: error.constructor.name },
}, 'job failed after all attempts')
```

### src/queue/takedown.queue.ts — log de enfileiramento

```typescript
// Log antes de adicionar à fila (debug)
logger.debug({ adId, tenantId, jobId: computedJobId }, 'enqueueing job')
```

---

## Variáveis de ambiente adicionais

Adicionar ao `.env.example`:

```env
# Nível de log: trace | debug | info | warn | error
# Padrão: debug em dev, info em prod
LOG_LEVEL=debug
```

---

## Saída esperada no terminal (desenvolvimento)

### Fluxo feliz completo:

```
[10:30:45.001] INFO (fury-api): server starting
    port: 3000
    env: "development"
    nodeVersion: "v20.11.0"

[10:30:45.123] INFO (fury-api): server ready
    port: 3000

[10:30:52.441] DEBUG (fury-api): webhook request received
    requestId: "req-1"

[10:30:52.443] INFO (fury-api): job queued
    requestId: "req-1"
    jobId: "ad-001:tenant-xyz"
    adId: "ad-001"
    tenantId: "tenant-xyz"
    violationType: "PROHIBITED_TERM"
    severity: "HIGH"
    isDuplicate: false

[10:30:52.501] INFO (fury-api): job processing started
    jobId: "ad-001:tenant-xyz"
    attempt: 1
    maxAttempts: 3

[10:30:52.503] DEBUG (fury-api): http request started
    jobId: "ad-001:tenant-xyz"
    url: "https://jsonplaceholder.typicode.com/posts/1"

[10:30:52.789] INFO (fury-api): http request succeeded
    jobId: "ad-001:tenant-xyz"
    statusCode: 200
    durationMs: 286

[10:30:52.791] INFO (fury-api): job completed successfully
    jobId: "ad-001:tenant-xyz"
    adId: "ad-001"
    tenantId: "tenant-xyz"
    totalAttempts: 1
```

### Fluxo com falha e retry:

```
[10:31:10.001] WARN (fury-api): http request timed out
    jobId: "ad-002:tenant-abc"
    timeoutMs: 5000
    attempt: 1
    willRetry: true

[10:31:11.002] INFO (fury-api): job processing started
    jobId: "ad-002:tenant-abc"
    attempt: 2
    maxAttempts: 3

[10:31:16.003] WARN (fury-api): http request timed out
    jobId: "ad-002:tenant-abc"
    timeoutMs: 5000
    attempt: 2
    willRetry: true

[10:31:18.004] INFO (fury-api): job processing started
    jobId: "ad-002:tenant-abc"
    attempt: 3
    maxAttempts: 3

[10:31:23.005] WARN (fury-api): http request timed out
    jobId: "ad-002:tenant-abc"
    timeoutMs: 5000
    attempt: 3
    willRetry: false

[10:31:23.007] ERROR (fury-api): job failed after all attempts
    jobId: "ad-002:tenant-abc"
    adId: "ad-002"
    tenantId: "tenant-abc"
    totalAttempts: 3
    err: {
      "message": "Request timeout",
      "type": "Error"
    }
```

### Fluxo de validação inválida:

```
[10:32:01.100] WARN (fury-api): webhook validation failed
    requestId: "req-7"
    errors: [
      { "field": "severity", "message": "Invalid enum value" },
      { "field": "detectedAt", "message": "Invalid datetime" }
    ]
    fieldsReceived: ["adId", "tenantId", "violationType", "severity", "detectedAt"]
```

---

## Regras anti-delírio

- Não instalar Winston, Bunyan, Morgan ou qualquer outro logger
- Não criar dois loggers separados (um para Fastify, outro para o resto) — usar o mesmo Pino
- Não usar `console.log` em nenhum lugar — substituir por logger no nível adequado
- Não logar o payload completo em `info` — apenas identificadores e metadados
- Não criar abstração de "LogService" ou classe de log — Pino é suficiente
- Não adicionar correlação manual de requestId no worker — o jobId já cumpre esse papel
- Não criar middleware de log customizado — Fastify já loga requests automaticamente

---

## Regras de simplicidade

- Um único arquivo `src/lib/logger.ts` com a instância e o factory de child loggers
- O logger do Fastify e o logger da aplicação são o mesmo objeto
- Campos do log são planos (flat) — sem objetos aninhados desnecessários
- Nomes de eventos em inglês, estilo `kebab-case` (ex: `"job queued"`, `"http request failed"`)
- `pino-pretty` só em dev — nunca em produção

---

## Formato da resposta

Responder com:

1. `src/lib/logger.ts` completo
2. Trecho de `src/index.ts` mostrando a integração do logger com Fastify (apenas o que muda)
3. `src/routes/webhook.ts` com os logs adicionados (arquivo completo)
4. `src/routes/jobs.ts` com os logs adicionados (arquivo completo)
5. `src/queue/takedown.worker.ts` com os logs adicionados (arquivo completo)
6. Trecho de `src/queue/takedown.queue.ts` com o log de enfileiramento
7. `.env.example` atualizado com `LOG_LEVEL`
8. Diff do `package.json` (apenas a linha do `pino-pretty` em devDependencies)

Não reescrever arquivos que não mudam.

---

## Critérios de aceite

- `docker compose up` mostra logs coloridos e legíveis em dev
- Todo log de nível `info` ou acima tem pelo menos `jobId` ou `requestId` como campo
- Fluxo feliz gera exatamente: debug(request) → info(queued) → info(started) → debug(http) → info(succeeded) → info(completed)
- Fluxo de falha gera: warn(timeout ou failed-status) por tentativa → error(failed-all-attempts)
- Validação inválida gera: warn(validation-failed) com lista de campos errados
- Zero `console.log` em qualquer arquivo `.ts`
- `pino-pretty` não é usado em `NODE_ENV=production`
- Nenhum dado sensível logado (sem payloads completos em info/error)

---

## Checklist antes de responder

- [x] `pino-pretty` está apenas em `devDependencies`?
- [x] O Fastify usa `loggerInstance` apontando para a mesma instância Pino?
- [x] O worker tem log em todos os 5 momentos: started, http-started, http-result, completed, failed?
- [x] `warn` é usado para retry/timeout (não `error`) — pois o job ainda vai ser retentado?
- [x] `error` é reservado para falha definitiva e erros inesperados?
- [x] Não há `console.log` em nenhum arquivo?
- [x] O campo `durationMs` está presente nos logs de chamada HTTP?
- [x] O campo `attempt` está presente nos logs do worker?
- [x] `LOG_LEVEL` foi adicionado ao `.env.example`?
- [x] Zero `any` no código de logging?
