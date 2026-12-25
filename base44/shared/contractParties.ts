// 계약 종류마다 이지스와 함께 서명하는 당사자. 화면(src/lib/esignContracts.js)과 서버(sendSignatureRequest)가 같은 규칙을 쓴다.
// 공장만 서명하는 계약(FACTORY_NDA · FACTORY)에는 공장 단가가 들어 있으므로 서명 요청에 고객사를 적지 않는다 → 고객 화면에 나오지 않는다.
export type Party = 'CLIENT' | 'FACTORY';
export const PARTY_LABEL: Record<string, string> = { CLIENT: '고객', FACTORY: '공장' };
const BY_TYPE: Record<string, Party[]> = {
  SUPPLY: ['CLIENT'], SERVICE: ['CLIENT'], NDA: ['CLIENT'], DEVELOPMENT: ['CLIENT'],
  FACTORY_NDA: ['FACTORY'], FACTORY: ['FACTORY'],
  TRIPARTITE: ['CLIENT', 'FACTORY'],
};
/** 변경 계약 양식의 '누구와 바꾸는 계약인지' 칸 */
export const AMEND_PARTIES: Record<string, Party[]> = { CLIENT: ['CLIENT'], FACTORY: ['FACTORY'], BOTH: ['CLIENT', 'FACTORY'] };
export const amendKey = (parties: Party[]) => (parties.length > 1 ? 'BOTH' : parties[0] || 'CLIENT');

/** 계약의 당사자. 변경 계약은 원래 계약의 당사자를 따르고, 원래 계약을 모르면 양식에서 고른 값을 쓴다 */
export function partiesOf(contract: any, original: any = null): Party[] {
  const type = contract?.contract_type || 'SUPPLY';
  if (type !== 'AMENDMENT') return BY_TYPE[type] || ['CLIENT'];
  if (original) return partiesOf(original);
  return AMEND_PARTIES[contract?.template_fields?.parties] || ['CLIENT'];
}
export const hasParty = (contract: any, party: Party, original: any = null) => partiesOf(contract, original).includes(party);

// 세 회사가 함께 보는 계약서에 남은 금액 줄 (위약금·보험 한도처럼 가격이 아닌 줄은 뺀다). 이지스–공장 단가가 고객에게 보이는 일을 막는다.
const MONEY = /(?:USD|CNY|RMB|KRW|US\$|[$¥￥₩])\s*[\d,]*\d|\d[\d,.]*\s*(?:USD|CNY|RMB|KRW|위안|달러|만원|원(?![가-힣])|元|美元|韩元)/;
const NOT_PRICE = /위약금|违约金|보험|保险|赔偿限额|배상 한도/;
export const moneyLines = (body: string) => String(body || '').split('\n').map((l) => l.trim()).filter((l) => MONEY.test(l) && !NOT_PRICE.test(l));
