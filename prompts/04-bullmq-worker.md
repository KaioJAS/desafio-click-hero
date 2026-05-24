# 04 · BullMQ + Worker + Retry + Chamada HTTP

## Objetivo

Implementar a fila BullMQ `takedown`, o worker que processa os jobs e a chamada HTTP
para o JSONPlaceholder simulando a integração com a Meta API.
Integrar a fila ao endpoint do passo 03 — o `jobId` agora virá do BullMQ.

---

## Contexto

- Fastify rodando, rota POST /webhook/violation validando payload (passo 03)
- Redis disponível em `redis:6379` dentro da rede Docker
- Fila e worker rodarão no mesmo processo da API por simplicidade

---

## Escopo

Criar:

- `src/queue/connection.ts` — instância do `IORedis` compartilhada
- `src/queue/takedown.queue.ts` — definição da fila `takedown`
- `src/queue/takedown.worker.ts` — worker com lógica de retry e chamada HTTP
- Atualizar `src/routes/webhook.ts` — integrar o `addJob` real do BullMQ
- Atualizar `src/index.ts` — inicializar o worker junto com a API

---

## Fora do escopo

Não criar:

- Dashboard de monitoramento (Bull Board etc.)
- Múltiplas filas
- Dead letter queue manual (o BullMQ já lida com jobs falhos)
- Persistência em banco de dados dos resultados
- Lógica de negócio real (a chamada HTTP é apenas simulação)

---

## Restrições técnicas

### Conexão Redis

```typescript
// src/queue/connection.ts
// Usar IORedis diretamente — BullMQ exige isso
// Lê REDIS_HOST e REDIS_PORT do process.env
// maxRetriesPerRequest: null (obrigatório para BullMQ)
```

### Definição da fila

```typescript
// src/queue/takedown.queue.ts
// Nome da fila: 'takedown'
// Usar a conexão de connection.ts
// Exportar a instância da Queue
```

### Worker

```typescript
// src/queue/takedown.worker.ts
// Processar jobs da fila 'takedown'
// Fazer GET para https://jsonplaceholder.typicode.com/posts/1
// Usar fetch nativo do Node 20 com AbortController para timeout de 5s
// Tratar: sucesso 2xx, falha 4xx/5xx, timeout, erro de rede
```

### Configuração de retry (obrigatória)

```typescript
// Ao adicionar job na fila:
{
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 1000  // 1s, 2s, 4s
  }
}
```

### Comportamento do worker por cenário

| Cenário              | Ação                                                    |
|----------------------|---------------------------------------------------------|
| HTTP 2xx             | Job completo com sucesso — salvar status code no result |
| HTTP 4xx/5xx         | Lançar `Error` com status — BullMQ faz retry            |
| Timeout (>5s)        | Lançar `Error('Request timeout')` — BullMQ faz retry    |
| Erro de rede         | Lançar o erro — BullMQ faz retry                        |
| 3 tentativas falhas  | Job vai para estado `failed` automaticamente            |

### Integração na rota POST

- Substituir `crypto.randomUUID()` por `job.id` retornado pelo BullMQ
- O `jobId` na resposta 202 deve ser o ID real do job na fila

### Dados do job (jobData)

```typescript
interface TakedownJobData {
  adId: string
  tenantId: string
  violationType: ViolationType
  severity: Severity
  detectedAt: string
}
```

---

## Regras anti-delírio

- Não usar `bull` (versão antiga) — usar apenas `bullmq`
- Não criar sistema de callbacks ou eventos customizados além do necessário
- Não persistir resultado em Redis manualmente — o BullMQ já armazena `returnvalue` e `failedReason`
- Não inventar lógica de negócio para o resultado da chamada HTTP — apenas tratar sucesso/falha
- Não fazer parse do body da resposta do JSONPlaceholder — não é necessário

---

## Regras de simplicidade

- O worker deve ser uma função simples — sem classe
- A conexão Redis deve ser uma única instância exportada
- O timeout com AbortController deve ser simples: `setTimeout` + `controller.abort()`
- Não criar abstrações para o cliente HTTP — usar fetch diretamente

---

## Formato da resposta

Responder com:

1. `src/queue/connection.ts` completo
2. `src/queue/takedown.queue.ts` completo
3. `src/queue/takedown.worker.ts` completo
4. Trecho atualizado de `src/routes/webhook.ts` (só o que muda — não reescrever tudo)
5. Trecho atualizado de `src/index.ts` (só a inicialização do worker)
6. Exemplo de log esperado em caso de sucesso e falha

---

## Critérios de aceite

- POST válido retorna 202 com o `jobId` real do BullMQ
- Worker processa o job e chama JSONPlaceholder
- Sucesso HTTP 2xx → job marcado como `completed`
- Falha simulada → job retentado até 3x com backoff exponencial
- Após 3 falhas → job marcado como `failed`
- Timeout de 5s funciona sem travar o processo
- Zero `any` no código

---

## Checklist antes de responder

- [x] `maxRetriesPerRequest: null` está na conexão IORedis?
- [x] O retry usa `type: 'exponential'` com `delay: 1000`?
- [x] O timeout usa `AbortController` com 5000ms?
- [x] O worker lança `Error` em caso de falha (não retorna)?
- [x] O `jobId` na resposta vem de `job.id` do BullMQ?
- [x] Nenhum `any` no código?
