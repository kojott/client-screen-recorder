# Build: docker build -f docker/Dockerfile -t client-screen-recorder .
FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f AS build
RUN apk add --no-cache php84
WORKDIR /src
COPY VERSION LICENSE ./
COPY tools/build.php tools/
COPY src src
RUN php84 tools/build.php

FROM alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f
RUN apk add --no-cache nginx php84-fpm \
 && mkdir -p /app/csr-face /data && chown 1000:1000 /data
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/php-fpm.conf /etc/php84/php-fpm.conf
COPY docker/run.sh /run.sh
COPY src/face/ /app/csr-face/
COPY LICENSE THIRD_PARTY.md licenses/ /app/licenses/
COPY --from=build /src/dist/recorder.php /app/index.php
ENV CSR_DATA_DIR=/data CSR_ACCEL=/_data/
LABEL org.opencontainers.image.title="Client Screen Recorder" \
      org.opencontainers.image.source="https://github.com/kojott/client-screen-recorder" \
      org.opencontainers.image.licenses="MIT AND Apache-2.0 AND OFL-1.1"
USER 1000:1000
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/?health
CMD ["sh", "/run.sh"]
