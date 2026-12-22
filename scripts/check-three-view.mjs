// 채팅 도면 (제품 외형 3면도) 검산: 치수표 검사 · 3면도 좌표 · 코드 검사 · 일부러 넣은 오류 잡기 · DXF 쓰기/다시 읽기 · 수정본 차이
// 실행: npm run check:three-view
import assert from 'node:assert/strict';
import * as T from '../base44/shared/threeView.ts';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

const reg = (b) => T.requiredKeys(b).map((key) => ({ key, label: key, value: 1, status: 'supplied', source: '시험', formula: '' }));

// ── 예시 1: 스피커 120×80×35, R8, 윗면 버튼 3개 Ø8 (돌출 1.5), 뒷면 USB-C 9×3.5 (깊이 6)
const speaker = T.cleanBrief({
  title: '블루투스 스피커', shape: 'box', width: 120, depth: 80, height: 35, corner_r: 8,
  features: [
    ...[40, 60, 80].map((x, i) => ({ id: `btn${i + 1}`, name: `버튼${i + 1}`, face: 'top', kind: 'round', x, y: 40, d: 8, protrude: 1.5 })),
    { id: 'usb', name: 'USB-C', face: 'back', kind: 'rect', x: 60, z: 10, w: 9, h: 3.5, protrude: -6 },
  ],
});
const r1 = reg(speaker);
eq(T.validateBrief(speaker, r1), { ok: true, errors: [] }, '스피커 값 정상');
const rows = T.buildViews(speaker);
const rep = T.checkViews(speaker, rows);
eq(rep.status, 'PASS', `검사 통과: ${JSON.stringify(rep.checks.filter((c) => !c.ok))}`);
eq([rep.counts.lines, rep.counts.circles, rep.counts.arcs], [rows.filter((r) => r.t === 'L').length, 3, 4]);
// 정면도: 몸통 4 + 접선 2 + 버튼 돌출 3×3 + USB 숨은선(뒷면 → 정면에서 반대쪽 면) 4
eq(rows.filter((r) => r.view === 'FRONT').length, 4 + 2 + 9 + 4, '정면도 선 수');
ok(rows.filter((r) => r.view === 'FRONT' && r.tag === 'usb').every((r) => r.layer === 'HIDN'), '뒷면 USB 는 정면도에서 숨은선');
ok(rows.filter((r) => r.view === 'SIDE' && r.tag === 'usb').every((r) => r.layer === 'HIDN'), '파인 USB 는 측면도에서 숨은선');
ok(rows.filter((r) => r.view === 'TOP' && r.tag === 'btn2').some((r) => r.t === 'C' && r.p[0] === 60 && r.p[1] === 40 && r.p[2] === 4), '평면도 버튼 원 위치');

// ── 일부러 넣은 오류: 개수는 같아도 잡는다
const broken = JSON.parse(JSON.stringify(rows));
const tan = broken.find((r) => r.view === 'SIDE' && r.tag === 'tan');
tan.p[0] = 9; tan.p[2] = 9; // 측면도 접선 8 → 9
const rb = T.checkViews(speaker, broken);
eq([rb.status, rb.counts.total], ['HOLD', rep.counts.total], '접선 1 mm 어긋남 → 보류, 개수는 같음');
ok(rb.checks.find((c) => c.id === 'round' && !c.ok), '둥근 모서리 검사가 잡음');
const broken2 = JSON.parse(JSON.stringify(rows));
broken2.find((r) => r.view === 'TOP' && r.tag === 'btn3' && r.t === 'C').p[0] = 81;
const rb2 = T.checkViews(speaker, broken2);
ok(rb2.checks.find((c) => c.id === 'feat_pos' && !c.ok) && rb2.checks.find((c) => c.id === 'align' && !c.ok), '버튼 1 mm 이동 → 위치·정렬 검사가 잡음');
const broken3 = rows.filter((r) => !(r.view === 'SIDE' && r.tag === 'btn1'));
ok(T.checkViews(speaker, broken3).checks.find((c) => c.id === 'feat_views' && !c.ok), '측면도에서 버튼이 빠지면 잡음');
const broken4 = JSON.parse(JSON.stringify(rows)); broken4.find((r) => r.view === 'FRONT' && r.tag === 'usb').layer = 'OUTL';
ok(T.checkViews(speaker, broken4).checks.find((c) => c.id === 'hidden' && !c.ok), '숨은선을 외형선으로 그리면 잡음');
const broken5 = JSON.parse(JSON.stringify(rows)); broken5.find((r) => r.view === 'TOP' && r.tag === 'body' && r.t === 'L').p[0] = 7;
ok(T.checkViews(speaker, broken5).checks.find((c) => c.id === 'closed' && !c.ok), '외형선이 끊기면 잡음');

// ── 배치 · DXF · 다시 읽기
const out = T.produce(speaker, r1);
ok(out.ok, '스피커 DXF 생성');
eq(out.report.offsets, { FRONT: [0, 0], TOP: [0, 35 + 32], SIDE: [120 + 32, 0] }, '3각법 배치: 평면도 위, 측면도 오른쪽 (간격 30+돌출 2)');
const rt = T.roundTrip(out.placed, out.dxf);
eq([rt.ok, rt.written, rt.read, rt.insunits, rt.version], [true, out.placed.length, out.placed.length, true, true], 'DXF 다시 읽어 전체 일치 · mm · R2000');
ok(!out.dxf.includes('@@') && out.dxf.includes('\r\n'), '틀 자리 모두 채움 · CRLF');
const body = out.dxf.slice(out.dxf.indexOf('ENDSEC'));
const handles = [...body.matchAll(/\r\n  5\r\n([0-9A-F]+)\r\n/g)].map((m) => m[1]);
eq(new Set(handles).size, handles.length, '핸들 중복 없음');
const seed = parseInt(out.dxf.match(/\$HANDSEED\r\n  5\r\n([0-9A-F]+)/)[1], 16);
ok(handles.every((h) => parseInt(h, 16) < seed), 'HANDSEED 가 모든 핸들보다 큼');
const tampered = out.dxf.replace(/\r\n 10\r\n40\.0\r\n 20\r\n107\.0\r\n/, '\r\n 10\r\n41.0\r\n 20\r\n107.0\r\n');
ok(tampered !== out.dxf && !T.roundTrip(out.placed, tampered).ok, '저장 파일의 좌표 하나가 바뀌면 다시 읽기에서 잡음');

// ── 1각법: 평면도 아래, 왼쪽 측면도 오른쪽, 깊이 뒤집힘
const first = { ...speaker, projection: 'first' };
const of = T.produce(first, r1);
ok(of.ok, `1각법 통과 ${JSON.stringify(of.errors || [])}`);
eq(of.report.offsets.TOP, [0, -(32 + 80)], '1각법 평면도는 정면도 아래');
ok(T.buildViews(first).filter((r) => r.view === 'SIDE' && r.tag === 'usb').every((r) => r.layer === 'HIDN'), '1각법 측면도(왼쪽에서 봄)도 뒤쪽 파인 곳은 숨은선');

// ── 원통: 가습기 Ø90×160, 윗면 분무구 Ø20 (깊이 5), 앞면 버튼 Ø10 (돌출 2)
const hum = T.cleanBrief({ shape: 'cylinder', width: 90, depth: 50, height: 160, corner_r: 5, features: [
  { id: 'mist', name: '분무구', face: 'top', kind: 'round', x: 45, y: 45, d: 20, protrude: -5 },
  { id: 'btn', name: '전원', face: 'front', kind: 'round', x: 45, z: 120, d: 10, protrude: 2 },
] });
eq([hum.depth, hum.corner_r], [90, 0], '원통은 깊이 = 지름, 모서리 R 없음');
const ho = T.produce(hum, reg(hum));
ok(ho.ok, `원통 통과 ${JSON.stringify(ho.errors || [])}`);
eq(ho.rows.filter((r) => r.view === 'TOP' && r.tag === 'body').map((r) => r.t), ['C'], '원통 평면도 몸통은 원 하나');
const offCentre = T.cleanBrief({ ...hum, features: [{ id: 'b', name: '버튼', face: 'front', kind: 'round', x: 30, z: 100, d: 10, protrude: 1 }] });
ok(T.validateBrief(offCentre, reg(offCentre)).errors.some((e) => e.includes('한가운데')), '원통 옆면 부품은 가운데만');

// ── 치수표 검사: 모르는 값 · 빠진 값 · 면 밖
const unk = r1.map((r) => (r.key === 'corner_r' ? { ...r, status: 'unknown', value: null } : r));
const vu = T.validateBrief(speaker, unk);
ok(!vu.ok && vu.errors.some((e) => e.includes('모르는 치수')), '모르는 값이 있으면 그리지 않음');
ok(!T.produce(speaker, unk).ok, 'produce 도 막음');
ok(T.validateBrief(speaker, r1.filter((r) => r.key !== 'usb.z')).errors.some((e) => e.includes('usb.z')), '치수표에 없는 값');
const outside = T.cleanBrief({ ...speaker, features: [{ id: 'p', name: '포트', face: 'front', kind: 'rect', x: 5, z: 10, w: 9, h: 3.5, protrude: -5 }] });
ok(T.validateBrief(outside, reg(outside)).errors.some((e) => e.includes('면 범위')), '둥근 모서리 안으로 들어간 앞면 포트');
ok(T.validateBrief({ ...speaker, corner_r: 50 }, r1).errors.some((e) => e.includes('모서리 R')), 'R 이 너무 큼');

// ── 사람이 표에서 고치기 · 수정본 차이 (R02: 버튼 3 을 10 mm 오른쪽으로)
const ed = T.setValue(speaker, r1, 'btn3.x', 90);
eq([ed.brief.features[2].x, ed.register.find((r) => r.key === 'btn3.x').source], [90, '직접 입력']);
eq(T.briefDiff(speaker, ed.brief), [{ key: 'btn3.x', from: '80', to: '90' }], '바뀐 값만');
const d = T.rowDiff(T.place(speaker, T.buildViews(speaker)), T.place(ed.brief, T.buildViews(ed.brief)));
ok(d.added > 0 && d.added === d.removed && d.kept > 0, `버튼 3 관련 도형만 바뀜 ${JSON.stringify(d)}`);
eq(T.produce(ed.brief, ed.register).ok, true);

// ── 화면 편집: 끌기 → 치수 (뷰 방향 · 1각법 반전 · 범위 · 원통)
const sp = speaker; const b3 = sp.features[2]; // 버튼3 윗면 x80 y40 Ø8
eq(T.editKeys(sp, 'btn3'), ['btn3.x', 'btn3.y', 'btn3.d', 'btn3.protrude', 'btn3.edge', 'btn3.nu', 'btn3.nv'], '버튼 편집 키 = 치수표 키 + 세부');
eq(T.editKeys(sp, 'body'), ['width', 'depth', 'height', 'corner_r', 'edge_top', 'edge_bottom', 'split_z', 'wall'], '몸통 편집 키');
ok(['x', 'z', 'w', 'h', 'protrude'].every((k) => T.requiredKeys(sp).includes(`usb.${k}`) && T.editKeys(sp, 'usb').includes(`usb.${k}`)), '사각 부품 편집 키도 치수표에 있음');
eq(T.moveFeature(sp, b3, 'TOP', 10.2, 5.1), [{ key: 'btn3.x', value: 90 }, { key: 'btn3.y', value: 45 }], '3각법 평면도: 오른쪽·위 = X+·Y+, 0.5 단위');
eq(T.moveFeature(sp, b3, 'FRONT', -3, 50), [{ key: 'btn3.x', value: 77 }], '정면도에서는 윗면 버튼 X 만');
eq(T.moveFeature(sp, b3, 'SIDE', 7, 0), [{ key: 'btn3.y', value: 47 }], '3각법 측면도: 오른쪽 = Y+');
eq(T.moveFeature(sp, b3, 'TOP', 500, -500), [{ key: 'btn3.x', value: 116 }, { key: 'btn3.y', value: 4 }], '면 밖으로는 못 나감 (반지름 4 만큼 안)');
eq(T.movableAxes(sp, b3, 'FRONT'), ['x'], '정면도에서 움직일 수 있는 축');
const usb = sp.features[3];
eq(T.featureRange(sp, usb, 'x'), [12.5, 107.5], '둥근 모서리 옆면: R8 + 반폭 4.5 안쪽');
const fa1 = { ...sp, projection: 'first' };
eq(T.moveFeature(fa1, b3, 'TOP', 0, 5), [{ key: 'btn3.x', value: 80 }, { key: 'btn3.y', value: 35 }], '1각법 평면도: 위로 끌면 Y−');
eq(T.moveFeature(fa1, b3, 'SIDE', 5, 0), [{ key: 'btn3.y', value: 35 }], '1각법 측면도: 오른쪽 = Y−');
// 끌어서 옮긴 만큼 도면 위 원도 같은 방향·거리로 움직이는지 (뷰 정의와 일치)
for (const pb of [sp, fa1]) {
  const ch = T.moveFeature(pb, b3, 'TOP', -10, 6);
  let nb = pb, nr = reg(pb);
  for (const c of ch) ({ brief: nb, register: nr } = T.setValue(nb, nr, c.key, c.value, '', '화면에서 수정'));
  const at = (bb) => T.place(bb, T.buildViews(bb)).find((r) => r.view === 'TOP' && r.tag === 'btn3' && r.t === 'C').p;
  eq([0, Math.round((at(nb)[0] - at(pb)[0]) * 100) / 100, Math.round((at(nb)[1] - at(pb)[1]) * 100) / 100], [0, -10, 6], `${pb.projection}: 끈 만큼 도면 위에서 움직임`);
  eq(nr.find((r) => r.key === 'btn3.x').source, '화면에서 수정', '근거 = 화면에서 수정');
  eq(T.produce(nb, nr).ok, true, '옮긴 뒤에도 검사 통과');
}
const cyl = T.cleanBrief({ shape: 'cylinder', width: 90, height: 160, features: [{ id: 'pw', name: '전원', face: 'front', kind: 'round', x: 45, z: 120, d: 10, protrude: 2 }] });
eq(T.moveFeature(cyl, cyl.features[0], 'FRONT', 20, -10), [{ key: 'pw.x', value: 45 }, { key: 'pw.z', value: 110 }], '원통 옆면 부품은 가운데 고정, 높이만');
eq(T.movableAxes(cyl, cyl.features[0], 'FRONT'), ['z']);

// 3D 끌기: 붙은 면 위 축만 움직이고 법선 방향은 버린다
eq(T.faceInfo(sp, 'top'), { n: 'z', out: 1, u: 'x', v: 'y', at: 35 }, '윗면 정보');
eq(T.faceInfo(sp, 'front').at, 0, '앞면은 y=0');
eq(T.moveOnFace(sp, b3, { x: 10.2, y: 5.1, z: 7 }), [{ key: 'btn3.x', value: 90 }, { key: 'btn3.y', value: 45 }], '3D 윗면 끌기 (Z 무시)');
eq(T.moveOnFace(sp, b3, { x: 100, y: -100 }), [{ key: 'btn3.x', value: 116 }, { key: 'btn3.y', value: 4 }], '3D 끌기 범위 제한');
eq(T.moveOnFace(sp, usb, { x: -50, y: 30, z: 2 }).map((c) => c.value), [12.5, 12], '뒷면 USB: X 는 둥근 모서리 앞까지, Y(법선) 무시, Z 이동');
eq(T.moveOnFace(cyl, cyl.features[0], { x: 20, z: -10 }), [{ key: 'pw.x', value: 45 }, { key: 'pw.z', value: 110 }], '원통 앞면: X 고정');

// 부품 종류·기능·이름 (1단계)
eq(T.cleanFeature({ id: 'led1', type: 'led', note: ' 충전 중 빨간불 ' }, 0).type, 'led', '종류 유지');
eq(T.cleanFeature({ id: 'x', type: 'laser' }, 0).type, 'other', '모르는 종류 → 기타');
eq(T.cleanFeature({ id: 'x', note: ' 충전 중 빨간불 ' }, 0).note, '충전 중 빨간불', '기능 설명 다듬기');
ok(T.INTAKE_SCHEMA.properties.features.items.properties.type.enum.includes('touch'), 'AI 양식에 종류');
ok(T.intakePrompt({ messages: [{ role: 'user', text: 'x' }], brief: null, register: [] }).includes('"touch"'), 'AI 안내에 터치 버튼');
{
  const regSp = T.cleanIntake({ ...sp, register: [{ key: 'btn3.x', label: '버튼3 X 위치', value: 80, status: 'supplied', source: 's' }, { key: 'btn3.protrude', label: '버튼3 돌출(+)/깊이(−)', value: 1.5, status: 'supplied', source: 's' }] }).register;
  const r1 = T.setFeatureMeta(sp, regSp, 'btn3', { name: '전원 버튼' });
  eq(r1.brief.features[2].name, '전원 버튼', '이름 바꾸기');
  eq(r1.register.find((r) => r.key === 'btn3.x').label, '전원 버튼 X 위치', '치수표 이름표도 새 이름');
  eq(sp.features[2].name, '버튼3', '원본은 그대로');
  const r2 = T.setFeatureMeta(r1.brief, r1.register, 'btn3', { type: 'touch', note: '길게 누르면 켜짐' });
  eq([r2.brief.features[2].type, r2.brief.features[2].protrude, r2.brief.features[2].note], ['touch', 0, '길게 누르면 켜짐'], '터치 버튼으로: 높이 0');
  ok(r2.register.find((r) => r.key === 'btn3.protrude').source.includes('터치'), '높이 0 근거 기록');
  const r3 = T.setFeatureMeta(sp, regSp, 'btn3', { type: 'rocket' });
  eq(r3.brief.features[2].type, sp.features[2].type, '잘못된 종류는 무시');
  const c = T.describeChanges(sp, r2.brief);
  ok(c.changes.some((x) => x.label === '전원 버튼 종류' && x.to === '터치 버튼'), '변경 기록: 종류');
  ok(c.changes.some((x) => x.label === '전원 버튼 이름' && x.from === '버튼3'), '변경 기록: 이름');
  ok(c.changes.some((x) => x.key === 'btn3.protrude' && x.to === '0'), '변경 기록: 높이');
  const withLed = { ...sp, features: [...sp.features.slice(0, 3), { ...sp.features[0], id: 'led1', name: 'LED', type: 'led' }] };
  const c2 = T.describeChanges(sp, withLed);
  eq([c2.added, c2.removed], [['LED'], ['USB-C']], '부품 추가·삭제');
  ok(T.changeLine(c2).startsWith('LED 추가 · USB-C 삭제'), '한 줄 요약');
  eq(T.describeChanges(null, sp).changes, [], '처음 상태는 바뀐 값 없음');
  eq(T.describeChanges(sp, { ...sp, projection: 'first' }).changes, [{ key: 'projection', label: '투상법', from: '3각법', to: '1각법' }], '투상법 변경');
}

// 2단계: 상·하판 · 벽 두께 · 묶기·풀기·합치기·나누기
{
  const regOf = (b) => T.requiredKeys(b).map((key) => ({ key, label: T.keyLabel(b, key), value: 1, status: 'supplied', source: 't', formula: '' }));
  const sp2 = T.cleanBrief({ ...sp, split_z: 25, wall: 2 });
  eq([sp2.split_z, sp2.wall], [25, 2], '상·하판 높이 · 벽 두께');
  ok(T.requiredKeys(sp2).includes('split_z') && T.requiredKeys(sp2).includes('wall'), '치수표에 필요한 값');
  ok(!T.requiredKeys(sp).includes('split_z'), '나누지 않으면 필요 없음');
  eq(T.keyLabel(sp2, 'split_z'), '상·하판 나누는 높이', '이름표');
  const spReg = T.requiredKeys(sp2).map((key) => ({ key, label: '', value: 1, status: 'supplied', source: 't', formula: '' }));
  const made2 = T.produce(sp2, spReg);
  ok(made2.ok, '상·하판 나눈 도면 검사 통과');
  ok(made2.report.checks.find((c) => c.id === 'split').ok, '나누는 선 검사');
  eq(made2.placed.filter((r) => r.tag === 'split').length, 2, '정면도·측면도에 나누는 선');
  ok(T.produce(sp, regOf(sp)).report.checks.find((c) => c.id === 'split').detail.includes('해당 없음'), '통짜 몸통은 해당 없음');
  ok(T.validateBrief({ ...sp2, split_z: 40 }, spReg).errors.some((e) => e.includes('상·하판')), '높이보다 높으면 오류');
  ok(T.validateBrief({ ...sp2, split_z: 1 }, spReg).errors.some((e) => e.includes('벽 안쪽')), '바닥 벽 안이면 오류');
  ok(T.validateBrief({ ...sp2, wall: 20 }, spReg).errors.some((e) => e.includes('벽 두께')), '벽이 너무 두꺼움');
  eq(T.shellOf(sp2, b3), 'upper', '윗면 부품 = 상판');
  eq(T.shellOf(sp2, usb), 'lower', '뒷면 Z10 = 하판');
  eq(T.shellOf(sp, b3), 'body', '나누지 않으면 몸통');
  // AI 가 빠뜨린 값은 앞 상태를 잇는다
  const g = T.groupFeatures(sp2, ['btn1', 'btn2', 'btn3'], '버튼 줄');
  const ci2 = T.cleanIntake({ ...sp, groups: undefined, split_z: undefined, wall: undefined, register: [] }, g);
  eq([ci2.brief.split_z, ci2.brief.wall, ci2.brief.groups.length], [25, 2, 1], 'AI 응답에 없으면 앞 상태 유지');
  // 묶기
  eq(g.groups, [{ id: 'g1', name: '버튼 줄', members: ['btn1', 'btn2', 'btn3'] }], '묶기');
  eq(T.groupOf(g, 'btn2').id, 'g1', '어느 묶음인지');
  eq(T.groupFeatures(g, ['btn3', 'usb']).groups.map((x) => x.members), [['btn1', 'btn2'], ['btn3', 'usb']], '다른 묶음으로 옮기면 앞 묶음에서 빠짐');
  eq(T.ungroup(g, 'g1').groups, [], '풀기');
  eq(T.renameGroup(g, 'g1', '조작부').groups[0].name, '조작부', '묶음 이름');
  eq(T.cleanBrief({ ...sp, groups: [{ id: 'z', members: ['btn1', 'nope'] }] }).groups, [], '부품 1개짜리 묶음은 버림');
  ok(T.describeChanges(sp2, g).changes.some((c) => c.label === '묶음' && c.to.startsWith('버튼 줄')), '변경 기록: 묶음');
  // 묶음 끌기: 같은 거리, 끝에 닿으면 함께 멈춤
  const members = g.features.filter((f) => g.groups[0].members.includes(f.id));
  eq(T.moveGroup(g, members, { x: 10, y: 3 }).filter((c) => c.key.endsWith('.x')).map((c) => c.value), [50, 70, 90], '묶음 X 함께 +10');
  eq(T.moveGroup(g, members, { x: 100 }).filter((c) => c.key.endsWith('.x')).map((c) => c.value), [76, 96, 116], '오른쪽 끝(116)에 닿으면 함께 멈춤');
  eq(T.moveGroup(g, [b3, usb], { x: 5 }), [], '다른 면이 섞이면 못 끎');
  eq(T.viewDelta({ ...sp, projection: 'first' }, 'TOP', 2, 3), { x: 2, y: -3 }, '1각법 평면도 끌기 방향');
  // 합치기
  const rs = regOf(sp);
  const m = T.mergeFeatures(sp, rs, ['btn1', 'btn2', 'btn3']);
  ok(m.ok, '합치기');
  const mf = m.brief.features.find((f) => f.id === 'btn1');
  eq([m.brief.features.length, mf.kind, mf.x, mf.w, mf.h, mf.protrude], [2, 'rect', 60, 48, 8, 1.5], '세 버튼을 덮는 네모 하나 (36~84)');
  ok(!m.register.some((r) => r.key.startsWith('btn2.')) && m.register.find((r) => r.key === 'btn1.w').formula.includes('범위'), '치수표: 없어진 부품 줄 정리 · 근거');
  ok(T.produce(m.brief, m.register).ok, '합친 뒤 도면 검사 통과');
  eq(T.mergeFeatures(sp, rs, ['btn1', 'usb']).ok, false, '다른 면은 못 합침');
  // 나누기
  const sv = T.splitFeature(sp, rs, 'usb', 'u');
  ok(sv.ok, '나누기');
  const [u1, u2] = sv.brief.features.filter((f) => f.id.startsWith('usb'));
  eq([u1.name, u1.x, u1.w, u2.id, u2.name, u2.x, u2.w], ['USB-C 1', 57.75, 4.5, 'usb_2', 'USB-C 2', 62.25, 4.5], 'USB 가로로 둘');
  ok(T.produce(sv.brief, sv.register).ok, '나눈 뒤 도면 검사 통과');
  eq(sv.register.find((r) => r.key === 'usb.w').formula, 'USB-C 가로 9 ÷ 2', '나누기 근거');
  eq(T.splitFeature(sp, rs, 'btn1', 'u').ok, false, '둥근 부품은 못 나눔');
  const gs = T.splitFeature(T.groupFeatures(sp, ['usb', 'btn1']), rs, 'usb', 'v');
  ok(gs.brief.groups[0].members.includes('usb_2'), '묶음 안 부품을 나누면 둘 다 묶음에');
}

// ── AI 응답 다듬기
const ci = T.cleanIntake({ reply: '알겠습니다', question: '모서리 R 은 몇 mm 인가요?', shape: 'cylinder', width: '90', height: 160, features: [{ id: 'a b!', face: 'side', x: 'x' }, { id: 'a b!' }],
  register: [{ key: 'width', value: 90, status: 'supplied' }, { key: 'height', value: 'NaN', status: 'weird' }] });
eq([ci.brief.width, ci.brief.depth, ci.brief.features.map((f) => f.id), ci.brief.features[0].face], [90, 90, ['ab', 'ab_'], 'top'], '숫자 문자열·이상한 ID·없는 면 정리');
eq(ci.register.find((r) => r.key === 'height'), { key: 'height', label: '', value: null, status: 'unknown', source: '', formula: '' }, '이상한 상태는 모름');
ok(ci.register.some((r) => r.key === 'depth' && r.status === 'derived'), '원통 깊이는 계산값으로 추가');
ok(T.intakePrompt({ messages: [{ role: 'user', text: '폭 120' }], brief: null, register: [] }).includes('NEVER guess'), '추측 금지 지시');


// ── 세부: 테두리 둥글림·모따기 · 부품 R · 끝 둥글림 · 배열
const pass = (b, m) => { const o = T.produce(b, reg(b)); ok(o.ok, `${m}: ${JSON.stringify(o.errors || '')}`); return o; };
for (const shape of ['box', 'cylinder']) for (const edge_type of ['round', 'chamfer']) for (const projection of ['third', 'first']) for (const [edge_top, edge_bottom] of [[3, 0], [0, 2], [3, 2], [10, 2]])
  pass(T.cleanBrief({ ...speaker, shape, depth: shape === 'cylinder' ? 120 : 80, features: [], edge_type, edge_top, edge_bottom, projection }), `${shape} ${edge_type} ${edge_top}/${edge_bottom} ${projection}`);
const fine = T.cleanBrief({ ...speaker, edge_top: 3, features: [
  { id: 'cap', name: '버튼', face: 'top', kind: 'round', x: 60, y: 40, d: 10, protrude: 2, edge: 0.8 },
  { id: 'spk', name: '스피커 구멍', type: 'hole', face: 'front', kind: 'round', x: 60, z: 16, d: 1.6, protrude: -2, nu: 6, nv: 4, pu: 3.2, pv: 3.2 },
  { id: 'usb', name: 'USB-C', face: 'back', kind: 'rect', x: 60, z: 10, w: 9, h: 3.2, r: 1.6, protrude: -6 } ] });
const fo = pass(fine, '세부 부품');
eq(fo.rows.filter((r) => r.view === 'FRONT' && r.t === 'C' && r.tag === 'spk').length, 24, '배열 6×4 = 구멍 24개');
eq(fo.rows.filter((r) => r.view === 'FRONT' && r.t === 'A' && r.tag === 'usb' && r.layer === 'HIDN').length, 4, 'USB 둥근 모서리 4개 (숨은선)');
eq(fo.rows.filter((r) => r.view === 'FRONT' && r.t === 'A' && r.tag === 'cap').length, 2, '버튼 끝 둥글림');
const bad = (patch, word) => { const b = T.cleanBrief({ ...fine, ...patch }); const v = T.validateBrief(b, reg(b)); ok(!v.ok && v.errors.some((e) => e.includes(word)), `${word} 잡음: ${v.errors}`); };
bad({ edge_top: 45 }, '테두리'); bad({ split_z: 33 }, '나누는 선'); bad({ features: [{ ...fine.features[1], pu: 1.6 }] }, '간격'); bad({ features: [{ ...fine.features[2], r: 2 }] }, '모서리 R'); bad({ features: [{ ...fine.features[0], edge: 3 }] }, '끝 둥글림');
bad({ features: [{ ...fine.features[0], y: 7 }] }, '');
const lost = fo.rows.filter((r, i) => i !== fo.rows.findIndex((x) => x.tag === 'spk' && x.t === 'C'));
ok(T.checkViews(fine, lost).checks.find((c) => c.id === 'copies' && !c.ok), '배열에서 하나 빠지면 잡음');
ok(T.checkViews(fine, fo.rows.filter((r) => r.tag !== 'edge')).checks.find((c) => c.id === 'edge' && !c.ok), '테두리 경계선이 빠지면 잡음');
// 예전 자료(세부 값 없음)는 도면이 그대로
eq(T.buildViews(T.cleanBrief(JSON.parse(JSON.stringify({ ...speaker, edge_top: undefined, features: speaker.features.map(({ id, name, face, kind, x, y, z, d, w, h, protrude }) => ({ id, name, face, kind, x, y, z, d, w, h, protrude })) })))), rows, '세부 값이 없는 예전 자료 = 같은 도면');

// ── 부품 추가·복제·대칭·삭제·맞춤·크기
for (const b0 of [speaker, T.cleanBrief({ shape: 'cylinder', width: 60, height: 100, features: [] }), T.cleanBrief({ width: 24, depth: 18, height: 10, corner_r: 4, features: [] }), T.cleanBrief({ width: 100, depth: 80, height: 30, corner_r: 10, edge_top: 4, edge_bottom: 4, wall: 2, split_z: 15, features: [] })])
  for (const k of Object.keys(T.PART_PRESETS)) for (const face of [undefined, 'top', 'bottom', 'front', 'back', 'left', 'right']) {
    const a = T.addPart(b0, reg(b0), k, face, face ? { x: 999, y: -5, z: 3.3 } : undefined);
    const v = a.ok ? T.produce(a.brief, a.register) : a;
    ok(v.ok, `추가 ${k} ${face} ${b0.shape} ${b0.width}: ${JSON.stringify(v.errors || v.error)}`);
  }
const dup = T.duplicateFeatures(speaker, r1, ['btn1', 'btn2', 'btn3']);
ok(dup.ok && T.produce(dup.brief, dup.register).ok && dup.ids.length === 3 && new Set(dup.brief.features.map((f) => f.name)).size === 7, '여러 개 복제: 이름·ID 안 겹침');
const mir = T.mirrorFeatures(speaker, r1, ['btn1', 'usb'], 'x');
eq(mir.brief.features.slice(4).map((f) => [f.face, f.x]), [['top', 80]], '좌우 대칭: 버튼은 반대쪽, 한가운데 USB 는 건너뜀');
const mir2 = T.mirrorFeatures(speaker, r1, ['usb'], 'y'); eq(mir2.brief.features[4].face, 'front', '앞뒤 대칭: 뒷면 → 앞면'); ok(T.produce(mir2.brief, mir2.register).ok);
const rem = T.removeFeatures(T.groupFeatures(speaker, ['btn1', 'btn2']), r1, ['btn1']);
eq([rem.brief.features.length, rem.brief.groups.length, rem.register.some((r) => r.key.startsWith('btn1.'))], [3, 0, false], '삭제: 치수표·묶음도 정리');
eq(T.alignFeatures(speaker, ['btn1'], 'u'), [{ key: 'btn1.x', value: 60 }], '하나 = 한가운데로');
eq(T.alignFeatures(T.setValue(speaker, r1, 'btn2.x', 45).brief, ['btn1', 'btn2', 'btn3'], 'u', true)[1], { key: 'btn2.x', value: 60 }, '같은 간격');
eq(T.snapMove(speaker, speaker.features[0], [{ key: 'btn1.x', value: 59.5 }, { key: 'btn1.y', value: 20 }], 1), { changes: [{ key: 'btn1.x', value: 60 }, { key: 'btn1.y', value: 20 }], guides: [{ axis: 'x', at: 60 }] }, '가운데에 붙음');
eq(T.resizeFeature(fine, fine.features[0], 'd', 1), [{ key: 'cap.d', value: 1 }, { key: 'cap.edge', value: 0.5 }], '줄이면 끝 둥글림도 맞춤');
eq(T.resizeFeature(speaker, speaker.features[3], 'h', 99)[0].value, 20, '면 밖으로는 못 커짐');
// AI 가 세부 값을 빠뜨리면 이어받는다
const kept = T.cleanIntake({ shape: 'box', width: 120, depth: 80, height: 35, corner_r: 8, features: [{ id: 'spk', name: '스피커 구멍', face: 'front', kind: 'round', x: 50, z: 16, d: 1.6, protrude: -2 }], register: [] }, fine);
eq([kept.brief.edge_top, kept.brief.features[0].nu, kept.brief.features[0].pv], [3, 6, 3.2], 'AI 가 빠뜨린 세부 값 유지');
ok(!kept.register.some((r) => r.status === 'unknown' && /edge_top|nu|pu/.test(r.key)), '이어받은 값은 모름으로 돌아가지 않음');
console.log(`check-three-view: ${n}개 통과`);
