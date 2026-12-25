# Postgres 16 with pgvector (search by meaning in Knowledge) and the backup scripts.
# Same base image as before, so the existing data directory keeps working.
FROM postgres:16-alpine AS build
RUN apk add --no-cache build-base curl
RUN curl -fsSL -o /tmp/pgvector.tar.gz https://github.com/pgvector/pgvector/archive/refs/tags/v0.8.7.tar.gz \
    && echo "cac0b10c360f05b2d521200105ba3697e773d4cd3731f5a915a7e37ebe0bea85  /tmp/pgvector.tar.gz" | sha256sum -c - \
    && mkdir /tmp/pgvector && tar -xzf /tmp/pgvector.tar.gz -C /tmp/pgvector --strip-components=1 \
    && cd /tmp/pgvector && make OPTFLAGS="" with_llvm=no && make with_llvm=no install DESTDIR=/out

FROM postgres:16-alpine
LABEL org.opencontainers.image.source=https://github.com/dev-perceptric/virtuoso-build
RUN apk add --no-cache curl
COPY --from=build /out/ /
COPY backup.sh /usr/local/bin/vb-backup
COPY restore-check.sh /usr/local/bin/vb-restore-check
RUN chmod +x /usr/local/bin/vb-backup /usr/local/bin/vb-restore-check
