FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/browser-extension/package.json apps/browser-extension/
COPY packages/schemas/package.json packages/schemas/
COPY packages/protocol/package.json packages/protocol/
RUN npm ci
COPY . .
RUN npm exec -- vite build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY --chmod=644 apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
