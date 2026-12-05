FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3001 DATABASE_FILE=/data/ajaia-docs.db
COPY --from=build /app /app
VOLUME /data
EXPOSE 3001
CMD ["node", "server/index.js"]
