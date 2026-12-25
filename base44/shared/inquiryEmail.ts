import { emailLayout, p, facts, esc, steps, heading, strong } from './emailLayout.ts';

// 문의자 접수 확인 메일 (한·영·중) — 공통 메일 틀
export function inquiryReceivedEmail(lang: string, d: { company: string; typeLabel: string; categories: string[]; quantity: string; attachments: number; quoteCheck?: boolean; inspection?: boolean; homeName?: string; guideTitle?: string }) {
  const L = lang === 'en' || lang === 'zh' ? lang : 'ko';
  const t = {
    ko: { kind: '문의 접수', eyebrow: '접수 완료', title: '제조 문의가 접수되었습니다', pre: '영업일 기준 1일 안에 담당자가 회신드립니다',
      lead: `안녕하세요. 보내 주신 문의를 잘 받았습니다.<br>영업일 기준 ${strong('1일 안에')} 담당자가 회신드리며, AEGIS Cloud 계정 안내도 함께 보내드립니다.`,
      rows: [['회사명', d.company], ['문의 유형', d.typeLabel], ['품목', d.categories.join(', ') || '-'], ['수량', d.quantity || '-'], ['첨부', `${d.attachments}개`]],
      next: '이렇게 진행됩니다', steps: [['담당자 검토와 회신', '사양을 확인하고 필요한 추가 정보를 여쭤봅니다'], ['광둥성 공장 확인', '맞는 공장을 찾아 가능 여부와 견적을 받습니다'], ['견적·일정 안내', 'AEGIS Cloud에서 견적과 진행 상황을 함께 봅니다']],
      foot: '이 메일은 문의 접수 확인용 자동 메일입니다. 추가로 전할 내용이 있으면 담당자 회신 메일에 답장해 주세요.' },
    en: { kind: 'Request received', eyebrow: 'Received', title: 'We received your manufacturing request', pre: 'Our team will reply within one business day',
      lead: `Hello, thank you for your request.<br>Our team will reply ${strong('within one business day')} with next steps and your AEGIS Cloud account details.`,
      rows: [['Company', d.company], ['Type', d.typeLabel], ['Category', d.categories.join(', ') || '-'], ['Quantity', d.quantity || '-'], ['Files', String(d.attachments)]],
      next: 'What happens next', steps: [['Review and reply', 'We check your specs and ask for anything missing'], ['Factory check in Guangdong', 'We find suitable factories and get feasibility and quotes'], ['Quote and schedule', 'Follow quotes and progress together in AEGIS Cloud']],
      foot: 'This is an automated confirmation. To add details, reply to the email from our team.' },
    zh: { kind: '询价已收到', eyebrow: '已受理', title: '已收到您的制造询价', pre: '我们将在一个工作日内回复',
      lead: `您好，我们已收到您的询价。<br>我们将在${strong('一个工作日内')}回复后续步骤及 AEGIS Cloud 账号信息。`,
      rows: [['公司', d.company], ['询价类型', d.typeLabel], ['品类', d.categories.join(', ') || '-'], ['数量', d.quantity || '-'], ['附件', `${d.attachments}个`]],
      next: '接下来的流程', steps: [['负责人审核与回复', '确认规格并询问需要补充的信息'], ['广东工厂确认', '寻找合适的工厂，确认可行性并获取报价'], ['报价与日程', '在 AEGIS Cloud 中一起查看报价和进度']],
      foot: '本邮件为询价确认自动邮件。如需补充信息，请回复负责人的邮件。' },
  }[L];
  // 견적 검증 신청은 공장을 찾는 일이 아니라 받은 견적서를 검토하는 일이라 안내를 바꾼다 (신청 화면이 한국어뿐이다)
  if (d.quoteCheck) Object.assign(t, {
    kind: '견적 검증', title: '견적 검증 신청을 받았습니다',
    lead: `안녕하세요. 보내 주신 견적서를 잘 받았습니다.<br>영업일 기준 ${strong('1일 안에')} 검토할 수 있는지와 일정을 알려 드립니다. 신청만으로는 비용이 청구되지 않습니다.`,
    rows: [['회사명', d.company], ['신청 내용', d.typeLabel], ['첨부', `${d.attachments}개`]],
    steps: [['확인 연락', '검토할 수 있는지와 일정, 더 필요한 자료를 알려 드립니다'], ['견적서 검토', '진행하기로 하시면 원가 구성, 빠진 사양, 납기를 검토합니다'], ['의견서 전달', '검토 의견서와 협상 포인트를 보내 드립니다']],
    foot: '이 메일은 신청 접수 확인용 자동 메일입니다. 추가로 전할 내용이 있으면 담당자 회신 메일에 답장해 주세요.',
  });
  // 공장 실사·검수 문의는 고객이 거래하는 공장에 가는 일이다
  if (d.inspection) Object.assign(t, {
    title: '실사·검수 문의를 받았습니다',
    lead: `안녕하세요. 보내 주신 문의를 잘 받았습니다.<br>영업일 기준 ${strong('1일 안에')} 가능한 일정과 범위를 알려 드립니다. 문의만으로는 비용이 청구되지 않습니다.`,
    rows: [['회사명', d.company], ['문의 내용', d.typeLabel], ['수량', d.quantity || '-'], ['첨부', `${d.attachments}개`]],
    steps: [['범위와 일정 확인', '공장 위치와 수량을 보고 무엇을 몇 개 검사할지 정합니다'], ['현장 방문', '중국 동관 지사 직원이 공장에서 확인하고 사진으로 남깁니다'], ['보고서 전달', '한국어 보고서를 보내 드립니다']],
  });
  // 홈 첫 문의: 회사명·품목을 묻지 않았으니 이름과 첨부만 되짚고, 더 보낼 자료를 이 메일에 답장으로 받는다
  if (d.homeName) Object.assign(t, {
    lead: {
      ko: `안녕하세요. 보내 주신 문의를 잘 받았습니다.<br>영업일 기준 ${strong('1일 안에')} 담당자가 이 이메일 주소로 회신드립니다.`,
      en: `Hello, thank you for your request.<br>Our team will reply to this address ${strong('within one business day')}.`,
      zh: `您好，我们已收到您的询价。<br>我们将在${strong('一个工作日内')}回复到此邮箱。`,
    }[L],
    rows: { ko: [['이름', d.homeName], ['첨부', `${d.attachments}개`]], en: [['Name', d.homeName], ['Files', String(d.attachments)]], zh: [['姓名', d.homeName], ['附件', `${d.attachments}个`]] }[L],
  });
  // 제조 가이드 문의 버튼으로 들어온 경우: 어떤 글을 보고 문의했는지 감사 인사에 넣는다
  const g = d.guideTitle ? esc(d.guideTitle) : '';
  const guideLine = !g ? '' : p({
    ko: `‘${g}’ 가이드를 읽고 문의해 주셔서 감사합니다. 글에서 다룬 내용을 바탕으로 담당자가 직접 연락드리겠습니다.`,
    en: `Thank you for reaching out after reading our guide “${g}”. A team member will contact you directly, building on what the guide covers.`,
    zh: `感谢您阅读《${g}》指南后与我们联系。负责人将根据指南内容直接与您联系。`,
  }[L]);
  return emailLayout({ lang: L, kind: t.kind, eyebrow: t.eyebrow, title: t.title, preheader: t.pre, footNote: t.foot,
    body: guideLine + p(t.lead) + facts(t.rows.map(([k, v]) => [k, esc(v)] as [string, string])) + heading(t.next) + steps(t.steps as [string, string][]) });
}