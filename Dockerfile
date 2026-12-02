# The site is static files; the only software in the image is nginx itself.
# nginx Docker Official Image (stable, Alpine, slim), pinned by digest.
FROM nginx:1.30.8-alpine-slim@sha256:e9eaa7298465eab06d618c51556fdcf3fb5061f9ff40bd28ee898fbd7ee7f900

COPY nginx/nginx.conf /etc/nginx/nginx.conf
COPY nginx/site.conf.template /etc/nginx/templates/site.conf.template
COPY --chmod=755 nginx/start-line.sh /docker-entrypoint.d/90-start-line.sh
COPY site /srv/site
COPY sample /srv/sample

# The image's entrypoint writes the filled-in site.conf to /tmp and stays silent, so the log starts with our line.
ENV NGINX_ENVSUBST_OUTPUT_DIR=/tmp \
    NGINX_ENTRYPOINT_QUIET_LOGS=1

USER nginx
EXPOSE 8080
