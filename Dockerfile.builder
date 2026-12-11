FROM node:22-alpine
WORKDIR /app
COPY package.json yarn.lock /app/
RUN yarn global add typescript@6.0.3 && yarn cache clean
RUN yarn install && yarn cache clean
