// README 13.046 (2026-12-13, Salem: "guarantee that it works now"): the "no such column" check.
// Reads server/db-types.ts (the list of tables and columns the code is written against) and writes server/schema-expected.ts,
// which the API compares with the real database files on every start and every 5 minutes (server/db-health.ts).
// Runs before every build ("prebuild" in package.json). tests/schema-check.test.mjs fails if the written file is out of date.
//   node scripts/schema-list.cjs           write server/schema-expected.ts
//   node scripts/schema-list.cjs --print   print it instead (the test uses this)
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const server = path.join(__dirname, '..', 'server');

/** { tableName: [column, ...] } for one interface map (like `interface DB { users: Users; ... }`). */
function tablesOf(file, mapName, extra = {}) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true);
  const interfaces = new Map();
  source.forEachChild(node => { if (ts.isInterfaceDeclaration(node)) interfaces.set(node.name.text, node); });
  const columnsOf = members => members.filter(ts.isPropertySignature).map(m => m.name.getText(source).replace(/^['"]|['"]$/g, ''));
  const result = {};
  const map = interfaces.get(mapName);
  if (map) {
    for (const member of map.members.filter(ts.isPropertySignature)) {
      const table = member.name.getText(source).replace(/^['"]|['"]$/g, '');
      const type = member.type;
      if (type && ts.isTypeLiteralNode(type)) result[table] = columnsOf(type.members);
      else if (type && ts.isTypeReferenceNode(type) && interfaces.has(type.typeName.getText(source))) result[table] = columnsOf(interfaces.get(type.typeName.getText(source)).members);
      else throw new Error(`${path.basename(file)}: cannot read the columns of ${table}`);
    }
  }
  for (const [table, interfaceName] of Object.entries(extra)) result[table] = columnsOf(interfaces.get(interfaceName).members);
  return result;
}

function build() {
  const main = tablesOf(path.join(server, 'db-types.ts'), 'DB');
  const files = { 'database.sqlite': {}, 'memebox.sqlite': {}, 'usersAddedProfileAndCoverImages.sqlite': {} };
  // MemeBox tables live in their own file since the MemeBox move (meme-db.ts); everything else in database.sqlite.
  for (const [table, columns] of Object.entries(main)) files[/^(MemeImplementation001|MemeBox)/.test(table) ? 'memebox.sqlite' : 'database.sqlite'][table] = columns;
  files['usersAddedProfileAndCoverImages.sqlite'] = tablesOf(path.join(server, 'user-photos-db.ts'), '__none__', { photos: 'UserPhoto' });
  for (const tables of Object.values(files)) for (const table of Object.keys(tables)) tables[table] = [...tables[table]].sort();
  return files;
}

const text = `// WRITTEN BY scripts/schema-list.cjs (README 13.046): do not edit by hand. Run \`node scripts/schema-list.cjs\` after changing db-types.ts.
// Every table and column the code expects, per database file. server/db-health.ts compares it with the real files.
export const EXPECTED_SCHEMA: Record<string, Record<string, string[]>> = ${JSON.stringify(build(), null, 2)};
`;

if (process.argv.includes('--print')) process.stdout.write(text);
else {
  fs.writeFileSync(path.join(server, 'schema-expected.ts'), text);
  console.log('[SCHEMA] server/schema-expected.ts written.');
}
