// 홈 구역의 순서. 번호는 이 순서에서 나오므로, 구역을 옮길 때는 여기와 Landing.jsx 의 순서를 함께 바꾼다
export const HOME_SECTIONS = [
  ['category', 'PRODUCTS'],
  ['fit', 'WHO IT IS FOR'],
  ['capabilities', 'CAPABILITIES'],
  ['process', 'PROCESS'],
  ['cloud-features', 'AEGIS CLOUD'],
  ['value', 'WHY IT COSTS LESS'],
  ['brand', 'KOREA + CHINA TEAM'],
  ['shipping', 'LOGISTICS'],
  ['trust', 'SECURITY & CONTRACT'],
  ['team', 'PLANS & PRICING'],
  ['sketch', 'TRY IT'],
  ['contact', 'GET STARTED'],
];

export const homeEyebrow = (id) => {
  const i = HOME_SECTIONS.findIndex(([key]) => key === id);
  return `${String(i + 1).padStart(2, '0')} — ${HOME_SECTIONS[i][1]}`;
};

// 품목 '전체' 탭에 먼저 보여 줄 여섯 가지. 나머지는 카테고리 탭과 /portfolio 에 그대로 있다
const PICKS = ['injection-moulding', 'sheet-metal-welding-press', 'small-electronics', 'cosmetic-containers', 'character-goods-plush', 'food-packaging-machinery'];
export function homePicks(items, count = PICKS.length) {
  const picked = PICKS.map((slug) => items.find((p) => p.slug === slug)).filter(Boolean);
  // 고른 품목이 없으면(이름이 바뀌었거나 서버에서 못 읽었을 때) 카테고리마다 하나씩 채운다
  const seen = new Set(picked.map((p) => p.cat));
  for (const p of items) if (!seen.has(p.cat)) { seen.add(p.cat); picked.push(p); }
  for (const p of items) if (!picked.includes(p)) picked.push(p);
  return picked.slice(0, count);
}
