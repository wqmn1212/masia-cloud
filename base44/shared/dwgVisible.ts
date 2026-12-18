// DWG 미리보기에서 AutoCAD 화면에 보이지 않는 요소를 빼고 그린다.
// 그대로 두면 꺼진 레이어의 속성 정의, 숨은 점, 내용 없는 블록 같은 요소가 실제 도면과 멀리 떨어져 있을 때
// 화면 범위가 그쪽으로 잡혀 도면이 점처럼 작게 보인다 (예: AutoCAD Mechanical 도면 셋아트 대.dwg).

const BLANK_MTEXT_CODE = /\\[A-Za-z][^;\\]*;|\\[A-Za-z]|[{}]/g;

const blankText = (e: any) => typeof e.text === 'string' && !/\S/.test(e.text.replace(BLANK_MTEXT_CODE, ''));

export function visibleDrawing(drawing: any) {
  const hiddenLayers = new Set((drawing.layers || []).filter((l: any) => l.on === false || l.frozen).map((l: any) => l.name));
  const blocks = drawing.blocks || {};
  const drawable = new Map<string, boolean>();
  let hidden = 0;

  // 블록 안의 0 레이어 요소는 삽입한 쪽 레이어를 따르므로 블록 안에서는 0 레이어로 거르지 않는다
  const shown = (e: any, inBlock: boolean): boolean => {
    if (e.invisible) return false;
    if (e.layer && hiddenLayers.has(e.layer) && !(inBlock && e.layer === '0')) return false;
    if (e.type === 'point') return false;
    if ((e.type === 'text' || e.type === 'mtext') && blankText(e)) return false;
    if (e.type === 'insert' && !hasDrawable(e.blockName, 0)) return false;
    return true;
  };
  function hasDrawable(name: string, depth: number): boolean {
    if (drawable.has(name)) return drawable.get(name)!;
    if (depth > 8) return true;
    drawable.set(name, false);
    const ok = (blocks[name]?.entities || []).some((e: any) => shown(e, true) && (e.type !== 'insert' || hasDrawable(e.blockName, depth + 1)));
    drawable.set(name, ok);
    return ok;
  }

  const keep = (list: any[], inBlock: boolean) => list.filter(e => {
    const ok = shown(e, inBlock);
    if (!ok && !inBlock) hidden++;
    return ok;
  });
  const nextBlocks: Record<string, any> = {};
  for (const [name, block] of Object.entries<any>(blocks)) nextBlocks[name] = { ...block, entities: keep(block.entities || [], true) };
  const entities = keep(drawing.entities || [], false);
  return { drawing: { ...drawing, blocks: nextBlocks, entities }, hidden };
}
