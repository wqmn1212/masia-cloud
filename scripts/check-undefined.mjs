// 없는 이름을 쓰는 코드 찾기: 빌드는 통과하지만 화면에서 그 기능을 누르는 순간 멈추는 결함 (예: 통합 설계실 재기)
// 실행: npm run check:undefined
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import globals from 'globals';
import react from 'eslint-plugin-react';

const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = [{
  files: ['**/*.{js,jsx}'], plugins: { react }, linterOptions: { reportUnusedDisableDirectives: false },
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } }, globals: { ...globals.browser, ...globals.es2024 } },
  rules: { 'no-undef': 'error', 'react/jsx-no-undef': 'error' },
}];
const eslint = new ESLint({ cwd, overrideConfigFile: true, overrideConfig: config });
// 검사가 실제로 잡는지 먼저 확인
const [probe] = await eslint.lintText('export const a = () => b(P.x); export const c = () => <Nope />;', { filePath: 'src/probe.jsx' });
if (probe.messages.filter((m) => /no-undef$/.test(m.ruleId || '')).length !== 3) throw new Error('검사 규칙이 동작하지 않습니다');
const results = await eslint.lintFiles(['src/**/*.{js,jsx}']);
const bad = results.flatMap((r) => r.messages.filter((m) => m.fatal || /no-undef$/.test(m.ruleId || '')).map((m) => `${path.relative(cwd, r.filePath)}:${m.line}  ${m.message}`));
if (results.length < 300) throw new Error(`살펴본 파일이 너무 적습니다: ${results.length}개`);
if (bad.length) { console.error(`없는 이름을 쓰는 곳 ${bad.length}개\n${bad.join('\n')}`); process.exit(1); }
console.log(`check:undefined 통과 (파일 ${results.length}개)`);
