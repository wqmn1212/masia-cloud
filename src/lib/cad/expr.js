// 형상 프로그램의 치수 식 계산기 (eval 을 쓰지 않는다)
// 쓸 수 있는 것: 숫자, 치수 이름(params 의 key), + - * / ( ), 단항 -, 함수 min max abs sqrt round
// 예: "width/2 - wall", "max(2, height*0.1)"
// 잘못된 식은 Error 를 던진다 (메시지는 화면에 그대로 보여 줄 수 있게 한국어).

const FN = { min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, round: Math.round };
const MAX_LEN = 200;

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const n = Number(src.slice(i, j));
      if (!Number.isFinite(n)) throw new Error(`숫자를 읽지 못했습니다: ${src.slice(i, j)}`);
      out.push({ t: 'num', v: n });
      i = j;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      out.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    if ('+-*/(),'.includes(c)) { out.push({ t: c }); i++; continue; }
    throw new Error(`식에 쓸 수 없는 글자: ${c}`);
  }
  return out;
}

/** 식(문자열 또는 숫자)을 치수 값으로 계산한다 */
export function evalExpr(input, vars = {}) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new Error('치수 값이 숫자가 아닙니다');
    return input;
  }
  if (typeof input !== 'string' || !input.trim()) throw new Error('치수 값이 비어 있습니다');
  if (input.length > MAX_LEN) throw new Error('치수 식이 너무 깁니다');
  const tk = tokenize(input);
  let k = 0;
  const peek = () => tk[k];
  const take = (t) => { if (tk[k]?.t !== t) throw new Error(`식이 올바르지 않습니다: ${input}`); return tk[k++]; };
  function primary() {
    const x = tk[k++];
    if (!x) throw new Error(`식이 끝나지 않았습니다: ${input}`);
    if (x.t === 'num') return x.v;
    if (x.t === '-') return -primary();
    if (x.t === '+') return primary();
    if (x.t === '(') { const v = sum(); take(')'); return v; }
    if (x.t === 'id') {
      if (peek()?.t === '(') {
        const fn = FN[x.v];
        if (!fn) throw new Error(`모르는 함수: ${x.v}`);
        k++;
        const args = [sum()];
        while (peek()?.t === ',') { k++; args.push(sum()); }
        take(')');
        return fn(...args);
      }
      if (!Object.prototype.hasOwnProperty.call(vars, x.v)) throw new Error(`모르는 치수 이름: ${x.v}`);
      const v = Number(vars[x.v]);
      if (!Number.isFinite(v)) throw new Error(`치수 ${x.v} 값이 숫자가 아닙니다`);
      return v;
    }
    throw new Error(`식이 올바르지 않습니다: ${input}`);
  }
  function product() {
    let v = primary();
    while (peek()?.t === '*' || peek()?.t === '/') {
      const op = tk[k++].t;
      const r = primary();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  }
  function sum() {
    let v = product();
    while (peek()?.t === '+' || peek()?.t === '-') {
      const op = tk[k++].t;
      const r = product();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const v = sum();
  if (k !== tk.length) throw new Error(`식이 올바르지 않습니다: ${input}`);
  if (!Number.isFinite(v)) throw new Error(`식 결과가 숫자가 아닙니다: ${input}`);
  return v;
}

/** 식에 쓰인 치수 이름 */
export function exprNames(input) {
  if (typeof input !== 'string') return [];
  try { return tokenize(input).filter((t, i, a) => t.t === 'id' && a[i + 1]?.t !== '(').map((t) => t.v); } catch { return []; }
}
