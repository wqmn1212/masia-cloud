// 한글 본문에서 굵은 글씨가 ** 그대로 보이는 것을 막는다.
// 마크다운 규칙상 **"문구"**를 처럼 안쪽 끝이 문장부호이고 바로 뒤에 글자가 붙으면 굵게 인식되지 않는다.
// 이때만 안쪽에 폭 없는 문자(U+2060)를 넣어 인식되게 한다. 저장된 글은 바꾸지 않는다.
const WJ = '\u2060';
const isPunct = (c) => /[\p{P}\p{S}]/u.test(c || '');
const isWord = (c) => !!c && !/\s/u.test(c) && !isPunct(c);

function fixLine(line) {
  // 인라인 코드(`...`) 안은 건드리지 않는다
  return line.split(/(`+[^`]*`+)/).map((part, i, all) => {
    if (i % 2) return part;
    return part.replace(/\*\*(?=\S)((?:(?!\*\*).)*?\S)\*\*/gu, (whole, inner, at) => {
      const before = part[at - 1] ?? all[i - 1]?.at(-1);
      const after = part[at + whole.length] ?? all[i + 1]?.[0];
      const head = isPunct(inner[0]) && isWord(before) ? WJ : '';
      const tail = isPunct(inner.at(-1)) && isWord(after) ? WJ : '';
      return `**${head}${inner}${tail}**`;
    });
  }).join('');
}

export function fixKoreanBold(text) {
  let fence = false;
  return String(text || '').split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; return line; }
    return fence ? line : fixLine(line);
  }).join('\n');
}

// "3~4주"의 물결표가 취소선이 되지 않게 ~~두 개~~ 만 취소선으로 본다
export const GUIDE_GFM_OPTIONS = { singleTilde: false };
