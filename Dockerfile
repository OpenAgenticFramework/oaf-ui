FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm build && rm -rf dist/.vite  # the build manifest is for check:bundle-size, not for serving

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY security-headers.conf /etc/nginx/oaf/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
COPY scripts/runtime-config.sh /usr/local/bin/oaf-runtime-config
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh /usr/local/bin/oaf-runtime-config \
  && printf 'set $oaf_api_origin "";\n' > /etc/nginx/oaf/api-origin.conf
ENV OAF_API_BASE_URL=http://localhost:8000
EXPOSE 80
ENTRYPOINT ["/docker-entrypoint.sh"]
