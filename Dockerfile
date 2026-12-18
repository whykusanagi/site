# Dockerfile for whykusanagi portfolio site
# Static site preview. The API runs separately in the Worker.

FROM node:22-slim

LABEL maintainer="whykusanagi"
LABEL description="whykusanagi portfolio - Virtual Streamer & Digital Artist"

WORKDIR /app

COPY . .
EXPOSE 8000

# Health check - test static server
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:8000', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})" || exit 1

USER node
CMD ["node", "scripts/static-server.js"]
