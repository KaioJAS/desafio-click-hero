# 09 · README — Documentação do Projeto

## Objetivo

Escrever o `README.md` do repositório público no GitHub.
O README deve ser claro o suficiente para um avaliador técnico rodar o projeto
sem nenhum conhecimento prévio e entender as decisões tomadas.

---

## Contexto

- Desafio técnico para vaga Full Stack Pleno no projeto FURY
- Projeto completo, funcional, testado e observável (todos os passos anteriores concluídos)
- Repositório será avaliado por engenheiros sêniores

---

## Escopo

Criar:

- `README.md` na raiz do projeto

---

## Fora do escopo

Não incluir:

- Documentação de API em formato Swagger/OpenAPI (não foi pedido)
- Badges de CI/CD (não existe pipeline)
- Contribuição / licença (desnecessário para desafio)
- Seções de marketing ou sobre a empresa

---

## Estrutura obrigatória do README

### 1. Título e descrição curta (2-3 linhas)

O que é o projeto e o que ele faz.

### 2. Stack

Lista simples das tecnologias usadas.

### 3. Pré-requisitos

```
- Docker
- Docker Compose
```

Apenas isso. Nada mais é necessário no host.

### 4. Variáveis de ambiente

Documentar as variáveis de `.env.example`, incluindo:

```env
PORT=3000
REDIS_HOST=redis
REDIS_PORT=6379
NODE_ENV=development
LOG_LEVEL=debug
TAKEDOWN_QUEUE_NAME=takedown
```

Explicar que `.env` é opcional porque o Compose tem defaults, mas pode ser criado
a partir do `.env.example` para customização local.

### 5. Como rodar

```bash
# 1. Clone o repositório
git clone <url>
cd fury-click-hero

# 2. Copie o .env
cp .env.example .env

# 3. Suba os containers
docker compose up
```

O servidor estará disponível em `http://localhost:3000`

### 6. Como testar

Documentar:

```bash
docker compose run --rm test
docker compose run --rm test npm run test:unit
docker compose run --rm test npm run test:integration
docker compose run --rm test npm run test:e2e
```

### 7. Endpoints

Tabela clara com:
- Método + rota
- Descrição
- Exemplo de request
- Exemplo de response (sucesso e erro)

### 8. Exemplos de uso (curl)

```bash
# Enviar webhook válido
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{
    "adId": "ad-001",
    "tenantId": "tenant-abc",
    "violationType": "PROHIBITED_TERM",
    "severity": "HIGH",
    "detectedAt": "2024-01-15T10:30:00Z"
  }'

# Consultar status do job (usar jobId retornado acima)
curl http://localhost:3000/jobs/ad-001:tenant-abc

# Testar payload inválido
curl -X POST http://localhost:3000/webhook/violation \
  -H "Content-Type: application/json" \
  -d '{"adId": "ad-001"}'
```

### 9. Observabilidade

Explicar brevemente:
- logs estruturados via Pino/Fastify
- `pino-pretty` apenas em desenvolvimento
- correlação por `requestId` em HTTP e `jobId` em fila/worker
- logs em `stdout`, sem arquivo em disco

### 10. Decisões técnicas (breve)

Explicar em 5-7 bullet points as decisões não óbvias:
- Por que Fastify (não Express)
- Por que jobId customizado para idempotência
- Como o retry funciona
- Como o timeout foi implementado
- Por que Vitest e Fastify inject nos testes
- Por que Pino/Fastify logger para observabilidade
- Por que env validation, body limit, lockfile e Docker não-root foram adicionados

### 11. Segurança e robustez

Explicar brevemente:
- `.env` fora do Git
- `package-lock.json` e `npm ci`
- validação de env com Zod
- limite de body e exigência de `Content-Type: application/json`
- shutdown gracioso
- Docker de produção com usuário não-root

### 12. Estrutura do projeto

Árvore de pastas com descrição de cada arquivo principal.

---

## Tom e estilo

- Direto e técnico — sem marketing
- Código de exemplo deve funcionar (testar antes de escrever)
- Português ou inglês — escolher um e manter consistente (neste projeto, usar português)

---

## Regras anti-delírio

- Não documentar features que não existem
- Não prometer que funciona em Windows/Mac sem testar (Docker resolve isso)
- Não criar seção de FAQ sem perguntas reais
- Não exagerar na descrição do projeto

---

## Critérios de aceite

- Um engenheiro sem contexto consegue rodar com `docker compose up` seguindo o README
- Os exemplos de `curl` funcionam e retornam o esperado
- Os comandos de teste funcionam como documentado
- A seção de observabilidade reflete a implementação real
- A seção de segurança e robustez reflete a implementação real
- As decisões técnicas estão documentadas de forma objetiva
- Nenhuma feature inexistente foi documentada

---

## Checklist antes de responder

- [x] Os comandos `curl` estão corretos e funcionam?
- [x] Os comandos de teste estão corretos e funcionam?
- [x] O pré-requisito é só Docker?
- [x] As variáveis de ambiente estão documentadas?
- [x] As decisões técnicas cobrem idempotência, retry, timeout, testes e observabilidade?
- [x] As decisões técnicas cobrem validação de env, lockfile, body limit e Docker não-root?
- [x] A estrutura de pastas está atualizada?
- [x] Está em português consistente?
