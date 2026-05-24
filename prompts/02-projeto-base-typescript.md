# 02 · Projeto Base — Node.js + TypeScript + Fastify

## Objetivo

Criar o scaffold inicial do projeto: `package.json`, `tsconfig.json`, entry point
da API com Fastify e a estrutura de pastas conforme definida na visão geral.

---

## Contexto

- Node.js 20 rodando em Docker
- TypeScript em strict mode
- Fastify como framework HTTP
- Estrutura de pastas já definida em `00-visao-geral.md`
- Ainda não implementar rotas reais — apenas o servidor funcionando

---

## Escopo

Criar:

- `package.json` com as dependências necessárias
- `tsconfig.json` com strict mode habilitado
- `src/index.ts` — entry point que sobe o servidor Fastify
- Pastas vazias (ou com arquivos de índice mínimos): `routes/`, `schemas/`, `queue/`, `types/`
- `src/types/index.ts` — tipos base do domínio

---

## Fora do escopo

Não criar:

- Rotas reais (serão feitas nos próximos MDs)
- Lógica de fila ou worker
- Testes
- Linting/Prettier (opcional, não obrigatório para o desafio)

---

## Dependências a instalar

**Produção:**
```
fastify
@fastify/formbody
zod
bullmq
ioredis
```

**Desenvolvimento:**
```
typescript
tsx
@types/node
```

Não instalar nada além dessas. Se surgir necessidade de outra lib, justificar.

---

## Restrições técnicas

- `tsconfig.json` deve ter `strict: true`, `target: ES2022`, `module: NodeNext`, `moduleResolution: NodeNext`
- Sem `any` — usar `unknown` onde o tipo não é conhecido e fazer narrowing
- Entry point em `src/index.ts`
- Porta lida de `process.env.PORT` com fallback para `3000`
- Fastify com `logger: true` em dev para facilitar debug
- O servidor deve logar a porta ao subir

---

## Tipos base esperados em `src/types/index.ts`

```typescript
// Tipos do domínio da aplicação

export type ViolationType = 'PROHIBITED_TERM' | 'BRAND_VIOLATION' | 'COMPLIANCE_FAIL'
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

export interface ViolationPayload {
  adId: string
  tenantId: string
  violationType: ViolationType
  severity: Severity
  detectedAt: string // ISO 8601
}

export interface JobStatusResponse {
  jobId: string
  status: string
  attempts: number
  result: unknown
  error: string | null
}
```

---

## Comportamento esperado do entry point

```bash
# Ao subir, deve logar algo como:
# Server listening on port 3000

# GET / deve retornar 404 (sem rota raiz)
# A API deve estar pronta para receber rotas nos próximos passos
```

---

## Regras anti-delírio

- Não criar rotas ainda
- Não inicializar Redis ou BullMQ ainda
- Não usar `express` — apenas Fastify
- Não criar barrel files (`index.ts`) desnecessários em cada pasta
- Não adicionar middleware de autenticação

---

## Regras de simplicidade

- `src/index.ts` deve ser simples: criar app Fastify, registrar rotas (placeholder), listen
- Sem camadas de abstração para o servidor
- Sem decorators ou plugins customizados por enquanto

---

## Formato da resposta

Responder com:

1. `package.json` completo
2. `tsconfig.json` completo
3. `src/index.ts`
4. `src/types/index.ts`
5. Lista das pastas a criar (mesmo que vazias)
6. Comando para instalar dependências via Docker (não rodar no host)

---

## Critérios de aceite

- `docker compose up` sobe o servidor sem erro
- Logs mostram "Server listening on port 3000"
- TypeScript compila sem erros
- Nenhum `any` no código gerado
- Estrutura de pastas bate com a definida em `00-visao-geral.md`

---

## Checklist antes de responder

- [x] `strict: true` no tsconfig?
- [x] Porta lida do `.env`?
- [x] Nenhuma dependência extra além das listadas?
- [x] Sem `any` no código?
- [x] Sem rotas ou lógica de fila ainda?
