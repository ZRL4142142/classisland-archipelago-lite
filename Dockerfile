# ---------- 构建阶段 ----------
FROM node:22-bookworm AS build
WORKDIR /app

# 原生模块（better-sqlite3）需要编译工具链；存在预编译包时自动跳过编译
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

# ---------- 运行阶段 ----------
FROM node:22-bookworm-slim AS runtime
ENV DB_TYPE=sqlite \
    SQLITE_PATH=/app/data/archipelago.db \
    GATEWAY_PORT=21196 \
    HTTP_PORT=50050 \
    GRPC_PORT=50051 \
    GATEWAY_BIND=0.0.0.0
WORKDIR /app

RUN useradd --system --uid 10001 archipelago \
  && mkdir -p /app/data \
  && chown -R archipelago:archipelago /app

COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/server/dist ./apps/server/dist
COPY --from=build /app/apps/server/package.json ./apps/server/package.json
COPY --from=build /app/apps/server/src/proto ./apps/server/src/proto
COPY --from=build /app/apps/web/dist ./apps/web/dist
COPY --from=build /app/apps/web/package.json ./apps/web/package.json
COPY --from=build /app/packages/shared ./packages/shared

# 以 root 运行：云应用平台挂载的持久化卷（如 /app/data）通常归 root 所有，非 root 用户会 SQLITE_CANTOPEN
VOLUME ["/app/data"]
EXPOSE 21196
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.GATEWAY_PORT||21196)+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/server/dist/main.js"]
