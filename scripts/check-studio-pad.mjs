// 통합 설계실 휴대폰 조작판 검산: 조이스틱 방향·빠르기 · 보는 방향마다 옮길 축 · 되돌리기 묶음 · 겹침 알림 · 컴퓨터에만 둘 기능
// 실행: npm run check:studio-pad
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDrive, newHits, paceOf, stickAim, stickAxis, STEPS } from '../src/lib/assembly/pad.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// ── 1. 손가락 자리 → 네 방향과 세기
const way = (a) => a && [a.dx, a.dy, a.dz];
assert.equal(stickAim(0, 0), null, '가운데에 손을 올리기만 하면 움직이지 않는다');
assert.equal(stickAim(0.15, -0.2), null);
assert.equal(stickAim(NaN, 0), null);
assert.deepEqual([[0.6, 0.1], [-0.6, 0.1], [0.1, 0.6], [0.1, -0.6]].map(([x, y]) => way(stickAim(x, y))), [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]);
assert.ok(stickAim(0.4, 0).power < stickAim(0.7, 0).power && stickAim(0.95, 0).power === 1 && stickAim(3, 0).power === 1, '많이 밀수록 세고, 원 밖으로 나가도 끝까지 민 것과 같다');
const side = stickAim(0.6, 0.1);
assert.deepEqual(way(stickAim(0.5, 0.55, side)), [1, 0, 0], '대각선에서 조금 넘어가도 앞 방향을 지킨다');
assert.deepEqual(way(stickAim(0.4, 0.7, side)), [0, 1, 0], '확실히 넘어가면 바뀐다');
assert.deepEqual(way(stickAim(0.55, 0.5, stickAim(0.1, 0.6))), [0, 1, 0]);

// ── 2. 톡 밀면 한 칸, 밀고 있으면 계속, 많이 밀수록 빨리
const press = (power, ms, from = 5000) => { const run = createDrive(), aim = { dx: 1, dy: 0, dz: 0, power }; let n = 0; for (let t = 0; t <= ms; t += 40) n += run(aim, from + t); return n; };
assert.equal(press(1, 0), 1, '미는 순간 한 칸');
assert.equal(press(1, 360), 1, '톡 밀었다 떼면 한 칸만');
const slow = press(0, 1400), fast = press(1, 1400);
assert.ok(slow >= 4 && slow <= 6, `살짝 밀고 1.4초: ${slow}칸`);
assert.ok(fast >= 27 && fast <= 31, `끝까지 밀고 1.4초: ${fast}칸`);
for (let p = 0; p < 1; p += 0.1) assert.ok(paceOf(p) < paceOf(p + 0.1));
{
  const run = createDrive(), aim = { dx: 1, dy: 0, dz: 0, power: 1 };
  run(aim, 0); run(aim, 500);
  assert.ok(run(aim, 60000) <= 4, '화면이 멈췄다 돌아와도 한꺼번에 튀지 않는다');
  assert.equal(run({ ...aim, dx: 0, dy: 1 }, 60040), 1, '방향을 바꾸면 바로 한 칸');
  assert.equal(run(null, 60080), 0); assert.equal(run({ ...aim, dx: 0, dy: 1 }, 60120), 1, '가운데로 왔다 다시 밀면 한 칸');
}

// ── 3. 보는 방향마다 옮길 축: 오른쪽은 화면 오른쪽, 앞은 화면 위쪽으로 가고, 높이는 그대로
const cam = (turn, tilt) => { // turn: 앞에서 오른쪽으로 돈 각도, tilt: 올려 본 각도 (위에서 보면 +)
  const a = (turn * Math.PI) / 180, e = (tilt * Math.PI) / 180, back = [Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e)], right = [Math.cos(a), Math.sin(a), 0];
  return { right, up: [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]] };
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], R = { dx: 1, dy: 0, dz: 0 }, F = { dx: 0, dy: 1, dz: 0 };
assert.deepEqual(stickAxis(cam(0, 30).right, cam(0, 30).up, R), [1, 0, 0]); assert.deepEqual(stickAxis(cam(0, 30).right, cam(0, 30).up, F), [0, 1, 0]);
assert.deepEqual(stickAxis(cam(180, 30).right, cam(180, 30).up, R), [-1, 0, 0], '뒤에서 보면 오른쪽이 반대');
assert.deepEqual(stickAxis(cam(0, -90).right, cam(0, -90).up, F), [0, -1, 0], '아래에서 보면 화면 위쪽은 앞이 아니라 뒤');
let seen = 0;
for (let turn = 0; turn < 360; turn += 7.5) for (const tilt of [-89, -45, -15, -5, 0, 5, 15, 45, 89]) {
  const { right, up } = cam(turn, tilt), r = stickAxis(right, up, R), f = stickAxis(right, up, F);
  assert.equal(dot(r, f), 0, '오른쪽과 앞이 같은 축이면 안 된다');
  for (const v of [r, f]) { assert.equal(Math.abs(v[0]) + Math.abs(v[1]), 1, '어느 방향에서 봐도 반드시 움직인다'); assert.equal(v[2], 0); assert.ok(v.every((x) => !Object.is(x, -0))); }
  assert.ok(dot(r, right) > 0.7, '화면 오른쪽으로 간다');
  if (Math.abs(tilt) >= 15) assert.ok(dot(f, up) > 0.15, `화면 위쪽으로 간다 (${turn}, ${tilt})`);
  assert.deepEqual(stickAxis(right, up, { dx: -1, dy: 0, dz: 0 }), r.map((x) => -x || 0));
  assert.deepEqual([stickAxis(right, up, { dx: 0, dy: 0, dz: 1 }), stickAxis(right, up, { dx: 0, dy: 0, dz: -1 })], [[0, 0, 1], [0, 0, -1]]);
  seen++;
}
assert.equal(seen, 432);

// ── 4. 겹침 알림: 새로 겹친 순간에만 떤다
assert.deepEqual(newHits([], ['a']), ['a']); assert.deepEqual(newHits(['a'], ['a']), []); assert.deepEqual(newHits(['a'], []), []); assert.deepEqual(newHits(['a'], ['a', 'b']), ['b']);
assert.deepEqual(STEPS, [0.1, 0.5, 1, 5]);

// ── 5. 화면 연결: 휴대폰에서는 3D 를 끌어 부품이 움직이지 않고, 컴퓨터에만 둘 기능은 그대로 컴퓨터에만 있다
const room = read('src/components/assembly/StudioRoom.jsx'), pad = read('src/components/assembly/PadPanel.jsx'), shelf = read('src/components/assembly/PartShelf.jsx');
assert.ok(room.includes('editable={wide && !run}'), '휴대폰에서 화면을 끄는 손가락은 돌려 보기에만 쓴다');
assert.ok(/\{wide && <Button size="sm"[^>]*title="금형 검사, 부품표와 견적/.test(room), '마무리(견적)는 컴퓨터에만');
assert.ok(room.includes("{wide && !run && <button type=\"button\" aria-pressed={tool === 'face'}"), '그리기는 컴퓨터에만');
assert.ok(room.includes('onMakePart={wide ?') && room.includes('onEditPart={latest && wide ?') && room.includes('onPrint={wide && ready') && room.includes('onDrawFace={wide &&'), '데이터시트 값 확인과 도면 만들기는 컴퓨터에만');
assert.ok(!room.includes('보기만 됩니다'), '휴대폰에서도 고칠 수 있으므로 옛 안내를 지웠다');
assert.ok(/\{!tap && <label[\s\S]{0,400}데이터시트로 부품 만들기/.test(shelf));
assert.ok(pad.includes('navigator.vibrate?.('), '진동이 없는 휴대폰에서도 멈추지 않는다');
assert.ok(pad.includes('onPointerCancel') && pad.includes('onLostPointerCapture'), '손을 놓친 채 계속 움직이지 않는다');
console.log(`check:studio-pad 통과 (보는 방향 ${seen}가지, 1.4초에 ${slow}~${fast}칸)`);
