// base44/shared/quoteAmount.ts → src/lib/quoteAmount.js (화면과 서버가 같은 금액 규칙을 쓰도록 그대로 복사)
// node scripts/sync-quote-amount.mjs   (--check: 같은지 확인만)
import fs from 'node:fs';
const src = fs.readFileSync('base44/shared/quoteAmount.ts', 'utf8');
const out = `// 자동 복사: base44/shared/quoteAmount.ts — 직접 고치지 말고 원본을 고친 뒤 node scripts/sync-quote-amount.mjs\n${src}`;
const file = 'src/lib/quoteAmount.js';
if (process.argv.includes('--check')) {
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== out) { console.error('src/lib/quoteAmount.js 가 원본과 다름: node scripts/sync-quote-amount.mjs'); process.exit(1); }
  console.log('quote amount copy ok');
} else { fs.writeFileSync(file, out); console.log('copied'); }
