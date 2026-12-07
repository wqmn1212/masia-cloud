// 카드의 BOM·금형 사전 검토·사출 성형 보고서 초안 (서버 전용).
// 저장된 기록(BomItem · MoldReview)만 모으고, 금액(원가·마진·견적가)은 넣지 않는다 — 금액은 견적서로 따로 안내한다.

const FINISH = { RAW: '무처리', PAINT: '도장', PLATING: '도금', NCVM: 'NCVM', PRINT: '인쇄', OTHER: '기타' };
const MACHINE = { SMALL: '소형', MEDIUM: '중형', LARGE: '대형' };
const day = (iso) => String(iso || '').slice(0, 10);
const num = (v, d = 1) => (Number.isFinite(Number(v)) ? String(Math.round(Number(v) * 10 ** d) / 10 ** d) : '-');
const silicone = (m) => (/^LSR/i.test(m || '') ? 'LSR' : /실리콘|silicone|HTV|HCR/i.test(m || '') ? 'HTV' : '');

/** 카드에 연결된 최신 기록: 가장 최근 BOM 묶음 + 부품별 최신 금형 검토 */
export async function collectSources(db, cardId) {
  const [bomItems, moldReviews] = await Promise.all([
    db.entities.BomItem.filter({ card_id: cardId }, '-created_date', 500),
    db.entities.MoldReview.filter({ card_id: cardId }, '-created_date', 50),
  ]);
  const items = bomItems.filter((b) => b.card_id === cardId);
  const setId = items[0] ? (items[0].bom_set_id || 'UNGROUPED') : null;
  const bom = setId ? items.filter((b) => (b.bom_set_id || 'UNGROUPED') === setId) : [];
  const seen = new Set();
  const molds = moldReviews.filter((m) => m.card_id === cardId).filter((m) => {
    const k = `${m.part_name}|${m.source_file_name}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 12);
  const setCount = new Set(items.map((b) => b.bom_set_id || 'UNGROUPED')).size;
  return {
    bom, molds,
    summary: {
      bom: bom.length ? { set_id: setId, file: bom[0].source_file_name || '', revision: bom[0].revision_label || '', parts: bom.length, at: bom[0].created_date, sets: setCount } : null,
      molds: molds.map((m) => ({ id: m.id, part: m.part_name, file: m.source_file_name || '', material: m.material || '', at: m.created_date, hi: m.high_count || 0, mid: m.caution_count || 0 })),
      built_at: new Date().toISOString(),
    },
  };
}

/** 보고서 초안 본문 (한국어, 금액 없음) */
export function buildReportText(card, { bom, molds, summary }, authorName) {
  const L = [];
  L.push(`[BOM · 금형 · 사출 검토 보고서] ${card.title}`);
  L.push(`작성 ${day(summary.built_at)} · ${authorName || 'AEGIS'}`);
  L.push('※ 저장된 도면 분석·금형 사전 검토 기록으로 만든 협의용 자료입니다. 형상 기반 추정이며 최종 사양은 금형 업체 설계·시사출로 확정합니다. 금액은 견적서로 따로 안내드립니다.');

  L.push('', '1. 기준 자료');
  if (summary.bom) L.push(`- BOM: ${summary.bom.file || '도면'}${summary.bom.revision ? ` (리비전 ${summary.bom.revision})` : ''} · 부품 ${summary.bom.parts}개 · ${day(summary.bom.at)} 분석`);
  else L.push('- BOM: 이 카드에 저장된 BOM 이 없습니다');
  if (molds.length) molds.forEach((m) => L.push(`- 금형 사전 검토: ${m.part_name}${m.source_file_name ? ` (${m.source_file_name})` : ''} · ${day(m.created_date)}`));
  else L.push('- 금형 사전 검토: 이 카드에 저장된 검토가 없습니다');

  const molded = bom.filter((b) => !b.is_purchased);
  const purchased = bom.filter((b) => b.is_purchased);
  const materials = [...new Set(molded.map((b) => b.material).filter(Boolean))];
  L.push('', '2. 입력 가정');
  if (bom.length) {
    L.push(`- 재질: ${materials.join(', ') || '미정'}`);
    L.push(`- 사출 부품 ${molded.length}개 · 구매품 ${purchased.length}개 (구매품은 사출 대상에서 제외)`);
    const fin = [...new Set(molded.map((b) => FINISH[b.finish] || '').filter((f) => f && f !== '무처리'))];
    if (fin.length) L.push(`- 표면 처리: ${fin.join(', ')}`);
    const inserts = molded.reduce((n, b) => n + (Number(b.insert_count) || 0) * (Number(b.quantity) || 1), 0);
    if (inserts) L.push(`- 인서트 너트 등 부자재: 세트당 ${inserts}개`);
  }
  molds.forEach((m) => { if (m.settings) L.push(`- ${m.part_name} 검토 조건: 최소 구배 ${num(m.settings.draft_min_deg)}° · 텍스처 ${num(m.settings.texture_depth_mm, 2)}mm · 캐비티 ${m.settings.cavities || '자동'}`); });
  if (!bom.length && !molds.length) L.push('- 아직 기준이 될 기록이 없습니다');

  if (bom.length) {
    L.push('', '3. 부품 구성 (BOM)');
    bom.forEach((b) => {
      const size = [b.bbox_x_mm, b.bbox_y_mm, b.bbox_z_mm].every((v) => Number(v) > 0) ? `${num(b.bbox_x_mm, 0)}×${num(b.bbox_y_mm, 0)}×${num(b.bbox_z_mm, 0)}mm` : '크기 미상';
      L.push(`- ${b.display_name || b.part_name} ×${b.quantity || 1} · ${b.is_purchased ? '구매품' : (b.material || '재질 미정')} · ${size}${Number(b.weight_g) > 0 ? ` · 약 ${num(b.weight_g)}g` : ''}${b.finish && b.finish !== 'RAW' ? ` · ${FINISH[b.finish] || b.finish}` : ''}`);
    });
  }

  if (molds.length) {
    L.push('', '4. 금형 사전 검토');
    molds.forEach((m) => {
      const s = m.summary || {};
      L.push(`■ ${m.part_name} · ${m.material || '재질 미정'}`);
      if (s.size_mm?.length) L.push(`  크기 ${s.size_mm.map((v) => num(v)).join('×')}mm · 약 ${num(s.weight_g)}g · 기준 살두께 ${num(s.nominal_wall_mm, 2)}mm`);
      L.push(`  빼기 방향 ${m.pull_direction || '-'} · 언더컷 ${s.undercut_count || 0}곳 (슬라이드 ${s.slide_count || 0} · 리프터 ${s.lifter_count || 0})`);
      if (s.tonnage) L.push(`  투영면적 ${num(s.projected_area_cm2)}cm² · 형체력 약 ${num(s.tonnage, 0)}t → ${s.machine_ton || '-'}t 기계`);
      if (s.gate_plan) L.push(`  게이트안 ${s.gate_plan} · 유동비 ${s.flow_ratio || '-'} · 웰드라인 예상 ${s.weld_count || 0}곳`);
      L.push(`  검토 결과: 높음 ${m.high_count || 0} · 주의 ${m.caution_count || 0}`);
      (m.issues || []).filter((it) => it.level === 'hi' || it.level === 'mid').slice(0, 6).forEach((it) => L.push(`  - [${it.level === 'hi' ? '높음' : '주의'}] ${it.title_ko}: ${String(it.text_ko || '').slice(0, 160)}`));
    });
  }

  if (molded.length) {
    L.push('', '5. 사출 성형 조건 (가정)');
    molded.forEach((b) => {
      const sil = silicone(b.material);
      const post = sil === 'LSR' ? ' · 후가공: 후경화·게이트 정리' : sil === 'HTV' ? ' · 후가공: 디플래싱(버 제거)·후경화' : '';
      L.push(`- ${b.display_name || b.part_name}: 캐비티 ${b.cavity_count || '미정'} · 사이클 ${b.cycle_time_sec ? `${num(b.cycle_time_sec, 0)}초` : '미정'} · 기계 ${MACHINE[b.machine_class] || '미정'}${sil ? ` · 실리콘 ${sil}` : ''}${post}`);
    });
  }

  const open = [];
  if (!bom.length) open.push('BOM 이 없습니다 — 도면 분석에서 이 카드로 저장해 주세요');
  if (!molds.length) open.push('금형 사전 검토가 없습니다 — 금형 사전 검토에서 이 카드로 저장해 주세요');
  const unconfirmed = molded.filter((b) => !b.material_confirmed);
  if (unconfirmed.length) open.push(`재질 미확정 ${unconfirmed.length}개: ${unconfirmed.map((b) => b.display_name || b.part_name).slice(0, 8).join(', ')}`);
  const noCav = molded.filter((b) => !b.cavity_count || !b.cycle_time_sec);
  if (noCav.length) open.push(`캐비티·사이클 미정 ${noCav.length}개 — 금형 업체와 확정 필요`);
  const hi = molds.filter((m) => (m.high_count || 0) > 0);
  if (hi.length) open.push(`금형 '높음' 항목이 있는 부품: ${hi.map((m) => m.part_name).join(', ')} — 설계 수정 또는 금형 구조 협의 필요`);
  if (summary.bom?.sets > 1) open.push(`이 카드에 BOM 이 ${summary.bom.sets}벌 있습니다. 최신 BOM 기준으로 작성했습니다`);
  L.push('', '6. 주의 · 미확정 사항');
  if (open.length) open.forEach((o) => L.push(`- ${o}`));
  else L.push('- 없음');
  L.push('', '7. 협의 요청', '- 위 가정(재질·캐비티·표면 처리)과 주의 항목을 확인하시고 의견을 남겨 주세요.');
  return L.join('\n');
}

/** 고객에게 보내는 형태 — 공개본·의견만 */
export function clientReport(r) {
  if (!r?.published || !r.published_text) return null;
  return {
    version: r.published_version || 1,
    text: r.published_text,
    at: r.published_at || '',
    comments: (r.comments || []).map((c) => ({ id: c.id, text: c.text, by: c.by, role: c.role, version: c.version, at: c.at, resolved: !!c.resolved, reply: c.reply || '' })),
  };
}