FROM node:22-slim AS web
WORKDIR /app/mobile
COPY mobile/package*.json ./
RUN npm ci
COPY mobile ./
RUN npx expo export --platform web --output-dir /web

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/src ./src
COPY server/tsconfig.json ./
COPY --from=web /web ./public
RUN mkdir -p data && chown node data
USER node
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/index.ts"]
