// 상단 통합 검색: 화면 이름 · 업무 카드 · 고객사 · 공장 · 시제품. 계산만 하는 순수 함수.
// 화면은 그 사람 메뉴에 보이는 것만 나온다 (권한 판단은 staffMenu · menuPermissions 그대로). 검산: npm run check:global-search
import { canAccessPath } from '@/lib/menuPermissions';
import { staffMenuFor } from '@/lib/staffMenu';
import { translations } from '@/lib/translations';

// 화면마다 흔히 부르는 다른 이름과 예전 이름. 메뉴에 새 화면을 넣으면 여기에도 한 줄 넣는다
export const SCREEN_WORDS = {
  '/my-work': '내 업무 할일 투두 오늘 요약 마감 我的工作 待办 todo today', '/dashboard': '현황 운영 지표 달력 일정 首页 dashboard',
  '/admin-inbox': '승인 입금 확인 결재 책임자 审批 inbox', '/task-board': '업무 카드 칸반 소싱 taskcard 卡片 kanban', '/process-board': '생산 공정 진행 工序',
  '/groups': '묶음 프로젝트 项目', '/assistant': 'AI 챗봇 질문 비서 정산서 助手 chat', '/leads': '고객 문의 리드 접수 inquiry lead', '/sales': '영업 crm 팔로업 销售',
  '/outreach': '메일 콜드메일 발송 email 邮件', '/clients': '고객 거래처 바이어 회사 client', '/quotations': '견적서 단가 报价单 quote', '/agent-quotes': '공장 견적서 올리기 上传',
  '/contracts': '계약서 서명 전자서명 签名 contract', '/agreements': '월 계약 구독 요금 月度', '/marketing': '홍보 광고 게시 sns 검색 알림 색인 네이버 빙 indexnow 宣传 搜索', '/marketing-performance': '광고 성과 통계 효과',
  '/portfolio-admin': '포트폴리오 사례 실적 案例', '/prototypes': '시제품 샘플 개발 펌웨어 견본 통합 설계실 조립 부품 겹침 样机 装配 prototype step assembly', '/quick-cad': '캐드 cad 3d 모델링 3면도 도면 그리기 채팅 치수 图纸 step',
  '/bom-extractor': 'bom 부품표 step 스텝 분석 物料', '/mold-review': '금형 사출 구배 살두께 모의 사출 mold 模具', '/circuit-lab': '회로도 시뮬레이션 전원 circuit 电路',
  '/pcb-studio': 'pcb 기판 거버 아트웍 gerber', '/design-archive': '설계 도면 보관 자료실 归档', '/cad-2d': 'dwg dxf 2d 도면함 캐드 图纸', '/artcraft': '이미지 영상 일러스트 포토샵 프리미어 디자인 편집 设计',
  '/timeline': '생산 일정 간트 납기 gantt 排期', '/factories': '공장 업체 제조사 factory 供应商', '/factory-drawings': '공장 도면 보관 2d dwg dxf 工厂图纸', '/china-holidays': '연휴 춘절 국경절 휴일 春节', '/serials': '시리얼 제품 번호 qr serial',
  '/as-requests': 'as 수리 고장 售后', '/knowledge': '지식 불량 사례 노하우 知识', '/settlement': '정산 수익 배분 고정비 수수료 결제 结算', '/accounting': '회계 매출 지출 세금 장부 会计',
  '/financial-report': '재무 손익 보고서 财务', '/logistics-rates': '물류 운임 배송비 관세 运费', '/file-center': '파일 문서 자료 첨부 文件', '/decisions': '결정 회의 기록 决策',
  '/requirements': '요구사항 트래커 규격 需求', '/team': '팀원 초대 직원 역할 成员', '/user-permissions': '권한 접근 权限', '/master-admin': '마스터 관리 백업 오류 管理',
  '/user-guide': '가이드 사용법 도움말 매뉴얼 서비스 사용 가이드 업무 순서 帮助 服务使用指南 流程 guide',
};

export const norm = (v) => String(v ?? '').normalize('NFC').toLowerCase().replace(/[\s·\-_/()[\],.]+/g, '');
const words = (q) => String(q ?? '').trim().split(/\s+/).map(norm).filter(Boolean);
/** 이름이 똑같으면 4, 이름이 그 말로 시작하면 3, 이름에 있으면 2, 딸린 말에만 있으면 1, 없으면 0. 낱말은 모두 맞아야 한다 */
export function score(q, name, extra = '') {
  const w = words(q); const full = norm(q); const n = norm(name); const e = norm(extra);
  if (!w.length) return 0;
  if (n === full) return 4;
  if (n.startsWith(full)) return 3;
  if (n.includes(full)) return 2;
  return w.every((x) => n.includes(x) || e.includes(x)) ? (w.every((x) => n.includes(x)) ? 2 : 1) : 0;
}
const closed = (x) => Number(['DONE', 'CANCELLED'].includes(x.status));
const rank = (list, q, name, extra, limit) => list
  .map((x, i) => ({ x, i, s: Math.max(...[].concat(name(x)).map((nm) => score(q, nm, extra(x)))) }))
  .filter((r) => r.s > 0).sort((a, b) => closed(a.x) - closed(b.x) || b.s - a.s || a.i - b.i).slice(0, limit).map((r) => r.x);

/** 그 사람이 메뉴에서 열 수 있는 화면 목록 */
export function screensFor(user) {
  return staffMenuFor(user).flatMap((g) => g.items.flatMap((m) => m.tabs.map((x) => ({
    path: x.path, labelKey: x.labelKey, menuKey: m.labelKey, single: m.tabs.length === 1,
    names: ['ko', 'zh'].flatMap((l) => [translations[l]?.[x.labelKey]]).filter(Boolean),
    words: [...['ko', 'zh'].flatMap((l) => [translations[l]?.[m.labelKey]]), SCREEN_WORDS[x.path] || ''].filter(Boolean).join(' '),
  }))));
}
export const RECORDS = { cards: '/task-board', clients: '/clients', factories: '/factories', protos: '/prototypes' };
/** 자료 종류마다 그 화면을 열 수 있는 사람에게만 찾아 준다 */
export const recordKinds = (user) => (['master', 'service', 'sub'].includes(user?.account_tier) ? Object.keys(RECORDS).filter((k) => canAccessPath(user, RECORDS[k])) : []);
export const LIMIT = 6;

export function searchAll({ q, user, data = {} }) {
  const screens = screensFor(user);
  if (!words(q).length) return { screens: [], cards: [], clients: [], factories: [], protos: [], total: 0 };
  const can = new Set(recordKinds(user));
  const pick = (k, name, extra) => (can.has(k) ? rank(data[k] || [], q, name, extra, LIMIT) : []);
  const out = {
    screens: rank(screens, q, (s) => s.names, (s) => s.words, LIMIT),
    cards: pick('cards', (c) => [c.title, c.title_cn || ''], (c) => [c.title, c.title_cn, c.client_name, c.factory_name, c.owner_name].filter(Boolean).join(' ')),
    clients: pick('clients', (c) => c.company_name, (c) => c.contact_person || ''),
    factories: pick('factories', (c) => c.company_name, (c) => c.contact_person || ''),
    protos: pick('protos', (p) => p.title, (p) => p.owner_name || ''),
  };
  return { ...out, total: Object.values(out).reduce((n, l) => n + l.length, 0) };
}
export const linkOf = { cards: (c) => `/task-board?card=${c.id}`, clients: (c) => `/clients/${c.id}/dashboard`, factories: (c) => `/factories/${c.id}/dashboard`, protos: (p) => `/prototypes/${p.id}`, screens: (s) => s.path };