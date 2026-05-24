# Base image shared by all stages.
FROM node:20-alpine AS base

WORKDIR /app

# Keep package manifests isolated so dependency layers can be reused.
COPY package*.json ./

# Development stage: installs all dependencies and runs tsx hot-reload.
FROM base AS dev

ENV NODE_ENV=development

RUN npm ci

COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev"]

# Build stage: compiles TypeScript into dist for the production image.
FROM base AS build

ENV NODE_ENV=development

RUN npm ci

COPY . .

RUN npm run build

# Production stage: installs only runtime dependencies and runs compiled JS.
FROM node:20-alpine AS prod

WORKDIR /app

ENV NODE_ENV=production

COPY --chown=node:node package*.json ./

RUN npm ci --omit=dev

COPY --from=build --chown=node:node /app/dist ./dist

EXPOSE 3000

USER node

CMD ["node", "dist/index.js"]
