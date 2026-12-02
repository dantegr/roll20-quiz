FROM node:22-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/browser-extension/package.json apps/browser-extension/
COPY packages/schemas/package.json packages/schemas/
COPY packages/protocol/package.json packages/protocol/
RUN npm ci
COPY --chown=node:node . .
RUN npm exec -- prisma generate
USER node
ENV NODE_ENV=production
EXPOSE 3000
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec ./node_modules/.bin/tsx apps/api/src/server.ts"]
