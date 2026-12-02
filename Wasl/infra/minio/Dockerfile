FROM alpine:3.22.2@sha256:4b7ce07002c69e8f3d704a9c5d6fd3053be500b7f1c69fc0d80990c2ad8dd412 AS fetch
ARG TARGETARCH
ARG MINIO_RELEASE=RELEASE.2025-09-07T16-13-09Z
ARG MC_RELEASE=RELEASE.2025-08-13T08-35-41Z
RUN set -eux; \
    case "$TARGETARCH" in \
      amd64) MINIO_SHA=7c5bd8512c6e966455b1d198209358b2d191c77a83ab377c4073281065fb855f; MC_SHA=01f866e9c5f9b87c2b09116fa5d7c06695b106242d829a8bb32990c00312e891 ;; \
      arm64) MINIO_SHA=5c83cd2cf151717ba0243f73e1c7802ff36e272b67144bdd7f1f7d684fd6f03d; MC_SHA=14c8c9616cfce4636add161304353244e8de383b2e2752c0e9dad01d4c27c12c ;; \
      *) echo "Unsupported architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac; \
    wget -q "https://github.com/minio/minio/releases/download/${MINIO_RELEASE}/minio.linux-${TARGETARCH}.${MINIO_RELEASE}" -O /minio; \
    wget -q "https://github.com/minio/mc/releases/download/${MC_RELEASE}/mc.linux-${TARGETARCH}.${MC_RELEASE}" -O /mc; \
    echo "${MINIO_SHA}  /minio" | sha256sum -c -; \
    echo "${MC_SHA}  /mc" | sha256sum -c -; \
    chmod 0755 /minio /mc

FROM alpine:3.22.2@sha256:4b7ce07002c69e8f3d704a9c5d6fd3053be500b7f1c69fc0d80990c2ad8dd412
RUN addgroup -S -g 10001 minio && adduser -S -D -H -u 10001 -G minio minio && \
    mkdir -p /data /tmp/minio && chown -R minio:minio /data /tmp/minio
COPY --from=fetch /minio /usr/local/bin/minio
COPY --from=fetch /mc /usr/local/bin/mc
ENV HOME=/tmp/minio
USER minio:minio
VOLUME ["/data"]
ENTRYPOINT ["/usr/local/bin/minio"]
