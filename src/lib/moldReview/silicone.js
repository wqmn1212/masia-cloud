// 실리콘(LSR 액상 사출 · HTV/HCR 고상 압축·트랜스퍼) 금형 사전 검토 판정과 지시서 초안 (한국어 · 중국어)
// 실리콘은 열경화성 고무다: 차가운 재료를 뜨거운 금형(160~200°C)에 넣어 굳힌다 (플라스틱과 반대).
// 점도가 낮아 버(flash)가 잘 나고, 늘어나서 언더컷을 강제로 빼낼 수 있고, 끈적여서 이형 방법이 다르다.
// 참고값이며 최종은 재료 데이터시트·금형 업체 확인으로 정한다.

const fmt = (n, d = 1) => Number(n || 0).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });
const p3 = (p) => `(${p.map((v) => fmt(v, 1)).join(', ')})`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 실리콘 성형 조건 계산 (경화 시간·사이클·게이트 지름·재료 투입량) */
export function siliconeCalc(material, s, weight, cavities) {
  const lsr = material.process === 'LSR';
  const thick = Math.max(s.nominal, s.thickA > 2 ? s.thickLimit : 0);
  const cure = material.cureBase + material.cureSecPerMm * thick;
  const handling = lsr ? 8 : 45; // 금형 열림·이형·인서트·재투입 (LSR 자동 / HCR 수작업 기준)
  return {
    lsr, thick, cure, cycle: cure + handling,
    gateD: clamp(s.nominal * 0.5, 0.3, 1.5),
    shot: weight * cavities * (lsr ? 1 : 1.1), // HCR 은 버 여유 약 10% 를 더 넣는다
  };
}

export function siliconeItems({ result, material: m, stats, s, st, plan, planGates, calc }) {
  const items = [];
  const add = (item) => items.push(item);
  const sc = calc.silicone;
  const lsr = sc.lsr;
  const draftNeed = Math.min(st.draftMin, m.draft);

  // 구배: 실리콘은 늘어나서 0.5° 정도면 빠진다. 역구배도 작으면 강제 이형
  const badDraft = stats.draftNoneA + stats.draftReverseA;
  add({
    id: 'draft', level: stats.draftReverseA > s.totalA * 0.02 ? 'mid' : 'ok', mode: 'draft', view: 'front',
    title: { ko: `구배 (실리콘 기준 ${draftNeed}°)`, zh: `拔模斜度 (硅胶标准 ${draftNeed}°)` },
    text: badDraft > 1
      ? {
        ko: `기준 미만 벽면 ${fmt(badDraft + stats.draftLowA, 0)}mm²${stats.draftReverseA > 1 ? ` (역구배 ${fmt(stats.draftReverseA, 0)}mm²)` : ''}. 실리콘은 늘어나서 0~0.5° 도 대부분 빠지지만, 깊은 벽·높은 경도(Shore A 60 이상)는 0.5~1° 를 줍니다. 구배가 없으면 코어 쪽에 붙어 찢어질 수 있습니다.`,
        zh: `低于标准的侧壁 ${fmt(badDraft + stats.draftLowA, 0)}mm²${stats.draftReverseA > 1 ? ` (倒拔模 ${fmt(stats.draftReverseA, 0)}mm²)` : ''}。硅胶有弹性，0~0.5° 多数可脱模，但深壁或高硬度 (邵氏 A 60 以上) 建议 0.5~1°。无拔模时易粘在型芯上撕裂。`,
      }
      : { ko: '벽면 구배가 실리콘 기준을 만족합니다.', zh: '侧壁拔模满足硅胶标准。' },
  });

  // 언더컷: 깊이가 작고 단순하면 강제 이형(늘려서 빼기), 아니면 분할 코어·슬라이드
  const uc = result.undercuts;
  const strip = uc.filter((u) => !u.complex && u.depth <= Math.max(1.5, s.nominal * 1.5));
  const hard = uc.length - strip.length;
  add({
    id: 'undercut', level: hard ? 'hi' : uc.length ? 'mid' : 'ok', mode: 'under',
    focus: uc[0] ? { position: uc[0].center } : null, view: uc.length ? null : 'side',
    title: { ko: uc.length ? `언더컷 ${uc.length}곳 (강제 이형 ${strip.length})` : '언더컷 없음', zh: uc.length ? `倒扣 ${uc.length} 处 (强脱 ${strip.length})` : '无倒扣' },
    text: uc.length
      ? {
        ko: `실리콘은 늘어나므로 깊이가 작은 언더컷 ${strip.length}곳은 슬라이드 없이 강제 이형할 수 있습니다 (연신율·경도 확인, 에어 블로우로 부풀려 빼기).${hard ? ` 깊거나 복잡한 ${hard}곳은 분할 코어·슬라이드가 필요합니다.` : ''} ${uc.map((u, i) => `${i + 1}) 깊이 ${fmt(u.depth, 1)}mm ${p3(u.center)}`).join(' / ')}`,
        zh: `硅胶有弹性，较浅的 ${strip.length} 处倒扣可不用滑块强制脱模 (确认伸长率·硬度，用气吹撑开脱模)。${hard ? `较深或复杂的 ${hard} 处需要分体型芯·滑块。` : ''} ${uc.map((u, i) => `${i + 1}) 深 ${fmt(u.depth, 1)}mm ${p3(u.center)}`).join(' / ')}`,
      }
      : { ko: `${result.pull.label} 방향으로 모두 빠집니다.`, zh: `沿 ${result.pull.label} 方向均可脱模。` },
  });

  // 두꺼운 곳: 싱크보다 경화 시간·내부 기포가 문제
  const thick = sc.thick > 6 || s.thickA > 2;
  add({
    id: 'sink', level: sc.thick > 6 ? 'mid' : 'ok', mode: 'thick', view: 'top',
    title: { ko: '두꺼운 부분 (경화 시간 · 기포)', zh: '厚壁部位 (硫化时间 · 气泡)' },
    text: thick
      ? {
        ko: `가장 두꺼운 곳 약 ${fmt(sc.thick, 1)}mm 기준 경화 시간 약 ${fmt(sc.cure, 0)}초. 실리콘은 싱크가 거의 없지만 두꺼우면 속까지 늦게 굳어 사이클이 길어지고 내부 기포·덜 굳음이 생길 수 있습니다. 6mm 를 넘으면 속을 빼거나 진공 금형을 씁니다.`,
        zh: `最厚处约 ${fmt(sc.thick, 1)}mm，硫化时间约 ${fmt(sc.cure, 0)} 秒。硅胶几乎不缩水，但过厚时内部硫化慢、周期长，可能产生内部气泡或欠硫。超过 6mm 建议掏空或使用真空模具。`,
      }
      : { ko: `두께가 고르게 얇아 경화 시간 약 ${fmt(sc.cure, 0)}초로 짧습니다.`, zh: `壁厚均匀偏薄，硫化时间约 ${fmt(sc.cure, 0)} 秒。` },
  });

  // 얇은 곳: 충전은 잘 되지만 찢김
  add({
    id: 'thin', level: stats.thinA > 2 ? 'mid' : 'ok', mode: 'thick', view: 'bottom',
    title: { ko: '얇은 부분 (찢김)', zh: '薄壁部位 (撕裂)' },
    text: stats.thinA > 2
      ? {
        ko: `${m.minWall}mm 보다 얇은 곳 ${fmt(stats.thinA, 0)}mm² (가장 얇은 곳 ${fmt(stats.thinWall, 2)}mm). ${lsr ? 'LSR 은 0.2mm 까지도 차지만' : 'HTV 는 압축 시 덜 찰 수 있고'} 이형할 때 찢어지기 쉽습니다. 이형 방향의 얇은 날개·립은 두께를 올리거나 R 을 줍니다.`,
        zh: `薄于 ${m.minWall}mm 的区域 ${fmt(stats.thinA, 0)}mm² (最薄 ${fmt(stats.thinWall, 2)}mm)。${lsr ? 'LSR 可充填至 0.2mm，但' : 'HTV 模压时可能缺胶，且'}脱模时易撕裂。脱模方向的薄翼·唇边建议加厚或加圆角。`,
      }
      : { ko: `모두 ${m.minWall}mm 이상입니다.`, zh: `壁厚均在 ${m.minWall}mm 以上。` },
  });

  // 파팅 · 버
  const pl = result.parting;
  add({
    id: 'parting', level: 'mid', mode: 'under', view: 'front',
    title: { ko: '파팅라인 · 버(flash)', zh: '分型线 · 披锋' },
    text: lsr
      ? {
        ko: `주 파팅라인 ${fmt(pl.length, 0)}mm${pl.step > pl.stepLimit ? `, 단차 ${fmt(pl.step, 1)}mm` : ''}. LSR 은 물처럼 묽어 ${m.flashGap}mm 틈에도 버가 납니다. 파팅면 맞춤 ${m.flashGap}mm 이하, 버 없는(flashless) 금형으로 가공하고, 파팅은 눈에 안 띄는 모서리에 둡니다.${pl.shutoffs ? ` 관통부 막음면 ${pl.shutoffs}곳은 특히 정밀 맞춤.` : ''}`,
        zh: `主分型线 ${fmt(pl.length, 0)}mm${pl.step > pl.stepLimit ? `，高度差 ${fmt(pl.step, 1)}mm` : ''}。LSR 流动性极好，${m.flashGap}mm 的缝隙也会出披锋。分型面配合 ${m.flashGap}mm 以下，按无披锋模具加工，分型线放在不明显的棱边。${pl.shutoffs ? `碰穿面 ${pl.shutoffs} 处需特别精密配合。` : ''}`,
      }
      : {
        ko: `주 파팅라인 ${fmt(pl.length, 0)}mm. 고상 실리콘 압축 성형은 재료를 넘치게 넣어 버가 반드시 생기므로, 캐비티 둘레에 버 홈(오버플로 홈)과 찢어 떼는 선(tear trim)을 두고 후가공(디플래싱·냉동 트리밍)을 견적에 넣습니다.`,
        zh: `主分型线 ${fmt(pl.length, 0)}mm。固态硅胶模压需过量投料，必然产生披锋，型腔周边需设溢料槽和撕边线，报价需包含去披锋 (冷冻修边) 工序。`,
      },
  });

  // 게이트 · 주입
  const g1 = planGates[0];
  add({
    id: 'gate', level: 'info', mode: 'flow', view: 'bottom',
    title: { ko: lsr ? '게이트 · 콜드 러너' : '재료 투입 (압축 · 트랜스퍼)', zh: lsr ? '浇口 · 冷流道' : '投料 (模压 · 传递模)' },
    text: lsr
      ? {
        ko: `콜드 러너(20~30°C 냉각) + 니들 밸브 게이트를 권장합니다 (러너 폐기물이 없고 게이트 자국이 작음). 게이트 지름 약 Ø${fmt(sc.gateD, 1)}mm${g1 ? `, 1순위 위치 ${p3(g1.position)}` : ''}. 게이트는 두꺼운 곳에서 얇은 곳으로 흐르게, 외관 반대쪽에 둡니다.${plan ? ` 유동 길이비 L/t ${fmt(plan.lt, 0)} (LSR 참고 한계 ${m.lt}).` : ''}`,
        zh: `建议冷流道 (20~30°C 冷却) + 针阀浇口 (无流道废料，浇口痕小)。浇口直径约 Ø${fmt(sc.gateD, 1)}mm${g1 ? `，首选位置 ${p3(g1.position)}` : ''}。从厚处向薄处充填，置于外观背面。${plan ? ` 流长比 L/t ${fmt(plan.lt, 0)} (LSR 参考极限 ${m.lt})。` : ''}`,
      }
      : {
        ko: `압축 성형은 게이트 없이 무게를 잰 프리폼(1캐비티당 약 ${fmt(sc.shot / Math.max(1, calc.cavities), 1)}g, 버 여유 10% 포함)을 캐비티에 올려 누릅니다. 모양이 복잡하거나 인서트가 있으면 트랜스퍼(포트에서 밀어 넣기)로 바꿉니다.`,
        zh: `模压无浇口，将称量好的胶料预成型件 (每腔约 ${fmt(sc.shot / Math.max(1, calc.cavities), 1)}g，含 10% 披锋余量) 放入型腔加压。形状复杂或有嵌件时改用传递模 (料筒压入)。`,
      },
  });

  // 웰드 · 공기
  const welds = plan ? plan.weldGroups : [];
  const air = plan ? plan.air : [];
  add({
    id: 'air', level: air.some((a) => !a.atParting) ? 'mid' : 'info', mode: 'flow', view: 'top',
    focus: air[0] ? { position: air[0].position } : null,
    title: { ko: `공기 빼기 · 진공 (${air.length}곳)`, zh: `排气 · 抽真空 (${air.length} 处)` },
    text: {
      ko: `실리콘은 벤트로 빠질 만큼 묽어 일반 벤트를 깊게 팔 수 없습니다 (깊이 ${m.flashGap}mm 이하). 마지막 충전 후보 ${air.length}곳에 공기가 갇히면 기포·덜 참이 생기므로 진공 금형(형 닫힌 뒤 진공 후 주입)을 권장합니다.${welds.length ? ` 흐름이 만나는 선 ${welds.length}곳은 눈에는 잘 안 보이지만 찢김 시작점이 될 수 있습니다.` : ''}`,
      zh: `硅胶流动性好，排气槽不能开深 (深度 ${m.flashGap}mm 以下)。最后充填的 ${air.length} 处若困气会产生气泡·缺胶，建议真空模具 (合模后抽真空再注射)。${welds.length ? ` 料流汇合 ${welds.length} 处外观不明显，但可能成为撕裂起点。` : ''}`,
    },
  });

  // 금형 조건
  add({
    id: 'si_mold', level: 'info', mode: null,
    title: { ko: '실리콘 금형 조건', zh: '硅胶模具条件' },
    text: {
      ko: `금형 온도 ${m.moldTemp[0]}~${m.moldTemp[1]}°C (카트리지 히터 + 단열판, 캐비티 온도 편차 ±5°C 이내). 강재는 열처리강(HRC 48~52, 1.2343·S136 급), 파팅면은 정밀 연마. 수축률 ${m.shrink[0]}~${m.shrink[1]}% (후경화 추가 수축 포함)로 치수 보정. 표면은 경면이면 붙기 쉬워 가벼운 블라스트나 이형 코팅(PTFE·니켈)을 검토합니다.`,
      zh: `模温 ${m.moldTemp[0]}~${m.moldTemp[1]}°C (发热棒 + 隔热板，型腔温差 ±5°C 以内)。钢材用热处理钢 (HRC 48~52，1.2343·S136 级)，分型面精密研磨。收缩率 ${m.shrink[0]}~${m.shrink[1]}% (含二次硫化收缩) 补偿尺寸。镜面易粘模，建议轻喷砂或脱模涂层 (PTFE·镍)。`,
    },
  });

  // 성형 조건
  add({
    id: 'si_process', level: 'info', mode: null,
    title: { ko: '성형 조건 (추정)', zh: '成型条件 (估算)' },
    text: lsr
      ? {
        ko: `A·B 액 1:1 정량 혼합(계량 펌프 + 스태틱 믹서), 안료 0.5~2%. 경화 약 ${fmt(sc.cure, 0)}초 · 사이클 약 ${fmt(sc.cycle, 0)}초. 캐비티 ${calc.cavities}개 · 형체력 약 ${fmt(calc.tonnage, 0)}톤 → ${calc.machine}톤급 LSR 전용 사출기. 1샷 약 ${fmt(sc.shot, 1)}g.`,
        zh: `A·B 料 1:1 定量混合 (计量泵 + 静态混合器)，色母 0.5~2%。硫化约 ${fmt(sc.cure, 0)} 秒 · 周期约 ${fmt(sc.cycle, 0)} 秒。${calc.cavities} 腔 · 锁模力约 ${fmt(calc.tonnage, 0)} 吨 → ${calc.machine} 吨级 LSR 专用注塑机。每模约 ${fmt(sc.shot, 1)}g。`,
      }
      : {
        ko: `가류제·안료를 롤 밀에서 섞어 프리폼 준비. 경화 약 ${fmt(sc.cure, 0)}초(${fmt(sc.cure / 60, 1)}분) · 사이클 약 ${fmt(sc.cycle / 60, 1)}분. 캐비티 ${calc.cavities}개 · 가압력 약 ${fmt(calc.tonnage, 0)}톤 → ${calc.machine}톤급 유압 프레스. 1회 투입 약 ${fmt(sc.shot, 1)}g.`,
        zh: `硫化剂·色料在开炼机混炼后备预成型件。硫化约 ${fmt(sc.cure, 0)} 秒 (${fmt(sc.cure / 60, 1)} 分) · 周期约 ${fmt(sc.cycle / 60, 1)} 分。${calc.cavities} 腔 · 压力约 ${fmt(calc.tonnage, 0)} 吨 → ${calc.machine} 吨级油压机。每次投料约 ${fmt(sc.shot, 1)}g。`,
      },
  });

  // 이형
  add({
    id: 'si_eject', level: 'info', mode: null,
    title: { ko: '이형 · 취출', zh: '脱模 · 取件' },
    text: {
      ko: '실리콘은 부드럽고 끈적여서 이젝터 핀으로 밀면 자국·변형이 생깁니다. 에어 이젝트(코어에서 바람), 스트리퍼 판, 브러시·로봇 취출을 쓰고, 핀을 쓸 때는 넓은 버섯 핀을 두꺼운 곳에 둡니다. 이형제는 표면·접착에 영향을 주므로 최소로.',
      zh: '硅胶软且粘，用顶针顶出会留痕变形。建议气顶 (型芯吹气)、脱料板、毛刷·机械手取件；必须用顶针时用大头蘑菇顶针并放在厚处。脱模剂影响表面和粘接，尽量少用。',
    },
  });

  // 후경화 · 인증
  add({
    id: 'si_post', level: 'info', mode: null,
    title: { ko: '후경화 · 품질 확인', zh: '二次硫化 · 质量确认' },
    text: {
      ko: `${m.postCure} 후경화로 남은 휘발분을 빼고 물성을 안정시킵니다 (식품·의료·피부 접촉 제품은 필수, 휘발분 0.5% 이하). 후경화 뒤 치수·경도(${m.hardness})를 다시 잽니다. 용도에 따라 식품(FDA·LFGB·KC 식품용기)·의료(ISO 10993) 등급 원료와 성적서를 받습니다.`,
      zh: `${m.postCureZh} 二次硫化去除残留挥发物、稳定物性 (食品·医疗·接触皮肤产品必须，挥发分 0.5% 以下)。二次硫化后复测尺寸和硬度 (${m.hardness})。按用途选用食品级 (FDA·LFGB)·医疗级 (ISO 10993) 原料并提供检测报告。`,
    },
  });

  // 오버몰딩 · 인서트
  add({
    id: 'assembly', level: 'info', mode: null,
    title: { ko: '인서트 · 이중 사출(플라스틱 + 실리콘)', zh: '嵌件 · 双色注塑 (塑料 + 硅胶)' },
    text: {
      ko: '플라스틱 위에 실리콘을 입히면 금형 온도를 견디는 기재(PC·PA·PBT 등, ABS 는 변형 위험)와 프라이머 또는 자기접착 LSR 이 필요합니다. 인서트 주변은 버 막음 턱(0.3~0.5mm 눌림)을 둡니다. 부품 간 간섭은 이 화면에서 보지 않습니다.',
      zh: '在塑料上包胶需选用耐模温的基材 (PC·PA·PBT 等，ABS 有变形风险) 及底涂剂或自粘型 LSR。嵌件周边设封胶台阶 (压紧 0.3~0.5mm)。零件间干涉不在本页面检查。',
    },
  });
  return items;
}

export function siliconeSpec(result, report, lang) {
  const s = result.summary, m = report.material, c = report.calc, sc = c.silicone;
  const ko = lang === 'ko';
  const L = (k, z) => (ko ? k : z);
  const pl = result.parting;
  const uc = result.undercuts;
  const lines = [
    L('[실리콘 금형 설계 지시서 초안 · AEGIS]', '[硅胶模具设计指示书 (草案) · AEGIS]'),
    `${L('제품', '产品')}: ${report.settings.partName || '-'}${report.settings.fileName ? ` (${report.settings.fileName})` : ''}`,
    `${L('재질', '材料')}: ${ko ? m.name : m.zh} · ${L('경도', '硬度')} ${m.hardness} · ${L('수축률', '收缩率')} ${m.shrink[0]}~${m.shrink[1]}% ${L('(후경화 포함, 금형 치수 보정)', '(含二次硫化，模具尺寸补偿)')}`,
    `${L('크기', '尺寸')}: ${s.size.map((v) => fmt(v, 1)).join(' × ')} mm · ${L('중량 약', '重量约')} ${fmt(c.weight, 1)} g · ${L('기본 두께', '基本壁厚')} ${fmt(s.nominal, 2)} mm`,
    '',
    `1. ${L('공법', '工艺')}: ${sc.lsr ? L('LSR 액상 사출 (콜드 러너 + 니들 밸브 게이트)', 'LSR 液态注射 (冷流道 + 针阀浇口)') : L('HTV 압축 성형 (복잡하면 트랜스퍼)', 'HTV 模压 (复杂件用传递模)')}`,
    `2. ${L('빼기 방향', '脱模方向')}: ${result.pull.label} · ${L('구배', '拔模')} ${Math.min(report.settings.draftMin, m.draft)}° ${L('이상 권장', '以上')}`,
    `3. ${L('파팅라인', '分型线')}: ${fmt(pl.length, 0)}mm · ${sc.lsr ? L(`맞춤 ${m.flashGap}mm 이하 (버 없는 금형)`, `配合 ${m.flashGap}mm 以下 (无披锋模具)`) : L('버 홈 · 찢어 떼는 선', '溢料槽 · 撕边线')}`,
    `4. ${L('언더컷', '倒扣')}: ${uc.length ? uc.map((u, i) => `${i + 1}) ${fmt(u.depth, 1)}mm ${p3(u.center)}`).join(' / ') + L(' → 강제 이형 가능 여부 확인', ' → 确认能否强脱') : L('없음', '无')}`,
    `5. ${L('금형', '模具')}: ${L('온도', '温度')} ${m.moldTemp[0]}~${m.moldTemp[1]}°C ±5°C · ${L('히터 + 단열판', '发热棒 + 隔热板')} · HRC 48~52 · ${L('진공 권장', '建议抽真空')}`,
    `6. ${L('캐비티', '型腔数')}: ${c.cavities} · ${L('형체력 약', '锁模力约')} ${fmt(c.tonnage, 0)}${L('톤', '吨')} → ${c.machine}${L('톤급', '吨级')}`,
    `7. ${L('경화', '硫化')}: ${L('약', '约')} ${fmt(sc.cure, 0)}${L('초', '秒')} · ${L('사이클 약', '周期约')} ${fmt(sc.cycle, 0)}${L('초', '秒')} · ${L('1샷 약', '每模约')} ${fmt(sc.shot, 1)}g`,
    `8. ${L('이형', '脱模')}: ${L('에어 이젝트 · 스트리퍼 · 로봇 (얇은 곳 이젝터 핀 금지)', '气顶 · 脱料板 · 机械手 (薄处禁用顶针)')}`,
    `9. ${L('후경화', '二次硫化')}: ${ko ? m.postCure : m.postCureZh} · ${L('후 치수·경도 재측정', '后复测尺寸·硬度')}`,
    '',
    L('[공장 요청 사항]', '[工厂需提供]'),
    L('- 금형 DFM 보고서 (버 대책·진공·이형 방식 포함)', '- 模具DFM报告 (含披锋对策·抽真空·脱模方式)'),
    L('- 원료 데이터시트 · 경도 · 식품/의료 등급 성적서', '- 原料规格书 · 硬度 · 食品/医疗级检测报告'),
    L('- 첫 샘플 후경화 전·후 치수 비교표', '- 首样二次硫化前后尺寸对比表'),
    '',
    L('※ 형상 자동 검토 결과입니다. 실리콘 등급·경도에 따라 조건이 달라지므로 금형 업체와 확정합니다.', '※ 本结果为形状自动检查，条件随硅胶牌号·硬度变化，请与模具厂确认。'),
  ];
  return lines.join('\n');
}