FROM node:20-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
# Hugging Face Spaces runs the container as a non-root user: keep data in a writable folder
ENV PORT=7860 DATA_DIR=/tmp/codeblue-data NODE_ENV=production
EXPOSE 7860
CMD ["node", "server.js"]
