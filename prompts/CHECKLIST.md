# CHECKLIST · Validação Final antes da Entrega

Use este checklist antes de submeter o link do repositório.
Cada item deve ser verificado manualmente — não confiar em "acho que funciona".

---

## 1. Setup e Docker

- [x] `docker compose up` sobe sem erros
- [x] API está disponível em `http://localhost:3000`
- [x] Redis está conectado (sem erros de conexão nos logs)
- [ ] `docker compose down` encerra tudo limpo
- [x] `.env.example` está no repositório (`.env` real não está — no `.gitignore`)

---

## 2. POST /webhook/violation

### Payload válido
- [x] Retorna **202** com `{ jobId, status: "queued" }`
- [x] `jobId` tem o formato `adId:tenantId`
- [x] Job aparece na fila do BullMQ

### Payload inválido — campo faltando
- [x] Retorna **400** com `{ error: "Validation failed", details: [...] }`
- [x] O campo `details` lista qual(is) campo(s) está(ão) errado(s)

### Payload inválido — enum errado (ex: `severity: "EXTREME"`)
- [x] Retorna **400** com mensagem clara sobre o valor inválido

### Payload inválido — `detectedAt` não é ISO 8601
- [x] Retorna **400**

### Payload válido — teste de idempotência
- [x] Dois POSTs com mesmo `adId + tenantId` retornam o mesmo `jobId`
- [x] Apenas um job existe na fila para aquele par

---

## 3. Worker BullMQ

- [x] Worker processa job após enfileiramento (verificar log)
- [x] Chamada HTTP para `https://jsonplaceholder.typicode.com/posts/1` acontece
- [x] Sucesso (2xx) → job marcado como `completed`
- [ ] Job com falha simulada é retentado (verificar `attempts` crescendo)
- [ ] Após 3 tentativas → job marcado como `failed`
- [x] Backoff exponencial está configurado (1s, 2s, 4s)
- [x] Timeout de 5s está implementado com `AbortController`

---

## 4. GET /jobs/:id

- [x] Retorna **200** com `{ jobId, status, attempts, result, error }` para job existente
- [x] `status` reflete o estado real: `waiting`, `active`, `completed`, `failed`
- [x] `attempts` é um número (não string, não undefined)
- [x] `result` é `null` antes de completar, objeto após completar
- [x] `error` é `null` quando não há falha, string da mensagem quando há
- [x] Retorna **404** com `{ error: "Job not found", jobId }` para ID inexistente

---

## 5. Qualidade de código

- [x] Zero ocorrências de `: any` no código TypeScript
- [x] `tsconfig.json` tem `"strict": true`
- [x] Nenhuma dependência instalada além das necessárias
- [x] Sem `console.log` de debug esquecido no código
- [x] Sem código comentado ou morto

---

## 6. Repositório e README

- [ ] Repositório está **público** no GitHub
- [x] `README.md` existe na raiz
- [x] Os comandos do README funcionam como documentado
- [x] `.env` está no `.gitignore`
- [x] `.env.example` está no repositório com valores padrão
- [ ] Nenhum secret ou credencial no histórico do Git

---

## 7. Observabilidade e logging

- [x] `pino-pretty` está apenas em `devDependencies`
- [x] `.env.example` documenta `LOG_LEVEL`
- [x] Fastify usa a instância centralizada do logger Pino
- [x] Logs HTTP carregam `requestId`
- [x] Logs de fila/worker carregam `jobId`
- [x] Worker loga `started`, `http-started`, `http-result`, `completed` e `failed`
- [x] Logs de chamada HTTP incluem `durationMs`
- [x] Logs do worker incluem `attempt`
- [x] Validação inválida gera `warn(validation-failed)` com campos inválidos
- [x] `pino-pretty` não é usado em `NODE_ENV=production`
- [x] Zero `console.log` em arquivos `.ts`
- [x] Nenhum payload completo é logado em `info` ou `error`
- [x] Zero ocorrências de `: any` no código de logging

---

## 8. Testes automatizados

- [x] `docker compose run --rm test` executa todos os testes com sucesso
- [x] `docker compose run --rm test npm run test:unit` executa testes unitários
- [x] `docker compose run --rm test npm run test:integration` executa testes de integração
- [x] `docker compose run --rm test npm run test:e2e` executa testes E2E
- [x] A suíte cobre schema Zod, worker, rotas, idempotência e fluxo completo
- [x] Testes de rota usam `app.inject()` sem subir servidor real
- [x] Testes unitários não fazem chamadas reais de rede
- [x] Testes com Redis limpam estado entre casos
- [x] Zero ocorrências de `: any` no código de teste

---

## 9. Segurança e robustez

- [x] `package-lock.json` está versionável para builds reproduzíveis
- [x] Dockerfile usa `npm ci`
- [x] Serviço `test` usa profile para não subir junto com `docker compose up`
- [x] Stage de produção do Docker roda com usuário não-root (`node`)
- [x] Variáveis de ambiente são validadas no startup com Zod
- [x] `.env` está ignorado e `.env.example` documenta valores seguros
- [x] Webhook rejeita `Content-Type` diferente de `application/json`
- [x] Fastify limita o body do request
- [x] Shutdown gracioso fecha Fastify, worker, fila e Redis
- [x] `coverage/` está ignorado no Git e no contexto Docker
- [x] Build do stage `prod` do Dockerfile foi validado

---

## 10. Teste de fluxo completo (end-to-end manual)

Execute a sequência abaixo e confirme cada resultado:

```bash
# 1. Subir o projeto
docker compose up -d

# 2. Enviar webhook válido
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{
    "adId": "test-001",
    "tenantId": "tenant-xyz",
    "violationType": "BRAND_VIOLATION",
    "severity": "CRITICAL",
    "detectedAt": "2024-01-15T10:30:00.000Z"
  }'
# Esperado: 202 { "jobId": "test-001:tenant-xyz", "status": "queued" }

# 3. Aguardar processamento (2-3 segundos)

# 4. Consultar status
curl http://localhost:3000/jobs/test-001:tenant-xyz
# Esperado: 200 { "jobId": "...", "status": "completed", "attempts": 1, ... }

# 5. Enviar mesmo payload novamente (idempotência)
# (mesmo curl do passo 2)
# Esperado: 202 com MESMO jobId

# 6. Testar payload inválido
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{"adId": "x", "tenantId": "y", "violationType": "INVALIDO", "severity": "HIGH", "detectedAt": "2024-01-15T10:30:00.000Z"}'
# Esperado: 400 com detalhes do erro de validação

# 7. Buscar job inexistente
curl http://localhost:3000/jobs/nao-existe
# Esperado: 404 { "error": "Job not found", "jobId": "nao-existe" }
```

- [ ] Todos os 7 passos retornaram o resultado esperado

---

## Aprovado para entrega?

Se todos os itens acima estiverem marcados: **sim, pode submeter.**

Se algum item falhar: corrija antes de entregar — avaliadores tendem a testar exatamente esses cenários.
