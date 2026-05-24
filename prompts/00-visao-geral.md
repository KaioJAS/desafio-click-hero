# 00 · Visão Geral — FURY Click Hero (Desafio Técnico)

## Objetivo

Construir uma mini-API REST em Node.js + TypeScript que simula o fluxo de
processamento de violações de anúncios do sistema FURY (gestor de tráfego pago com IA).

O escopo é inteiramente backend. Sem frontend, sem autenticação, sem banco de dados relacional.

---

## O que deve existir ao final

| Peça           | Responsabilidade                                                     |
|----------------|----------------------------------------------------------------------|
| API HTTP       | Receber webhook POST e expor GET de status de job                    |
| Validação Zod  | Garantir payload correto; retornar 400 detalhado se inválido         |
| BullMQ         | Fila de jobs `takedown` com retry e idempotência                     |
| Worker         | Consumir job, chamar JSONPlaceholder, tratar sucesso/falha/timeout   |
| Redis          | Backend de fila (via Docker)                                         |
| Docker         | Tudo roda via container — zero instalação no host                    |
| Testes         | Validar schema, rotas, fila, idempotência e fluxo E2E via Vitest     |
| Observabilidade | Logs estruturados com correlação por requestId/jobId                |
| Robustez       | Env validado, shutdown gracioso, lockfile e Docker prod não-root     |

---

## Stack obrigatória

- **Runtime**: Node.js 20 (LTS)
- **Linguagem**: TypeScript (strict mode)
- **Framework HTTP**: Fastify (preferível por performance e tipagem) ou Express
- **Validação**: Zod
- **Fila**: BullMQ
- **Cache/Fila backend**: Redis 7
- **Containerização**: Docker + Docker Compose
- **HTTP client**: fetch nativo (Node 20) ou axios — sem libs extras além disso
- **Testes**: Vitest + Fastify inject
- **Logging**: Pino/Fastify logger + pino-pretty em desenvolvimento

---

## Endpoints

```
POST /webhook/violation   → valida payload, enfileira job takedown
GET  /jobs/:id            → retorna status atual do job
```

---

## Restrições globais (valem para todos os MDs desta série)

- Sem `any` espalhado — tipagem consistente em todo o projeto
- Sem banco de dados relacional (PostgreSQL, MySQL, SQLite)
- Sem autenticação/JWT/sessão
- Sem frontend
- Sem libs desnecessárias — instalar somente o que for usar
- Sem abstrações prematuras — camadas só se houver razão clara
- Código deve funcionar com `docker compose up` sem passos extras

---

## Estrutura de arquivos esperada ao final

```
fury-click-hero/
├── docker-compose.yml
├── Dockerfile
├── package.json
├── package-lock.json
├── tsconfig.json
├── vitest.config.ts
├── .env.example
├── README.md
└── src/
    ├── index.ts              ← entry point da API
    ├── config/
    │   ├── env.ts            ← validação de variáveis de ambiente
    │   └── http.ts           ← constantes HTTP compartilhadas
    ├── routes/
    │   ├── webhook.ts        ← POST /webhook/violation
    │   └── jobs.ts           ← GET /jobs/:id
    ├── schemas/
    │   └── violation.ts      ← schema Zod do payload
    ├── queue/
    │   ├── connection.ts     ← conexão Redis compartilhada
    │   ├── takedown.queue.ts ← definição da fila BullMQ
    │   └── takedown.worker.ts← worker + lógica de retry
    ├── lib/
    │   ├── logger.ts         ← logger Pino compartilhado
    │   └── correlation.ts    ← helpers de correlação/requestId
    ├── types/
    │   └── index.ts          ← tipos TypeScript compartilhados
    └── tests/
        ├── helpers/          ← factories e app Fastify de teste
        ├── unit/             ← testes unitários
        ├── integration/      ← testes de rotas e idempotência
        └── e2e/              ← fluxo completo com servidor + Redis reais
```

---

## Ordem de implementação recomendada

1. `01-infraestrutura-docker.md` — Docker, Redis, ambiente base
2. `02-projeto-base-typescript.md` — scaffold Node/TS, Fastify, tsconfig
3. `03-webhook-validacao.md` — rota POST + Zod + resposta 400
4. `04-bullmq-worker.md` — fila, worker, retry, chamada HTTP
5. `05-idempotencia.md` — deduplicação por adId + tenantId
6. `06-endpoint-status.md` — GET /jobs/:id
7. `07-observabilidade.md` — logging estruturado e correlação
8. `08-testes.md` — Vitest, unitários, integração e E2E
9. `09-readme.md` — README final com instruções de uso, testes e observabilidade
10. `CHECKLIST.md` — validação final antes de entregar

---

## Critérios de aceite globais

- `docker compose up` sobe tudo sem erro
- POST com payload válido retorna 202 com jobId
- POST com payload inválido retorna 400 com erros detalhados
- Worker chama JSONPlaceholder e trata 2xx/4xx/5xx/timeout
- Job falho é retentado até 3x com backoff exponencial
- Mesmo adId + tenantId não gera job duplicado na fila
- GET /jobs/:id retorna `{ jobId, status, attempts, result, error }`
- `docker compose run --rm test` executa a suíte automatizada com sucesso
- Logs estruturados cobrem HTTP, validação, fila e worker com `requestId` ou `jobId`
- Variáveis de ambiente são validadas no startup
- Shutdown gracioso fecha API, worker, fila e Redis
- Dockerfile usa `npm ci` e usuário não-root no stage de produção
- Webhook rejeita `Content-Type` não JSON e limita body excessivo
- Zero `any` no código TypeScript
- README com instruções claras para rodar, testar e validar localmente
