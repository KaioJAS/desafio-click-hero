# 06 · Endpoint GET /jobs/:id

## Objetivo

Implementar o endpoint `GET /jobs/:id` que retorna o status atual de um job
na fila BullMQ com o formato especificado pelo desafio.

---

## Contexto

- BullMQ funcional com fila `takedown` (passos 04 e 05)
- A conexão Redis já existe em `src/queue/connection.ts`
- O `jobId` retornado no POST é o ID para consultar aqui

---

## Escopo

Criar:

- `src/routes/jobs.ts` — handler da rota GET
- Registrar a rota no `src/index.ts`

---

## Fora do escopo

Não criar:

- Paginação ou listagem de todos os jobs
- Filtros por status
- Autenticação
- Endpoint de cancelamento de job

---

## Restrições técnicas

### Resposta esperada (200)

```typescript
{
  jobId: string,       // job.id
  status: string,      // 'waiting' | 'active' | 'completed' | 'failed' | 'delayed' | 'unknown'
  attempts: number,    // job.attemptsMade
  result: unknown,     // job.returnvalue (null se ainda não completou)
  error: string | null // job.failedReason (null se não falhou)
}
```

### Status possíveis do BullMQ

```typescript
// Usar job.getState() para obter o status atual
// Retorna: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed' | 'paused' | 'unknown'
```

### Job não encontrado (404)

```json
{
  "error": "Job not found",
  "jobId": "o-id-que-foi-buscado"
}
```

- Se `Job.fromId(queue, id)` retornar `null` → 404
- Não lançar exceção não tratada

### Busca do job

```typescript
import { Job } from 'bullmq'

// Buscar job pelo ID sem instanciar novo worker
const job = await Job.fromId(queue, id)
```

---

## Regras anti-delírio

- Não criar uma rota para listar todos os jobs
- Não buscar jobs diretamente no Redis — usar a API do BullMQ
- Não expor dados internos do BullMQ além do que o formato pede
- Não inventar campos na resposta além de `jobId`, `status`, `attempts`, `result`, `error`

---

## Regras de simplicidade

- O handler deve ser direto: buscar job → montar resposta → retornar
- Sem cache da consulta
- Sem transformações complexas do resultado

---

## Formato da resposta

Responder com:

1. `src/routes/jobs.ts` completo
2. Trecho de `src/index.ts` registrando a nova rota
3. Exemplos de curl e respostas esperadas para job encontrado e não encontrado

---

## Exemplos de resposta esperados

**Job completed:**
```json
{
  "jobId": "ad123:tenant456",
  "status": "completed",
  "attempts": 1,
  "result": { "statusCode": 200 },
  "error": null
}
```

**Job failed (após 3 tentativas):**
```json
{
  "jobId": "ad123:tenant456",
  "status": "failed",
  "attempts": 3,
  "result": null,
  "error": "Request timeout"
}
```

**Job não encontrado:**
```json
{
  "error": "Job not found",
  "jobId": "nao-existe"
}
```

---

## Critérios de aceite

- GET /jobs/:id retorna 200 com o formato correto para job existente
- GET /jobs/:id retorna 404 para job inexistente
- `status` reflete o estado real do job no BullMQ
- `attempts` mostra quantas tentativas foram feitas
- `error` é `null` quando não há falha, string quando há

---

## Checklist antes de responder

- [x] Usa `Job.fromId()` para buscar o job?
- [x] Retorna 404 quando `null` (job não encontrado)?
- [x] O formato da resposta bate exatamente com o especificado?
- [x] Nenhum campo extra foi inventado?
- [x] Sem `any` no código?
