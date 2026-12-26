// umiRO custom map aliases (pure helpers; used by umiro-client.mjs and tested in uhub-api/tests/umiro-button024.test.mjs).

/** "umi_town alberta" lines -> Map(umi_town => alberta). Names are lower-case letters, digits, _ and -. */
export function readAliases(text) {
  const map = new Map();
  for (const line of String(text).split('\n')) {
    const clean = line.replace(/#.*/, '').trim();
    if (!clean) continue;
    const [from, to] = clean.split(/\s+/);
    if (/^[a-z0-9_-]{1,11}$/.test(from || '') && /^[a-z0-9_@-]{1,15}$/.test(to || '')) map.set(from, to);
  }
  return map;
}

/** Rewrites the last path part of a request for a custom map's files to the official map's name. */
export function aliasUrl(url, aliases) {
  return String(url).replace(/((?:\/|%2f|%5c|\\))([a-z0-9_-]{1,11})\.(rsw|gnd|gat|bmp|jpg)((?:\?.*)?)$/i, (all, sep, name, ext, query) => {
    const to = aliases.get(name.toLowerCase());
    return to ? `${sep}${to}.${ext}${query}` : all;
  });
}
