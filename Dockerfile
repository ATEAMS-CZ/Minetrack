FROM node:24-alpine AS build

WORKDIR /usr/src/minetrack

# install dependencies separately to reuse them while only the source has changed
COPY package.json package-lock.json ./
RUN npm ci

# build minetrack
COPY . .
RUN npm run build \
 && mkdir -p favicons


FROM node:24-alpine

RUN apk add --no-cache tini

WORKDIR /usr/src/minetrack

ENV NODE_ENV=production
ENV MINETRACK_DATA_DIR=/data

COPY package.json package-lock.json ./
RUN npm ci --omit=dev \
 && npm cache clean --force

COPY config.json servers.json minecraft_versions.json ./
COPY --from=build /usr/src/minetrack/favicons ./favicons
COPY --from=build /usr/src/minetrack/dist ./dist

# run as non root, only the data directory is writable
RUN addgroup -g 10043 -S minetrack \
 && adduser  -u 10042 -S -G minetrack -H minetrack \
 && mkdir /data \
 && chown minetrack:minetrack /data
USER minetrack

# contains the database and the log
VOLUME /data

EXPOSE 8080

ENTRYPOINT ["/sbin/tini", "--", "node", "--max-semi-space-size=1", "dist/backend/main.js"]
