FROM node:24-alpine AS build

WORKDIR /app
COPY package.json ./
COPY config ./config
COPY 前端代码 ./前端代码
RUN node 前端代码/scripts/build.mjs

FROM caddy:2.8-alpine

COPY --from=build /app/前端代码/dist /srv/
COPY deploy/Caddyfile /etc/caddy/Caddyfile

EXPOSE 80 443

# Caddy 默认命令会读取上面的 Caddyfile，并为 SITE_ADDRESS 自动申请 HTTPS 证书。
