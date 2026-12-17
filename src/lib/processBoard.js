import { todayStr, daysBetween } from '@/lib/milestones';

export const NO_PLAN = '__no_plan__';
export const NO_FACTORY = '공장 미지정';
export const processStageKey = (m) => m.key || `legacy:${m.label}`;

// 카드의 현재 단계 = 순서상 완료·건너뜀이 아닌 첫 단계
export function currentStep(milestones) {
  return [...milestones].sort((a, b) => a.seq - b.seq).find((m) => m.status !== 'done' && m.status !== 'skipped') || null;
}

// 남은 일수 (음수면 지남)
export const daysLeft = (date) => (date ? daysBetween(todayStr(), date) : null);

// 공장별 보드: 각 공장 카드들의 마일스톤 단계를 순서대로 합쳐 열로 만든다
export function buildFactoryBoards(cards, milestones) {
  const byCard = new Map();
  milestones.forEach((m) => {
    if (!byCard.has(m.card_id)) byCard.set(m.card_id, []);
    byCard.get(m.card_id).push(m);
  });

  const factories = new Map();
  cards.forEach((card) => {
    const name = card.factory_name?.trim() || NO_FACTORY;
    if (!factories.has(name)) factories.set(name, []);
    const list = byCard.get(card.id) || [];
    factories.get(name).push({ card, milestones: list, current: currentStep(list) });
  });

  return [...factories.entries()]
    .map(([name, items]) => {
      const stages = new Map();
      items.forEach(({ milestones: list }) => list.forEach((m) => {
        const key = processStageKey(m);
        const s = stages.get(key) || { key, label: m.label, seqSum: 0, n: 0 };
        s.seqSum += m.seq; s.n += 1;
        stages.set(key, s);
      }));
      const columns = [...stages.values()].sort((a, b) => a.seqSum / a.n - b.seqSum / b.n).map(({ key, label }) => ({ key, label, items: [] }));
      const noPlan = { key: NO_PLAN, label: '일정 미수립', items: [] };
      items.forEach((it) => {
        const col = it.current ? columns.find((c) => c.key === processStageKey(it.current)) : null;
        (col || noPlan).items.push(it);
      });
      columns.forEach((c) => c.items.sort((a, b) => (a.current?.planned_date || '9').localeCompare(b.current?.planned_date || '9')));
      const all = noPlan.items.length ? [noPlan, ...columns] : columns;
      const overdue = items.filter((it) => (daysLeft(it.current?.planned_date) ?? 0) < 0).length;
      return { name, count: items.length, overdue, columns: all };
    })
    .sort((a, b) => (a.name === NO_FACTORY) - (b.name === NO_FACTORY) || b.count - a.count || a.name.localeCompare(b.name));
}