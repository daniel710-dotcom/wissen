# WISSEN – ein Container, eine Datenbankdatei, ein Bilderordner (Volume /app/data)
FROM node:22-slim
WORKDIR /app
COPY package*.json ./
COPY client/package*.json ./client/
RUN npm ci --ignore-scripts && npm --prefix client ci
COPY . .
RUN npm run build && npm prune --omit=dev
ENV NODE_ENV=production PORT=3001 DATA_DIR=/app/data
VOLUME /app/data
EXPOSE 3001
CMD ["node", "--no-warnings", "server/index.js"]
