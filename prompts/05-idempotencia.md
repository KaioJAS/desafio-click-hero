# 05 · Idempotência — Deduplicação por adId + tenantId

## Objetivo

Garantir que o mesmo par `adId + tenantId` não gere dois jobs simultâneos na fila.
Se um job com esse par já estiver ativo (waiting, active, delayed), rejeitar ou retornar o existente.

---

## Contexto

- BullMQ já configurado e funcional (passo 04)
- A fila `takedown` já existe
- O BullMQ possui suporte nativo a `jobId` customizado — usaremos isso

---

## Escopo

Alterar:

- `src/queue/takedown.queue.ts` — função de `addJob` com `jobId` customizado
- `src/routes/webhook.ts` — tratar o caso de job duplicado

---

## Fora do escopo

Não criar:

- Tabela ou cache externo para rastrear jobs
- Middleware de deduplicação
- Lógica complexa de "fila de fila"
- Limpeza automática de jobs antigos

---

## Restrições técnicas

### Estratégia: `jobId` customizado no BullMQ

O BullMQ garante unicidade por `jobId`. Se um job com o mesmo ID já existir na fila
em estado `waiting`, `active` ou `delayed`, a tentativa de adicionar é ignorada e
retorna `null` ou o job existente.

```typescript
// jobId customizado = combinação determinística de adId + tenantId
const jobId = `${adId}:${tenantId}`

await queue.add('takedown', jobData, {
  jobId,           // garante deduplicação
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 }
})
```

### Comportamento esperado

| Situação                                  | Resultado                                      |
|-------------------------------------------|------------------------------------------------|
| Primeiro POST com adId + tenantId         | Job criado → 202 com o `jobId`                 |
| Segundo POST com mesmo adId + tenantId (job ativo) | Job já existe → 202 com o `jobId` existente |
| POST com mesmo par (job já completado/falho) | Novo job criado normalmente                  |

### Detectar job duplicado

```typescript
const job = await queue.add('takedown', data, { jobId, ...options })

// BullMQ retorna o job existente se o jobId já estiver na fila
// Verificar se o job retornado já existia: job.id === jobId e job.timestamp < Date.now()
// Ou simplesmente usar o job retornado — o BullMQ lida com isso
```

### Resposta para job duplicado

Retornar 202 normalmente com o `jobId` existente — não retornar 409.
A idempotência aqui é silenciosa: o cliente recebe o mesmo `jobId` se já existir.

---

## Regras anti-delírio

- Não criar uma tabela Redis manual para rastrear jobs — usar o jobId nativo do BullMQ
- Não fazer lookup no Redis antes de adicionar — o BullMQ já garante isso com jobId único
- Não retornar 409 Conflict — o comportamento esperado é idempotente, não restritivo
- Não usar `crypto.randomUUID()` mais — o jobId agora é determinístico

---

## Regras de simplicidade

- A deduplicação inteira cabe em uma linha: `jobId: \`${adId}:${tenantId}\``
- Não criar função auxiliar para gerar o jobId se a lógica for trivial
- Não alterar o worker — a deduplicação é só na enfileiração

---

## Formato da resposta

Responder com:

1. Trecho atualizado de `src/routes/webhook.ts` mostrando o `jobId` customizado
2. Explicação de como o BullMQ garante a deduplicação nativamente
3. Exemplo de curl mostrando dois POSTs com mesmo adId + tenantId retornando o mesmo jobId

---

## Critérios de aceite

- Dois POSTs com mesmo `adId + tenantId` retornam o mesmo `jobId`
- Apenas um job existe na fila para aquele par
- Um novo POST após o job ser completado cria um novo job normalmente
- Nenhuma dependência extra foi adicionada

---

## Checklist antes de responder

- [x] O `jobId` público usa `${adId}:${tenantId}`?
- [x] O `crypto.randomUUID()` foi removido?
- [x] A resposta continua sendo 202 mesmo em caso de duplicata?
- [x] Nenhum Redis lookup manual foi criado?
- [x] O worker não foi alterado?
