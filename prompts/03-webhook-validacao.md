# 03 · Webhook + Validação Zod

## Objetivo

Implementar o endpoint `POST /webhook/violation` que valida o payload com Zod
e retorna resposta adequada — 202 se válido, 400 com erros detalhados se inválido.

A fila BullMQ ainda não será integrada aqui — apenas a rota e a validação.

---

## Contexto

- Fastify já está rodando (passo 02)
- Tipos base já existem em `src/types/index.ts`
- Ainda sem integração com BullMQ (será no passo 04)
- O endpoint deve simular o aceite do job retornando um `jobId` placeholder por ora

---

## Escopo

Criar:

- `src/schemas/violation.ts` — schema Zod do payload
- `src/routes/webhook.ts` — handler da rota POST
- Registrar a rota no `src/index.ts`

---

## Fora do escopo

Não criar:

- Integração com BullMQ (ainda)
- Persistência do job
- Autenticação ou verificação de assinatura do webhook
- Rate limiting

---

## Payload esperado (POST /webhook/violation)

```json
{
  "adId": "string (obrigatório, não vazio)",
  "tenantId": "string (obrigatório, não vazio)",
  "violationType": "PROHIBITED_TERM | BRAND_VIOLATION | COMPLIANCE_FAIL",
  "severity": "LOW | MEDIUM | HIGH | CRITICAL",
  "detectedAt": "ISO 8601 datetime"
}
```

---

## Restrições técnicas

### Validação Zod

- `adId`: string, mínimo 1 caractere
- `tenantId`: string, mínimo 1 caractere
- `violationType`: enum restrito aos três valores válidos
- `severity`: enum restrito aos quatro valores válidos
- `detectedAt`: string, deve ser datetime ISO 8601 válido — usar `z.string().datetime()`
- Todos os campos são obrigatórios

### Resposta de sucesso (202)

```json
{
  "jobId": "uuid-gerado",
  "status": "queued"
}
```

- Usar `crypto.randomUUID()` para gerar o `jobId` (nativo do Node 20, sem dependência)

### Resposta de erro (400)

```json
{
  "error": "Validation failed",
  "details": [
    {
      "field": "severity",
      "message": "Invalid enum value. Expected 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'"
    }
  ]
}
```

- Mapear os erros do Zod para o formato acima — `field` vem do `path[0]`, `message` do `message`
- Não expor o stack trace do Zod diretamente

---

## Regras anti-delírio

- Não integrar BullMQ ainda — o `jobId` será apenas gerado localmente
- Não criar middleware global de validação — validar dentro da rota por ora
- Não usar `fastify-zod` ou plugins externos — validar manualmente com `schema.safeParse()`
- Não assumir que o `detectedAt` precisa ser uma data futura ou passada específica
- Não logar dados sensíveis do payload

---

## Regras de simplicidade

- O handler da rota deve ser simples: parse → validate → respond
- Não criar classe de erro customizada se um objeto simples resolver
- Não criar serviço separado para validação — schema + handler na mesma feature

---

## Formato da resposta

Responder com:

1. `src/schemas/violation.ts` completo
2. `src/routes/webhook.ts` completo
3. Trecho de `src/index.ts` mostrando como registrar a rota (não reescrever o arquivo inteiro)
4. Exemplos de `curl` para testar sucesso e falha

---

## Critérios de aceite

- POST com payload válido retorna 202 + `{ jobId, status: "queued" }`
- POST com campo faltando retorna 400 + detalhes do erro
- POST com `violationType` inválido retorna 400 com mensagem clara
- POST com `detectedAt` inválido retorna 400
- Zero `any` no código

---

## Checklist antes de responder

- [x] O schema Zod cobre todos os campos obrigatórios?
- [x] O 400 retorna `field` e `message` mapeados dos erros do Zod?
- [x] O 202 retorna `jobId` gerado com `crypto.randomUUID()`?
- [x] Nenhum plugin externo de validação foi instalado?
- [x] A integração com BullMQ foi deixada para o próximo passo?
