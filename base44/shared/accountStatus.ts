// 계정 사용 중지·재개.
// 직원(service·sub)은 화면에서 데이터를 직접 읽고 쓰고, 데이터 접근 규칙은 account_tier 로만 판단한다.
// 그래서 is_active=false 만으로는 데이터 접근이 막히지 않는다 → 사용 중지 때 역할을 'disabled' 로 바꾸고
// 원래 역할은 disabled_tier 에 둔다. 다시 켜면 되돌린다.
// 고객사(client)는 서버 함수로만 데이터를 받고 함수마다 is_active 를 보므로 역할은 그대로 둔다.
// (두 필드 모두 User.jsonc 에서 잠겨 있어 본인이 바꿀 수 없다)
export const STAFF_TIERS = ['service', 'sub'];

// 사용 중지된 계정이면 원래 역할을 돌려준다
export const tierOf = (u: any): string => (u?.account_tier === 'disabled' ? String(u?.disabled_tier || '') : String(u?.account_tier || ''));

export function activePatch(u: any, active: boolean): Record<string, unknown> {
  if (active) {
    if (u?.account_tier === 'disabled' && u?.disabled_tier) return { is_active: true, account_tier: u.disabled_tier, disabled_tier: '' };
    return { is_active: true };
  }
  if (STAFF_TIERS.includes(u?.account_tier)) return { is_active: false, account_tier: 'disabled', disabled_tier: u.account_tier };
  return { is_active: false };
}

// 관리 화면 목록용: 사용 중지 계정도 원래 역할로 보이게 (켜기 버튼이 그대로 동작)
export const withTier = (u: any) => ({ ...u, account_tier: tierOf(u) });

// tenant 안에서 tier 계정 + 그 tier 였다가 사용 중지된 계정
export async function usersOfTier(svc: any, query: Record<string, unknown>, tier: string) {
  const [on, off] = await Promise.all([
    svc.entities.User.filter({ ...query, account_tier: tier }),
    STAFF_TIERS.includes(tier) ? svc.entities.User.filter({ ...query, account_tier: 'disabled', disabled_tier: tier }) : Promise.resolve([]),
  ]);
  return [...on, ...off].map(withTier);
}
