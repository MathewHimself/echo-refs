FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
# При обрыве сети npm молча пропускает нативные пакеты, и сборка падает позже. Проверяем их сразу и докачиваем.
RUN for i in 1 2 3 4; do \
      npm ci --no-audit --no-fund --fetch-retries=5 --fetch-timeout=120000 \
        && node -e "require('@next/swc-linux-' + process.arch + '-gnu'); require('sharp')" \
        && break; \
      echo "Пакеты скачались не полностью, попытка $i"; sleep 3; \
    done; test -d node_modules/next
COPY . .
# Без нативной части Turbopack не работает, тогда собираем через webpack.
RUN npm run build || npx next build --webpack
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
CMD ["sh", "-c", "npm run setup && npm start"]
