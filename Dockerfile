# --- build stage ---
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build && npm prune --omit=dev

# --- runtime stage ---
FROM node:20-bookworm-slim
WORKDIR /app

# systemd brings journalctl (reads /var/log/journal for boot/shutdown history).
# tzdata so the container can compute day boundaries in local TZ.
RUN apt-get update && \
    apt-get install -y --no-install-recommends systemd tzdata && \
    rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV TZ=America/Mexico_City

COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./

EXPOSE 3000
CMD ["node", "build"]
