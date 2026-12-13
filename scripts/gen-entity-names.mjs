// base44/entities 의 엔티티 이름 목록을 base44/shared/entityNames.ts 로 만든다 (백업이 모든 데이터를 빠짐없이 담도록).
// node scripts/gen-entity-names.mjs   (--check: 목록이 최신인지 확인만)
import fs from 'node:fs';
const names = fs.readdirSync('base44/entities').filter((f) => f.endsWith('.jsonc')).map((f) => f.replace(/\.jsonc$/, '')).sort();
const out = `// 자동 생성: node scripts/gen-entity-names.mjs — 직접 고치지 말 것\nexport const ENTITY_NAMES: string[] = ${JSON.stringify(names, null, 2).replace(/"/g, "'")};\n`;
const file = 'base44/shared/entityNames.ts';
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (cur !== out) { console.error('entityNames.ts 가 오래됨: node scripts/gen-entity-names.mjs'); process.exit(1); }
  console.log(`entity names ok (${names.length})`);
} else { fs.writeFileSync(file, out); console.log(`wrote ${names.length}`); }
