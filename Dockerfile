FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json yarn.lock /app/
RUN yarn global add typescript@6.0.3 && yarn cache clean
RUN yarn install && yarn cache clean
COPY . .
ARG GIT_COMMIT=""
ENV GIT_COMMIT=$GIT_COMMIT
RUN yarn build
RUN yarn build:single

FROM node:22-alpine
WORKDIR /app
COPY package.json yarn.lock /app/
RUN yarn install --production --link-duplicates && yarn cache clean
EXPOSE 3010
COPY --from=builder /app/build  /app/build
CMD ["node", "build/server.js"]
