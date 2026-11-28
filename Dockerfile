FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4310 AUSHADH_DATA_DIR=/records
EXPOSE 4310
CMD ["npm", "start"]
