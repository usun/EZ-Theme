ARG NODE_IMAGE=public.ecr.aws/docker/library/node:25.6.0-bookworm-slim@sha256:3746b7c78e343062cbad1a1a9f22e582e2aaeda5b183b7050b5831e22f988730
ARG NGINX_IMAGE=public.ecr.aws/docker/library/nginx:1.28-alpine@sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236

FROM ${NODE_IMAGE} AS build
WORKDIR /app

# npm 版本与现有锁文件及工具链声明保持一致，仅安装在构建阶段。
RUN npm install --global npm@11.8.0 --no-audit --no-fund
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm npm ci --include=dev --no-audit --no-fund

COPY .env.production babel.config.js vue.config.js ./
COPY scripts/ ./scripts/
COPY public/ ./public/
COPY src/ ./src/
RUN npm run check:env && npm run build

FROM ${NGINX_IMAGE} AS runtime
ENV XBOARD_UPSTREAM=http://xboard:7001
COPY docker/default.conf.template /etc/nginx/templates/default.conf.template
COPY docker/ssl/origin.crt /etc/nginx/ssl/origin.crt
COPY docker/ssl/origin.key /etc/nginx/ssl/origin.key
RUN chmod 600 /etc/nginx/ssl/origin.key
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 80 443
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:80/healthz || exit 1
