// 금형 검토 결과 → MoldReview 저장 레코드 (한 부품 저장·여러 부품 일괄 저장 공용)
export function moldReviewRecord({ result, report, settings, partName, fileName, extra }) {
  const s = result.summary, c = report.calc;
  return {
    source_file_name: fileName || '',
    part_name: partName || '',
    material: report.material.name,
    engine_version: result.version,
    pull_direction: result.pull.label,
    settings: {
      draft_min_deg: settings.draftMin,
      texture_depth_mm: settings.textureDepth,
      cavities: c.cavities,
      cosmetic: result.options.cosmetic,
      sink_ratio: result.options.sinkRatio,
      pull: result.options.pull,
    },
    summary: {
      size_mm: s.size.map((v) => Math.round(v * 10) / 10),
      volume_cm3: Math.round(s.volume) / 1000,
      weight_g: Math.round(c.weight * 10) / 10,
      nominal_wall_mm: Math.round(s.nominal * 100) / 100,
      projected_area_cm2: Math.round(c.projectedCm2 * 10) / 10,
      tonnage: Math.round(c.tonnage),
      machine_ton: c.machine,
      undercut_count: result.undercuts.length,
      slide_count: result.undercuts.filter((u) => u.type === 'slide').length,
      lifter_count: result.undercuts.filter((u) => u.type === 'lifter').length,
      parting_length_mm: Math.round(result.parting.length),
      gate_plan: report.plan?.id || '',
      flow_ratio: report.plan ? Math.round(report.plan.lt) : 0,
      weld_count: report.plan ? report.plan.weldGroups.length : 0,
    },
    issues: report.items.map((it) => ({
      key: it.id, level: it.level, title_ko: it.title.ko, text_ko: it.text.ko, title_zh: it.title.zh, text_zh: it.text.zh,
    })),
    high_count: report.counts.hi,
    caution_count: report.counts.mid,
    spec_ko: report.spec.ko,
    spec_zh: report.spec.zh,
    ...extra,
  };
}