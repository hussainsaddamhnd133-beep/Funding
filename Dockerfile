# Works on Fly.io, Railway, a VPS, or anywhere Docker runs.
FROM node:22-alpine
WORKDIR /app

# The app has zero npm dependencies, so there is nothing to install.
COPY package.json ./
COPY server.js ./
COPY public ./public
COPY scripts ./scripts

# Applications live here — mount a volume at /data on your host.
ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data
RUN mkdir -p /data
VOLUME ["/data"]
EXPOSE 3000

USER node
CMD ["node", "server.js"]
