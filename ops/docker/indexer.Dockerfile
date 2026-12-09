FROM node:22-slim

WORKDIR /app
RUN npm install -g pnpm@11.17.0

COPY . .
RUN pnpm install --frozen-lockfile --filter @funongiwa/indexer...

ENV NODE_ENV=production
EXPOSE 42069

CMD ["sh", "-c", "cd indexer && pnpm exec ponder start --schema ${PONDER_SCHEMA:-public} --port ${PORT:-42069}"]
