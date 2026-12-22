// 영상 타임라인 계산 검산. 실행: npm run check:video-timeline
import assert from 'node:assert/strict';
import * as T from '../src/lib/studio/timeline.js';

let p = { ...T.emptyProject(), assets: { v: { duration: 10 }, a: { duration: 30 } } };
const add = (type, id) => { const c = T.makeClip(p, type, id); p = { ...p, clips: [...p.clips, c] }; return c.id; };
const get = (id) => p.clips.find((c) => c.id === id);
const a = add('video', 'v'); const b = add('video', 'v'); const s = add('audio', 'a');
assert.equal(get(b).start, 10); assert.equal(get(s).track, 'a1'); assert.equal(T.durationOf(p), 30);
// 나누기: 두 조각이 원본을 빈틈없이 이어 쓴다
p = T.splitClip(p, a, 4); const [x, y] = p.clips; assert.deepEqual([x.dur, y.start, y.in, y.dur], [4, 4, 4, 6]);
assert.equal(T.splitClip(p, a, 0).clips.length, p.clips.length); // 끝에서는 나누지 않는다
// 자르기: 원본 길이를 넘지 않는다
p = T.trimClip(p, y.id, 'end', 99); assert.equal(get(y.id).dur, 6);
p = T.trimClip(p, y.id, 'start', 6); assert.deepEqual([get(y.id).start, get(y.id).in, get(y.id).dur], [6, 6, 4]);
p = T.trimClip(p, y.id, 'start', -5); assert.deepEqual([get(y.id).start, get(y.id).in, get(y.id).dur], [0, 0, 10]);
// 속도: 2배면 길이 절반, 원본 시각은 두 배로 간다
p = T.setSpeed(p, b, 2); assert.equal(get(b).dur, 5); assert.equal(T.sourceTime(get(b), 12), 4); assert.equal(T.maxDur(p, get(b)), 5);
p = T.splitClip(p, b, 12); assert.equal(p.clips.find((c) => c.start === 12).in, 4);
// 당겨 지우기: 같은 트랙 뒤쪽만 당긴다
const before = get(s).start; p = T.removeClip(p, b, true); assert.ok(p.clips.some((c) => c.start === 10 && c.in === 4)); assert.equal(get(s).start, before);
// 페이드·맞붙이기
assert.equal(T.fadeAt({ start: 0, dur: 4, fadeIn: 1, fadeOut: 2 }, 0.5), 0.5); assert.equal(T.fadeAt({ start: 0, dur: 4, fadeIn: 1, fadeOut: 2 }, 3), 0.5);
assert.equal(T.snapTime(p, 10.05, 'x', 0.1), 10); assert.equal(T.snapTime(p, -3, 'x', 0.1), 0);
assert.equal(T.isOn({ start: 0, dur: 4 }, 4), false);
console.log('영상 타임라인 검산 20건 통과');
