# umiRO game world image (README "umiRO" in umiro/README.md).
# One image per world: MODE=prere builds Odin (classic, pre-renewal), MODE=renewal builds Loki.
# rAthena is downloaded from GitHub at a pinned commit; no Gravity game data is in this image.
ARG BASE_IMAGE=ubuntu:24.04

FROM ${BASE_IMAGE} AS build
ARG RATHENA_REPO=https://github.com/rathena/rathena.git
# rAthena master on Dec 3, 2026 ("DNSBL: Moved feature to common"). Change on purpose only, then rebuild and retest.
ARG RATHENA_COMMIT=1c3305835acb7387463b9e1395c2b58082bc8a1b
ARG MODE=prere
# Must match the PACKETVER in the browser client's config (umiro/client/worlds.js).
ARG PACKETVER=20220406
RUN apt-get update -qq \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      ca-certificates git build-essential libmariadb-dev libmariadb-dev-compat zlib1g-dev libpcre3-dev \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
RUN git init -q rathena && cd rathena \
 && git remote add origin "${RATHENA_REPO}" \
 && git fetch -q --depth 1 origin "${RATHENA_COMMIT}" \
 && git checkout -q FETCH_HEAD \
 && rm -rf .git
WORKDIR /src/rathena
# Round 150 (load test): rAthena's default waits on its connections with select(), which stops at 1,024 (about 1,000 players
# per world, then "accept failed (error 24: Too many open files)" millions of times in the log). epoll and a 16,384 limit lift
# that; docker-compose.umiro.yml gives the worlds the matching open-file limit.
RUN if [ "${MODE}" = "prere" ]; then PRERE=yes; else PRERE=no; fi \
 && sed -i 's/^#define MAX_MAP_PER_SERVER 1500 /#define MAX_MAP_PER_SERVER 2000 /' src/common/mmo.hpp \
 && grep -q "MAX_MAP_PER_SERVER 2000" src/common/mmo.hpp \
 && ./configure --enable-prere=${PRERE} --enable-packetver=${PACKETVER} --enable-64bit=yes --enable-epoll=yes --with-maxconn=16384 >/tmp/configure.log \
 && grep -q "checking for Linux epoll(4)... yes" /tmp/configure.log \
 && make server -j"$(nproc)" >/tmp/make.log 2>&1 || (tail -60 /tmp/make.log; exit 1)
# umiRO's map-cache tool for custom maps (tools/umiro-mapclone.c; used by entrypoint.sh).
COPY tools/umiro-mapclone.c /src/umiro-mapclone.c
RUN gcc -O2 -Wall -o /src/umiro-mapclone /src/umiro-mapclone.c
# Keep only what the servers read at run time.
RUN rm -rf src 3rdparty/*/src tools/*.cpp obj* .github \
 && find . -name '*.o' -delete

FROM ${BASE_IMAGE}
ARG MODE=prere
ARG PACKETVER=20220406
RUN apt-get update -qq \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
      ca-certificates libmariadb3 zlib1g libpcre3 mariadb-client tzdata netcat-openbsd \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --system --home /rathena --shell /usr/sbin/nologin rathena
COPY --from=build /src/rathena /rathena
COPY --from=build /src/umiro-mapclone /usr/local/bin/umiro-mapclone
COPY worlds /umiro/worlds
COPY npc /rathena/npc/custom/umiro
COPY entrypoint.sh /usr/local/bin/umiro-world
RUN sed -i 's/\r$//' /usr/local/bin/umiro-world && chmod +x /usr/local/bin/umiro-world \
 && mkdir -p /rathena/log && chown -R rathena:rathena /rathena
ENV UMIRO_MODE=${MODE} UMIRO_PACKETVER=${PACKETVER} TZ=America/New_York
WORKDIR /rathena
USER rathena
ENTRYPOINT ["umiro-world"]
