FROM node:26-alpine AS build
WORKDIR /app
# Node 26 no longer bundles corepack, so `corepack enable` is exit 127 on this base.
# Installing it keeps package.json's `packageManager` the one place the pnpm version is set;
# installing pnpm directly here would be a second pin, free to drift from that one.
RUN npm install -g corepack@0.37.0 && corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# The commit this bundle is built from, shown on Platform health (contract M17, 2026-12-10).
ARG BUILD_COMMIT=dev
ENV BUILD_COMMIT=${BUILD_COMMIT}
RUN pnpm build && rm -rf dist/.vite  # the build manifest is for check:bundle-size, not for serving

FROM nginx:1.31-alpine@sha256:25a0ee122bb000ec1286aa01f6dd34c8e01fb1a2c730e723398c513093cdc2c8
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/oaf/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY scripts/runtime-config.sh /usr/local/bin/oaf-runtime-config
COPY docker-entrypoint.sh /docker-entrypoint.sh
# The licence and notices travel with the image, outside the nginx root: kept, never served.
COPY LICENSE NOTICE THIRD_PARTY_NOTICES.md src/ds/fonts/IBMPlexSans-LICENSE.txt /usr/share/licenses/oaf-ui/
RUN chmod +x /docker-entrypoint.sh /usr/local/bin/oaf-runtime-config \
  && printf 'set $oaf_api_origin "";\n' > /etc/nginx/oaf/api-origin.conf
ENV OAF_API_BASE_URL=http://localhost:8000
EXPOSE 80
ENTRYPOINT ["/docker-entrypoint.sh"]
