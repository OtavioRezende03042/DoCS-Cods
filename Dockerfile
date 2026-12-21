FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY server.js ./
COPY src ./src
COPY public ./public

ENV NODE_ENV=production
ENV TZ=America/Sao_Paulo

EXPOSE 3000

CMD ["node", "server.js"]
