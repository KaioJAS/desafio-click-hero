# 08 · Testes — Unitários, Integração e E2E

## Objetivo

Implementar a suíte de testes completa do projeto FURY Click Hero cobrindo:
- Validação Zod (unitário)
- Rotas HTTP (integração com Fastify inject)
- Worker BullMQ (unitário com mock HTTP)
- Idempotência (integração com Redis real via Docker)
- Fluxo completo ponta a ponta (E2E com servidor e Redis reais)

Ao final, `docker compose run --rm test` deve rodar tudo e passar.

---

## Contexto

- Projeto completo, funcional e observável (passos 01 a 07 concluídos)
- Redis disponível via Docker Compose
- TypeScript strict mode ativo
- Testes rodam dentro do container — zero instalação no host

---

## Escopo

Criar:

- `vitest.config.ts` — configuração do Vitest
- `src/tests/unit/violation.schema.test.ts` — testes do schema Zod
- `src/tests/unit/takedown.worker.test.ts` — testes do worker isolado
- `src/tests/integration/webhook.route.test.ts` — testes da rota POST
- `src/tests/integration/jobs.route.test.ts` — testes da rota GET
- `src/tests/integration/idempotency.test.ts` — testes de deduplicação
- `src/tests/e2e/full-flow.test.ts` — fluxo completo ponta a ponta
- `src/tests/helpers/` — fábrica de payloads e utilitários de teste

Atualizar:

- `package.json` — adicionar scripts de teste e dependências de dev
- `docker-compose.yml` — adicionar serviço `test` opcional

---

## Fora do escopo

Não criar:

- Testes de carga ou performance (k6, artillery)
- Cobertura de código (coverage report) — opcional se quiser adicionar
- Testes de snapshot
- Testes de mutação
- CI/CD pipeline
- Testes de front-end (não existe)

---

## Stack de testes

```
vitest          → framework de testes (rápido, suporte nativo a TypeScript)
@vitest/coverage-v8  → cobertura (opcional)
```

Não usar Jest — Vitest é mais compatível com ESM e TypeScript moderno.
Não usar Supertest — Fastify tem `.inject()` nativo que é preferível.

---

## Dependências a adicionar (somente devDependencies)

```
vitest
@vitest/coverage-v8
```

Nada além disso. Mocks serão feitos com o `vi` nativo do Vitest.

---

## Estrutura de arquivos de teste

```
src/
└── tests/
    ├── helpers/
    │   ├── payloads.ts        ← factory de payloads válidos e inválidos
    │   └── app.ts             ← helper para inicializar o Fastify nos testes
    ├── unit/
    │   ├── violation.schema.test.ts
    │   └── takedown.worker.test.ts
    ├── integration/
    │   ├── webhook.route.test.ts
    │   ├── jobs.route.test.ts
    │   └── idempotency.test.ts
    └── e2e/
        └── full-flow.test.ts
```

---

## Scripts no package.json

```json
{
  "scripts": {
    "test": "vitest run",
    "test:watch": "vitest",
    "test:coverage": "vitest run --coverage",
    "test:unit": "vitest run src/tests/unit",
    "test:integration": "vitest run src/tests/integration",
    "test:e2e": "vitest run src/tests/e2e"
  }
}
```

---

## Configuração do Vitest (vitest.config.ts)

```typescript
// Usar pool: 'forks' para isolamento entre arquivos
// Timeout global de 10s (worker pode demorar em retry)
// Ambiente: node
// Sem globals — importar describe/it/expect explicitamente
```

---

## Helper: factory de payloads (src/tests/helpers/payloads.ts)

```typescript
// Exportar funções que retornam payloads prontos para uso nos testes
// Não hardcodar dados nos arquivos de teste

export const validPayload = () => ({
  adId: 'ad-test-001',
  tenantId: 'tenant-test-abc',
  violationType: 'PROHIBITED_TERM' as const,
  severity: 'HIGH' as const,
  detectedAt: '2024-01-15T10:30:00.000Z'
})

// Variações para teste de validação:
export const withoutAdId = () => { ... }
export const withoutTenantId = () => { ... }
export const withEmptyAdId = () => { ... }
export const withInvalidViolationType = () => { ... }
export const withInvalidSeverity = () => { ... }
export const withInvalidDetectedAt = () => { ... }
export const withAllFields = (overrides?: Partial<...>) => ({ ...validPayload(), ...overrides })
```

---

## Helper: app de teste (src/tests/helpers/app.ts)

```typescript
// Criar e retornar instância do Fastify configurada para testes
// Sem chamar listen() — usar inject() direto
// Limpar listeners após cada teste (afterEach)
```

---

## 1 · Testes Unitários — Schema Zod

**Arquivo:** `src/tests/unit/violation.schema.test.ts`

### Casos de teste obrigatórios

#### Payloads válidos
```
✓ deve aceitar payload completo e válido
✓ deve aceitar todos os valores de violationType: PROHIBITED_TERM, BRAND_VIOLATION, COMPLIANCE_FAIL
✓ deve aceitar todos os valores de severity: LOW, MEDIUM, HIGH, CRITICAL
✓ deve aceitar detectedAt em formato ISO 8601 com timezone (ex: 2024-01-15T10:30:00.000Z)
✓ deve aceitar detectedAt em formato ISO 8601 com offset (ex: 2024-01-15T10:30:00-03:00)
```

#### Campos obrigatórios ausentes
```
✗ deve rejeitar payload sem adId
✗ deve rejeitar payload sem tenantId
✗ deve rejeitar payload sem violationType
✗ deve rejeitar payload sem severity
✗ deve rejeitar payload sem detectedAt
✗ deve rejeitar payload vazio {}
✗ deve rejeitar payload null
```

#### Campos com valores inválidos
```
✗ deve rejeitar adId vazio ("")
✗ deve rejeitar tenantId vazio ("")
✗ deve rejeitar violationType com valor não permitido ("INVALID", "prohibited_term", "")
✗ deve rejeitar severity com valor não permitido ("EXTREME", "low", 1, null)
✗ deve rejeitar detectedAt não ISO 8601 ("2024-01-15", "hoje", "15/01/2024", "")
✗ deve rejeitar detectedAt como número (timestamp Unix)
✗ deve rejeitar adId como número
✗ deve rejeitar campos extras não esperados (deve ignorar silenciosamente — Zod strip)
```

#### Qualidade dos erros
```
✓ erro deve conter o campo 'path' identificando qual campo falhou
✓ erro deve conter mensagem descritiva
✓ payload com múltiplos erros deve retornar todos os erros juntos
```

---

## 2 · Testes Unitários — Worker

**Arquivo:** `src/tests/unit/takedown.worker.test.ts`

### Estratégia de mock

```typescript
// Mockar fetch global com vi.stubGlobal('fetch', mockFn)
// Não conectar Redis real — mockar a conexão
// Restaurar mocks após cada teste com vi.restoreAllMocks()
```

### Casos de teste obrigatórios

#### Cenário: HTTP 2xx (sucesso)
```
✓ deve retornar objeto com statusCode quando JSONPlaceholder responde 200
✓ deve retornar objeto com statusCode quando responde 201
✓ não deve lançar erro em caso de sucesso
```

#### Cenário: HTTP 4xx
```
✗ deve lançar Error quando JSONPlaceholder responde 400
✗ deve lançar Error quando JSONPlaceholder responde 404
✗ a mensagem do Error deve conter o status code
```

#### Cenário: HTTP 5xx
```
✗ deve lançar Error quando JSONPlaceholder responde 500
✗ deve lançar Error quando JSONPlaceholder responde 503
✗ a mensagem do Error deve conter o status code
```

#### Cenário: Timeout
```
✗ deve lançar Error com mensagem 'Request timeout' quando a resposta demorar mais de 5s
✓ deve chamar abort() no AbortController após timeout
✓ não deve deixar o timer vazando após completar com sucesso
```

#### Cenário: Erro de rede
```
✗ deve lançar Error quando fetch lançar TypeError (sem conexão de rede)
✗ deve propagar o erro original (não engolir)
```

---

## 3 · Testes de Integração — Rota POST /webhook/violation

**Arquivo:** `src/tests/integration/webhook.route.test.ts`

### Estratégia

```typescript
// Usar app.inject() do Fastify — não subir servidor real
// Mockar a fila BullMQ para não precisar de Redis
// vi.mock('../queue/takedown.queue', () => ({ addToQueue: vi.fn().mockResolvedValue({ id: 'mock-job-id' }) }))
```

### Casos de teste obrigatórios

#### Sucesso (202)
```
✓ deve retornar 202 com jobId e status "queued" para payload válido
✓ o jobId retornado deve ser uma string não vazia
✓ deve retornar Content-Type application/json
✓ deve chamar a fila com os dados corretos do payload
✓ deve funcionar para cada valor válido de violationType (3 casos)
✓ deve funcionar para cada valor válido de severity (4 casos)
```

#### Validação — campos ausentes (400)
```
✗ deve retornar 400 quando adId estiver ausente
✗ deve retornar 400 quando tenantId estiver ausente
✗ deve retornar 400 quando violationType estiver ausente
✗ deve retornar 400 quando severity estiver ausente
✗ deve retornar 400 quando detectedAt estiver ausente
✗ deve retornar 400 para body vazio
✗ deve retornar 400 para body não-JSON (texto puro)
```

#### Validação — formato dos erros 400
```
✓ resposta de erro deve ter campo "error" com valor "Validation failed"
✓ resposta de erro deve ter campo "details" como array
✓ cada item de "details" deve ter "field" e "message"
✓ múltiplos campos inválidos devem gerar múltiplos items em "details"
✓ "field" deve identificar corretamente qual campo falhou
```

#### Validação — valores inválidos (400)
```
✗ deve retornar 400 para violationType inválido
✗ deve retornar 400 para severity inválido
✗ deve retornar 400 para detectedAt não ISO 8601
✗ deve retornar 400 para adId vazio
✗ deve retornar 400 para adId numérico
```

#### Comportamento HTTP
```
✓ deve aceitar Content-Type application/json
✗ deve retornar 400 para Content-Type text/plain com JSON válido
✓ método GET em /webhook/violation deve retornar 404
✓ método PUT em /webhook/violation deve retornar 404
```

---

## 4 · Testes de Integração — Rota GET /jobs/:id

**Arquivo:** `src/tests/integration/jobs.route.test.ts`

### Estratégia

```typescript
// Mockar Job.fromId do BullMQ para simular diferentes estados
// vi.mock('bullmq', () => ({ Job: { fromId: vi.fn() }, Queue: vi.fn(), Worker: vi.fn() }))
```

### Casos de teste obrigatórios

#### Job encontrado — variações de status
```
✓ deve retornar 200 com status "completed" para job completado
✓ deve retornar 200 com status "failed" para job falho
✓ deve retornar 200 com status "waiting" para job na fila
✓ deve retornar 200 com status "active" para job sendo processado
✓ deve retornar 200 com status "delayed" para job aguardando retry
```

#### Formato da resposta (200)
```
✓ resposta deve ter campo "jobId" como string
✓ resposta deve ter campo "status" como string
✓ resposta deve ter campo "attempts" como número (não string)
✓ resposta deve ter campo "result" (pode ser null)
✓ resposta deve ter campo "error" como string ou null
✓ job completado: result deve ter dados, error deve ser null
✓ job falho: result deve ser null, error deve ser string com a mensagem
✓ job waiting: attempts deve ser 0
✓ job falho após 3 tentativas: attempts deve ser 3
✓ não deve ter campos extras além dos 5 especificados
```

#### Job não encontrado (404)
```
✗ deve retornar 404 para ID inexistente
✓ resposta 404 deve ter campo "error" com valor "Job not found"
✓ resposta 404 deve ter campo "jobId" com o ID buscado
```

#### Comportamento com ID
```
✓ deve funcionar com jobId no formato "adId:tenantId"
✓ deve funcionar com jobId UUID simples
✓ deve retornar 404 para ID com caracteres especiais que não existem
```

---

## 5 · Testes de Integração — Idempotência

**Arquivo:** `src/tests/integration/idempotency.test.ts`

### Estratégia

```typescript
// Estes testes usam Redis REAL via Docker
// Limpar a fila antes de cada teste com queue.obliterate({ force: true })
// Usar beforeEach / afterAll para setup e teardown da conexão
// Marcar com timeout maior: test('...', { timeout: 15000 }, async () => { ... })
```

### Casos de teste obrigatórios

#### Deduplicação ativa
```
✓ dois POSTs com mesmo adId + tenantId devem retornar o mesmo jobId
✓ apenas um job deve existir na fila após dois POSTs idênticos
✓ o segundo POST deve retornar 202 (não 409 ou outro erro)
✓ três POSTs com mesmo par devem manter apenas um job na fila
```

#### Deduplicação com pares diferentes
```
✓ POSTs com adId diferente mas mesmo tenantId devem gerar jobs distintos
✓ POSTs com mesmo adId mas tenantId diferente devem gerar jobs distintos
✓ POSTs completamente diferentes devem gerar jobs distintos
```

#### Após job completado
```
✓ após job completado, novo POST com mesmo par deve criar novo job
✓ o novo job deve ter um estado inicial (waiting ou active), não completed do anterior
```

#### Formato do jobId
```
✓ jobId retornado deve ter o formato "adId:tenantId"
✓ jobId deve ser consistente entre chamadas com mesmo par
```

---

## 6 · Testes E2E — Fluxo Completo

**Arquivo:** `src/tests/e2e/full-flow.test.ts`

### Estratégia

```typescript
// Subir servidor Fastify REAL com listen()
// Usar Redis REAL via Docker
// Usar fetch real para as chamadas HTTP
// Usar JSONPlaceholder real (não mockar)
// Timeout alto: 30s por teste
// Limpar fila no beforeEach e fechar conexões no afterAll
```

### Casos de teste obrigatórios

#### Fluxo feliz completo
```
✓ POST com payload válido deve retornar 202 com jobId
✓ GET /jobs/:jobId imediatamente após deve retornar status waiting ou active
✓ GET /jobs/:jobId após alguns segundos deve retornar status completed
✓ job completed deve ter result com statusCode 200 (JSONPlaceholder)
✓ job completed deve ter error null
✓ job completed deve ter attempts igual a 1 (sem retry necessário)
```

#### Fluxo de idempotência E2E
```
✓ dois POSTs idênticos devem retornar o mesmo jobId
✓ GET do jobId deve retornar dados de um único job processado
```

#### Fluxo de erro de validação
```
✓ POST inválido retorna 400 e não cria job na fila
✓ GET de um jobId inventado retorna 404
```

#### Sequência de múltiplos jobs
```
✓ 5 POSTs com pares distintos devem criar 5 jobs independentes
✓ todos os 5 devem eventualmente chegar ao status completed
✓ GET de cada um deve retornar os dados corretos individualmente
```

---

## Restrições técnicas

### Sobre mocks

```typescript
// Unitários → mockar tudo (fetch, Redis, BullMQ)
// Integração de rota → mockar BullMQ, não mockar Fastify
// Integração de idempotência → Redis real, fetch mockado
// E2E → nada mockado
```

### Sobre limpeza de estado

```typescript
// Sempre limpar fila entre testes que usam Redis real:
beforeEach(async () => {
  await queue.obliterate({ force: true })
})

// Sempre fechar conexões no afterAll para evitar hanging:
afterAll(async () => {
  await queue.close()
  await worker.close()
  await connection.quit()
})
```

### Sobre assertions

```typescript
// Usar expect do Vitest — não instalar chai ou jest-dom
// Para verificar tipos: expect(value).toBeTypeOf('string')
// Para arrays: expect(arr).toHaveLength(n)
// Para objetos parciais: expect(obj).toMatchObject({ key: value })
// Para null: expect(value).toBeNull()
// Para não-null: expect(value).not.toBeNull()
```

### Sobre tempo nos testes E2E

```typescript
// Worker precisa de tempo para processar — usar polling ou sleep:
const waitForCompletion = async (jobId: string, maxWait = 10000): Promise<JobStatusResponse> => {
  const start = Date.now()
  while (Date.now() - start < maxWait) {
    const res = await fetch(`http://localhost:3000/jobs/${jobId}`)
    const data = await res.json()
    if (data.status === 'completed' || data.status === 'failed') return data
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`Job ${jobId} did not complete within ${maxWait}ms`)
}
```

---

## Docker para testes

### Adição no docker-compose.yml

```yaml
# Serviço de teste — roda a suíte e encerra
test:
  build:
    context: .
    target: dev
  command: npm test
  environment:
    - NODE_ENV=test
    - REDIS_HOST=redis
    - REDIS_PORT=6379
  depends_on:
    redis:
      condition: service_healthy
  volumes:
    - .:/app
    - /app/node_modules
```

### Como rodar testes via Docker

```bash
# Rodar todos os testes
docker compose run --rm test

# Rodar apenas unitários
docker compose run --rm test npm run test:unit

# Rodar apenas integração
docker compose run --rm test npm run test:integration

# Rodar apenas E2E
docker compose run --rm test npm run test:e2e

# Com coverage
docker compose run --rm test npm run test:coverage
```

---

## Regras anti-delírio

- Não usar Jest — somente Vitest
- Não instalar Supertest — usar `app.inject()` do Fastify nas rotas
- Não mockar o Fastify — testá-lo diretamente com inject é o correto
- Não criar testes que dependem de ordem de execução
- Não usar `setTimeout` fixo nos testes — usar polling com limite
- Não testar implementação interna — testar comportamento observável
- Não criar arquivo `__mocks__` global — usar `vi.mock()` por arquivo
- Não subir servidor real nos testes unitários e de integração de rota

---

## Regras de simplicidade

- Cada arquivo de teste deve ser independente (sem setup global compartilhado)
- Um `describe` principal por arquivo, sub-describes por categoria
- Nome do teste deve descrever o comportamento: `deve retornar 400 quando adId estiver ausente`
- Sem helper desnecessário — extrair helper só quando reutilizado em 3+ testes
- Assertions diretas — sem abstração de `expectSuccess()` ou similar

---

## Formato da resposta

Responder com:

1. `package.json` atualizado (somente o diff das mudanças — scripts e devDependencies)
2. `vitest.config.ts` completo
3. `src/tests/helpers/payloads.ts` completo
4. `src/tests/helpers/app.ts` completo
5. `src/tests/unit/violation.schema.test.ts` completo
6. `src/tests/unit/takedown.worker.test.ts` completo
7. `src/tests/integration/webhook.route.test.ts` completo
8. `src/tests/integration/jobs.route.test.ts` completo
9. `src/tests/integration/idempotency.test.ts` completo
10. `src/tests/e2e/full-flow.test.ts` completo
11. Trecho do `docker-compose.yml` com o serviço `test`

Não reescrever arquivos que não mudam.

---

## Critérios de aceite

- `docker compose run --rm test` executa e todos os testes passam
- Testes unitários não fazem chamadas de rede reais
- Testes de integração de rota não precisam de Redis rodando
- Testes de idempotência e E2E funcionam com Redis real do Docker
- Nenhum teste depende de estado deixado por outro teste
- Zero `any` no código de teste
- Testes encerram sem processos pendurados (sem hanging)

---

## Checklist antes de responder

- [x] Vitest está configurado com pool: 'forks' e timeout adequado?
- [x] Testes unitários usam apenas mocks — sem dependências reais?
- [x] Testes de rota usam `app.inject()` — sem `listen()`?
- [x] Testes de idempotência limpam a fila no `beforeEach`?
- [x] Testes E2E fecham todas as conexões no `afterAll`?
- [x] Helper `waitForCompletion` tem limite de tempo para evitar loop infinito?
- [x] Todos os 6 grupos de testes estão implementados?
- [x] Nenhuma dependência de teste foi adicionada em `dependencies` (só `devDependencies`)?
- [x] Zero `any` no código de teste?
- [x] Os nomes dos testes descrevem o comportamento em português (ou inglês consistente)?

---

## Contagem mínima de testes esperada

| Arquivo                        | Mínimo de casos |
|--------------------------------|-----------------|
| violation.schema.test.ts       | 20 casos        |
| takedown.worker.test.ts        | 10 casos        |
| webhook.route.test.ts          | 20 casos        |
| jobs.route.test.ts             | 15 casos        |
| idempotency.test.ts            | 8 casos         |
| full-flow.test.ts              | 8 casos         |
| **Total mínimo**               | **81 casos**    |
