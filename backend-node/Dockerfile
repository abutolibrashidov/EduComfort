# Debian slim (glibc). better-sqlite3 13 compiles its native module during npm ci,
# so dependencies are installed in a separate stage that has python3/make/g++.
# The final image stays slim: only the built node_modules are copied over.
FROM node:22-slim AS deps
WORKDIR /app
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
# Compile against the headers that ship with the image instead of downloading them
ENV npm_config_nodedir=/usr/local
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY db ./db
COPY src ./src
COPY scripts ./scripts
# Local uploads land here when S3 is not configured; mount a Railway volume at /app/uploads to keep them
RUN mkdir -p uploads
EXPOSE 8000
CMD ["node", "src/server.js"]
