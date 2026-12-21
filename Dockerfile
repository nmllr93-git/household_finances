# Larenest server for Docker (Linux PCs, home servers, NAS, Raspberry Pi 4/5).
# No npm packages: just Node 22 and the app. Data lives in the /data volume.
# The "unlock automatically" and bank-connection key files live in a separate /keys volume: outside the data
# folder on purpose (a copy of the data can't open itself), but in a volume so an image update doesn't lose them.
FROM node:22-alpine
LABEL org.opencontainers.image.title="Larenest" \
      org.opencontainers.image.description="Self-hosted budgeting and net worth. Your data stays on your server." \
      org.opencontainers.image.url="https://larenest.app" \
      org.opencontainers.image.source="https://github.com/nmllr93-git/household_finances-releases"
ENV NODE_ENV=production NODE_NO_WARNINGS=1 DATA_DIR=/data HF_KEY_DIR=/keys PORT=8080 HOST=0.0.0.0
WORKDIR /app
COPY package.json server.js digest.js ./
COPY core ./core
COPY public ./public
RUN mkdir -p /data /keys && chown node:node /data /keys && chmod 700 /keys
USER node
VOLUME /data /keys
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/ping').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
