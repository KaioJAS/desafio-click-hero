# 01 · Infraestrutura Docker

## Objetivo

Criar toda a infraestrutura de containers para o projeto FURY Click Hero.
Ao final deste passo, `docker compose up` deve subir a API e o Redis funcionando,
sem nada instalado no host além do Docker.

---

## Contexto

- Projeto Node.js 20 + TypeScript
- Redis 7 como backend do BullMQ
- Um único serviço de aplicação (API + worker rodam no mesmo processo por ora)
- Ambiente de desenvolvimento: hot-reload com `ts-node` ou `tsx`

---

## Escopo

Criar:

- `Dockerfile` — imagem da aplicação (multi-stage: dev e prod)
- `docker-compose.yml` — orquestração de `app` + `redis`
- `.env.example` — variáveis de ambiente necessárias
- `.dockerignore` — excluir `node_modules`, `dist`, etc.

---

## Fora do escopo

Não criar:

- Nginx, proxy reverso ou load balancer
- Volumes persistentes além do Redis
- Configuração de produção/deploy
- Health checks complexos
- Múltiplos ambientes (staging, prod)

---

## Restrições técnicas

- Imagem base: `node:20-alpine` (mais leve)
- Redis: imagem oficial `redis:7-alpine`
- A porta da API deve ser configurável via `.env` (padrão: 3000)
- Redis não deve expor porta para o host em produção — só entre containers
- Em desenvolvimento, expor Redis na porta 6379 para debug local se necessário
- O container da app deve depender do Redis estar saudável antes de iniciar (`depends_on` com `condition: service_healthy`)
- Usar `tsx` para hot-reload em dev (mais rápido que ts-node)

---

## Variáveis de ambiente obrigatórias

```env
PORT=3000
REDIS_HOST=redis
REDIS_PORT=6379
NODE_ENV=development
```

---

## Comportamento esperado

```bash
# Sobe tudo
docker compose up

# Sobe em background
docker compose up -d

# Rebuilda após mudança no package.json
docker compose up --build

# Derruba tudo
docker compose down
```

---

## Regras anti-delírio

- Não criar Kubernetes, Helm ou qualquer orquestrador além do Compose
- Não criar múltiplos Dockerfiles (um basta, com stages)
- Não instalar Redis no container da app — usar o serviço separado
- Não inventar variáveis de ambiente além das necessárias
- O volume de código deve ser montado em dev para refletir mudanças sem rebuild

---

## Regras de simplicidade

- `docker compose up` deve ser o único comando necessário
- Não usar Docker Swarm ou redes complexas
- Network padrão do Compose é suficiente
- Não criar scripts shell auxiliares se não forem necessários

---

## Formato da resposta

Responder com:

1. Conteúdo do `Dockerfile` com comentários explicando cada stage
2. Conteúdo do `docker-compose.yml` completo
3. Conteúdo do `.env.example`
4. Conteúdo do `.dockerignore`
5. Qualquer observação relevante sobre decisão tomada

---

## Critérios de aceite

- `docker compose up` sobe sem erro
- Redis responde em `redis:6379` dentro da rede do Compose
- App reinicia automaticamente quando arquivo `.ts` é alterado (dev)
- Variáveis de ambiente são lidas corretamente dentro do container
- `docker compose down` derruba tudo limpo

---

## Checklist antes de responder

- [x] O Dockerfile tem stage de dev com hot-reload?
- [x] O `depends_on` garante que o Redis sobe antes da app?
- [x] As variáveis de ambiente estão documentadas no `.env.example`?
- [x] O `.dockerignore` exclui `node_modules` e `dist`?
- [x] Nada foi inventado além do que foi pedido?
