# umiRO browser game client (umiro/README.md): roBrowserLegacy (the game, built to JavaScript) served together with
# roBrowserLegacy-RemoteClient-JS, which reads Gravity's game data files (GRF) from a folder on the VPS and hands the
# pictures, maps and sounds to the browser. Both are downloaded from GitHub at pinned commits. No game data is in this image:
# the folder is mounted at run time (docker-compose.umiro.yml, UMIRO_CLIENT_DATA).
ARG NODE_IMAGE=node:22-bookworm
ARG NODE_RUNTIME_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS robrowser
# roBrowserLegacy master on Dec 22, 2026. Change on purpose only, then rebuild and retest.
ARG ROBROWSER_COMMIT=88981ff453bdd55ae7661d27219ac74551e47820
WORKDIR /src
RUN git init -q . && git remote add origin https://github.com/MrAntares/roBrowserLegacy.git \
 && git fetch -q --depth 1 origin "${ROBROWSER_COMMIT}" && git checkout -q FETCH_HEAD && rm -rf .git
# --legacy-peer-deps: npm 10 stops with "Cannot read properties of null (reading 'edgesOut')" on this tree without it.
# --ignore-scripts: skips the Electron desktop download, which the web build does not use.
RUN npm install --legacy-peer-deps --ignore-scripts --no-audit --no-fund
# umiRO's own changes to roBrowser, applied to its source before the build (each stops the build if roBrowser's code moved):
# Salem's skin tone picker on the character creation screen (robrowser/patch-skin-tone.mjs, round 150).
COPY robrowser/ /umiro-patches/
# The Uminion login on the game's login screen (robrowser/patch-uminion-login.mjs, round 152).
# Salem's screen changes (robrowser/patch-umiro-ui.mjs, 2026-12-27): one click opens character creation, two character slots, no
# "are you sure" on X, the English login box with the world picker, OK messages as the site's toasts.
RUN node /umiro-patches/patch-skin-tone.mjs /src \
 && node /umiro-patches/patch-uminion-login.mjs /src \
 && node /umiro-patches/patch-umiro-ui.mjs /src \
 && npm run build -- --O --H \
 && ls dist/Web/Online.js dist/Web/ThreadEventHandler.js

FROM ${NODE_IMAGE} AS remoteclient
# roBrowserLegacy-RemoteClient-JS master on Sep 29, 2026.
ARG REMOTE_CLIENT_COMMIT=0dd3a3fa71733c0c88ac1beb117039174eb2a7b0
WORKDIR /app
RUN git init -q . && git remote add origin https://github.com/FranciscoWallison/roBrowserLegacy-RemoteClient-JS.git \
 && git fetch -q --depth 1 origin "${REMOTE_CLIENT_COMMIT}" && git checkout -q FETCH_HEAD && rm -rf .git \
 && npm ci --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund && npm cache clean --force \
 && rm -rf tests resources/* && mkdir -p resources

FROM ${NODE_RUNTIME_IMAGE}
COPY --from=remoteclient /app /app
COPY --from=robrowser /src/dist/Web /robrowser
COPY play/ /robrowser/
# umiRO's launcher: the remote client plus custom map aliases (map-aliases.txt) and Salem's game text (umiro-text.mjs).
COPY umiro-client.mjs map-aliases.mjs map-aliases.txt umiro-text.mjs house-maps.mjs wilds.mjs castles.mjs skin-palettes.mjs house-art.mjs house-art-list.mjs check-skin.mjs scholah-look.mjs scholah-sound.mjs scholah-words.mjs scholah-item-names.json scholah-item-descriptions.json scholah-skill-descriptions.json scholah-quests.json scholah-messages.json scholah-maps.mjs scholah-map-plan.json /app/
# ScholahRO's own art (art/scholah/, ScholahROv1.0.00): pictures made for it, sent in place of the game's.
COPY art/ /app/art/
WORKDIR /app
# The game data folder is mounted at /app/resources (data.grf, rdata.grf, DATA.INI, and BGM/ for music). Since 2026-12-27 also the
# client's loose System/ folder (item, map and quest info files the browser asks for as System/...) and loose data/ folder, read
# before the GRF. All optional: a folder that isn't there is simply skipped (this launcher runs no start-up folder check).
ENV NODE_ENV=production PORT=2601 \
    ENABLE_STATIC_SERVE=true ENABLE_WSPROXY=false ROBROWSER_PATH=/robrowser \
    CLIENT_PUBLIC_URL=https://www.uminion.com CORS_ORIGINS=https://www.uminion.com,https://uminion.com \
    BGM_PATH=/app/resources/BGM \
    SYSTEM_PATH=/app/resources/System DATA_OVERRIDE_PATH=/app/resources/data \
    CACHE_MAX_FILES=10000 CACHE_MAX_MEMORY_MB=512 CACHE_WARM_UP=true CACHE_WARM_UP_LIMIT=300
EXPOSE 2601
USER node
HEALTHCHECK --interval=30s --timeout=10s --start-period=120s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:2601/umiro.html').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "umiro-client.mjs"]
