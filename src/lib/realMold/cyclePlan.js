// 4차(3): 사출 사이클 타임 · 냉각 시간 (순수 계산, 근사)
//  냉각 시간 — 1차원 열전도 해(판): t = s² / (π²α) · ln( 8/π² · (Tm−Tw)/(Te−Tw) )
//               러너 · 스프루(원기둥):    t = D² / (23.1α) · ln( 0.692 · (Tm−Tw)/(Te−Tw) )
//   s 살 두께(mm, 두꺼운 곳 기준) · α 열확산율(mm²/s) · Tm 수지 온도 · Tw 금형 온도 · Te 취출 온도
//  보압 시간 — 게이트가 굳는 시간(같은 식, 게이트 깊이 · 지름 기준)
//  사이클 = 충전 + 보압 + 냉각 + 형 개폐 + 이젝트 · 취출 (계량은 냉각 중에 한다)
//  실리콘(LSR · HTV)은 반대로 뜨거운 금형에서 굳히므로 경화 시간 기준 (siliconeCalc)
import { MACHINE_TONNAGES } from '@/lib/moldReview/materials';
import { siliconeCalc } from '@/lib/moldReview/silicone';

// 대표 성형 조건 (재료 데이터시트 중간값). 실제 값은 그레이드마다 다르다
export const THERMAL = {
  ABS: { tm: 240, tw: 60, te: 85, a: 0.10 },
  PCABS: { tm: 260, tw: 70, te: 100, a: 0.10 },
  PC: { tm: 290, tw: 85, te: 125, a: 0.11 },
  PMMA: { tm: 240, tw: 60, te: 85, a: 0.10 },
  PP: { tm: 230, tw: 40, te: 90, a: 0.08 },
  PA66: { tm: 285, tw: 80, te: 150, a: 0.10 },
  POM: { tm: 205, tw: 90, te: 140, a: 0.09 },
  PBT: { tm: 255, tw: 70, te: 150, a: 0.10 },
  TPU: { tm: 210, tw: 35, te: 70, a: 0.08 },
};
const r1 = (v) => Math.round(v * 10) / 10;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ratio = (t, tw) => (t.tm - tw) / (t.te - tw);
export const slabCool = (s, t, tw = t.tw) => Math.max(0, ((s * s) / (Math.PI ** 2 * t.a)) * Math.log((8 / Math.PI ** 2) * ratio(t, tw)));
export const rodCool = (D, t, tw = t.tw) => Math.max(0, ((D * D) / (23.1 * t.a)) * Math.log(0.692 * ratio(t, tw)));

// 스프루 · 러너 · 슬러그 웰 부피 (mm³)
function feedVolume(f) {
  const { d1, d2, len } = f.sprue;
  let v = (Math.PI * len * (d1 * d1 + d1 * d2 + d2 * d2)) / 12;
  if (f.runner) v += Math.PI * (f.runner.d / 2) ** 2 * f.runner.len;
  if (f.well) v += Math.PI * (f.well.d / 2) ** 2 * f.well.depth;
  return v;
}

/**
 * @param material moldReview 재료 · summary 1차 검토 요약 · feed/cool 4차 배치 결과 · mechs 3차 슬라이드 · 리프터
 * @param moldTemp 금형 온도 직접 지정(°C, 비우면 재료 대표값)
 */
export function planCycle({ material, materialKey, summary, weightG, feed, cool, mechs = [], moldTemp }) {
  const wall = Math.max(summary.nominal, summary.wallMax || 0);
  const feedG = (feedVolume(feed) / 1000) * material.density;
  const shotG = weightG + feedG;
  const tonnage = (summary.projectedA / 100) * material.pressure / 1000 * 1.2;
  const machine = MACHINE_TONNAGES.find((m) => m >= tonnage) || Math.ceil(tonnage / 50) * 50;
  const fill = r1(Math.max(0.3, (shotG / material.density) / (10 + 0.4 * machine)));
  const slides = mechs.filter((m) => m.kind === 'slide').length, lifters = mechs.length - slides;
  const open = machine <= 80 ? 2.5 : machine <= 200 ? 3.5 : 5;
  const notes = [];

  if (material.rubber) {
    const sc = siliconeCalc(material, summary, weightG, 1);
    const demold = sc.lsr ? 4 + slides + lifters : 30;
    const cure = r1(sc.cure);
    return {
      rubber: true, wall: r1(sc.thick), fill, cure, open, demold, shot_g: r1(shotG), feed_g: r1(feedG), machine,
      cycle: r1(fill + cure + open + demold), mold_temp: material.moldTemp, notes: [
        `실리콘은 ${material.moldTemp.join('~')}°C 로 데운 금형에서 굳히므로 냉각 회로 대신 히터 · 단열판이 필요합니다. 4차의 냉각 회로는 콜드 러너 · 노즐 쪽 온도 조절용으로만 보세요.`,
        sc.lsr ? 'LSR 은 자동 이형(브러시 · 에어) 기준입니다.' : 'HTV 는 수작업 투입 · 이형 기준입니다.',
      ],
    };
  }

  const t = THERMAL[materialKey] || THERMAL.ABS;
  const tw = Number(moldTemp) > 0 ? Number(moldTemp) : t.tw;
  if (tw >= t.te - 5) return { error: `금형 온도 ${tw}°C 가 취출 온도 ${t.te}°C 에 너무 가까워 식지 않습니다. 금형 온도를 낮춰 주세요.` };
  let cooling = slabCool(wall, t, tw);
  // 냉각 회로가 성형면에서 멀거나 일부 못 넣었으면 금형 표면이 더 뜨겁다
  const far = cool.depth > 2 * cool.d;
  const missed = cool.notes.some((n) => /못/.test(n));
  if (far || missed) { cooling *= far && missed ? 1.3 : 1.15; notes.push(`냉각 회로가 ${far ? '성형면에서 멀고' : ''}${far && missed ? ' ' : ''}${missed ? '일부 자리를 못 잡아' : ''} 냉각 시간을 ${far && missed ? 30 : 15}% 늘려 잡았습니다.`); }
  const deepCore = cool.bubblers.length === 0 && cool.notes.some((n) => /버블러|베릴륨/.test(n));
  if (deepCore) { cooling *= 1.1; notes.push('깊은 코어에 버블러를 못 넣어 코어 쪽이 늦게 식습니다 (+10%).'); }
  // 러너 · 스프루는 속까지 다 굳지 않아도 바깥이 굳으면 뽑힌다 (완전 고화의 70%)
  const runnerCool = feed.runner ? rodCool(feed.runner.d, t, tw) * 0.7 : 0;
  const sprueCool = rodCool(feed.sprue.d1, t, tw) * 0.7;
  const coolUse = Math.max(cooling, runnerCool, sprueCool);
  if (coolUse > cooling * 1.05) notes.push(`${runnerCool >= sprueCool ? `러너 Ø${feed.runner.d}` : `스프루 Ø${feed.sprue.d1}`} 가 제품보다 늦게 식어 사이클을 정합니다. ${runnerCool >= sprueCool ? '러너 지름을 줄이면' : '스프루 노즐 쪽 지름을 줄이거나 핫 스프루 부싱을 쓰면'} ${r1(coolUse - cooling)}초 줄일 수 있습니다.`);
  const gateS = feed.type === 'side' ? feed.gate.h : feed.gate.d;
  const pack = r1(clamp((feed.type === 'side' ? slabCool(gateS, t, tw) : rodCool(gateS, t, tw)) * 1.2, 0.5, 10));
  const eject = r1(1 + 0.5 * slides + 0.5 * lifters + 1.5); // 이젝트 + 로봇 취출
  if (wall > 4) notes.push(`살이 두꺼운 곳(${r1(wall)}mm)이 냉각을 정합니다. 살 빼기(코어링)로 ${r1(wall * 0.6)}mm 까지 줄이면 냉각이 약 ${r1(cooling - slabCool(wall * 0.6, t, tw))}초 짧아집니다.`);
  const cycle = r1(fill + pack + coolUse + open + eject);
  return {
    rubber: false, wall: r1(wall), mold_temp: tw, melt_temp: t.tm, eject_temp: t.te, alpha: t.a,
    fill, pack, cooling: r1(cooling), runner_cool: r1(runnerCool), sprue_cool: r1(sprueCool), cool_use: r1(coolUse), open, eject,
    cycle, shot_g: r1(shotG), feed_g: r1(feedG), machine, shots_per_hour: Math.floor(3600 / cycle), notes,
  };
}