# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json prisma7.config.ts ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY prisma prisma
COPY apps/api apps/api
# Generation needs the variable to exist but never connects.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run db:generate \
  && npm run build -w @simplifield/api

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev -w @simplifield/api --include-workspace-root && npm cache clean --force
COPY --from=build /app/apps/api/dist apps/api/dist
RUN mkdir -p apps/api/uploads && chown node:node apps/api/uploads
USER node
WORKDIR /app/apps/api
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s \
  CMD node -e "fetch('http://localhost:5000/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
