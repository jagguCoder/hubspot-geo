# syntax=docker/dockerfile:1
# Optional self-hosted API (reference only). No external DB needed.
# Reads generated city config/bundle from disk at /app/packages/cities/generated.
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=deps /app/node_modules ./node_modules
COPY packages/api ./packages/api
COPY packages/core ./packages/core
COPY packages/cities/generated ./packages/cities/generated
EXPOSE 3000
CMD ["npx", "tsx", "packages/api/src/server.ts"]
