FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY db ./db
COPY src ./src
COPY scripts ./scripts
EXPOSE 8000
CMD ["node", "src/server.js"]
