FROM node:22-slim

WORKDIR /app
RUN npm install -g pnpm@11.17.0

COPY . .
RUN pnpm install --frozen-lockfile --filter @funongiwa/api...

ENV NODE_ENV=production
EXPOSE 4000

CMD ["sh", "-c", "cd api && pnpm exec tsx src/index.ts"]
