FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000 HOST=0.0.0.0 TIME_DB_PATH=/data/time.sqlite TZ=Africa/Sao_Tome
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node server ./server
COPY --chown=node:node src/alarm.ts ./src/alarm.ts
COPY --chown=node:node package.json ./
USER node
EXPOSE 3000
CMD ["node", "--experimental-strip-types", "server/index.ts"]
