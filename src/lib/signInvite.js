// 공장에 보내는 전자서명 안내문 (위챗에 붙여 넣는 중국어). 계약 금액이나 고객 연락처는 넣지 않는다
const cnDate = (iso) => (iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10) : '');

export const signInviteText = ({ factory, document_title, document_no, due_at }) => [
  `${factory.name ? `${factory.name}，` : ''}您好。请通过以下链接签署合同：`,
  `【文件】${document_title}`,
  ...(document_no ? [`【编号】${document_no}`] : []),
  `1. 打开链接：${factory.url}`,
  `2. 输入密码：${factory.pin}`,
  `3. 阅读全文，用发送到 ${factory.email} 的验证码确认身份，然后上传公章图片或手写签名。`,
  ...(due_at ? [`请在 ${cnDate(due_at)} 前完成。`] : []),
  '如需修改内容，请在页面中点击“申请修改”。请勿将链接和密码转发给无关人员。',
].join('\n');
