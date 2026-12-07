# syntax=docker/dockerfile:1
#
# Production image of ecommerce-web: the static build of the SPA served by an unprivileged nginx
# on port 8080, with the security headers of constitution principle II (docs/security-headers.md).
# The gateway (ecommerce-infra) terminates TLS and routes /api, so the browser only ever talks to
# one origin. See the README, section "Docker", for building, running and the tag scheme.
#
# Base images are pinned by exact tag and digest. The Node major MUST match .nvmrc; CI checks it.

# ---------------------------------------------------------------- build
FROM node:24.23.0-alpine3.24@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c AS build

WORKDIR /app

# Public configuration only (never a secret): it is compiled into the bundle.
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

# Dependencies first, so this layer is cached until the lockfile changes.
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY . .
# `npm run build` also enforces the bundle budgets. The Vite manifest is only for that check.
RUN npm run build && rm -rf dist/.vite

# ---------------------------------------------------------------- runtime
FROM nginxinc/nginx-unprivileged:1.31.7-alpine3.24@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e AS runtime

# Set by CI (README, section "Docker"). CREATED is the commit time, so a rebuild of the same
# commit gets the same labels.
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
ARG SOURCE=https://github.com/JNFernandes/ecommerce-web

# Overrides the base image's created, url and licenses labels, which describe nginx, not this app.
LABEL org.opencontainers.image.title="ecommerce-web" \
      org.opencontainers.image.description="Parcel storefront (ecommerce-web) served by unprivileged nginx" \
      org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.url="${SOURCE}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.licenses="NOASSERTION"

# The base image's files are root-owned and read-only to the nginx user; ours are too.
USER root
RUN rm -rf /usr/share/nginx/html/* /etc/nginx/conf.d/default.conf
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/security-headers.conf /etc/nginx/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html

# The image's unprivileged user (uid 101); nginx listens on 8080, so no capability is needed.
USER 101
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
