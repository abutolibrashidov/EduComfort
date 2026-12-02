# Debian slim (glibc): better-sqlite3 and other native modules install from prebuilt binaries, no compiler needed
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY db ./db
COPY src ./src
COPY scripts ./scripts
# Local uploads land here when S3 is not configured; mount a Railway volume at /app/uploads to keep them
RUN mkdir -p uploads
EXPOSE 8000
CMD ["node", "src/server.js"]
