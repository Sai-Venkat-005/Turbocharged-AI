FROM node:22-slim
WORKDIR /srv
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
# The SQLite file (data/) and admin photo uploads must outlive the container:
# mount volumes at /srv/data and /srv/public/uploads.
RUN mkdir -p data && chown -R node:node data public/uploads
USER node
EXPOSE 8000
CMD ["node", "server.js"]
