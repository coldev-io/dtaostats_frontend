# Static files served by the official nginx image; no build step, no runtime
# dependencies beyond nginx itself.
FROM nginx:1.30-alpine

ENV DTAOSTATS_UPSTREAM=https://dtaostats.io \
    NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1

COPY nginx/snippets/ /etc/nginx/snippets/
COPY nginx/templates/ /etc/nginx/templates/
COPY web/ /usr/share/nginx/html/

HEALTHCHECK --interval=30s --timeout=3s CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1
