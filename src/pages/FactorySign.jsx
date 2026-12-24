import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Download, Loader2, Lock, MailCheck, PenLine, ShieldCheck } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import PdfViewer from '@/components/signature/PdfViewer';
import SignaturePad, { typedSignaturePng } from '@/components/signature/SignaturePad';

// 공장 계약서 서명 화면 (/s/<토큰>) — 로그인 없이 휴대폰에서 연다. 중국어가 기본이고 한국어로 바꿀 수 있다.
// 링크 + 비밀번호로 열고, 이메일 인증번호로 본인을 확인한 뒤 회사 도장(公章) 이미지나 서명을 넣는다.
const T = {
  zh: {
    title: '电子合同签署', pinTitle: '请输入密码', pinHint: '6位密码由艾吉斯负责人发给您', open: '打开合同', notFound: '找不到此链接，请联系艾吉斯负责人。', gone: '此链接已失效，请联系艾吉斯负责人。', retry: '重试', failed: '处理失败，请稍后重试', loadFail: '加载失败，请检查网络后重试',
    due: '签署期限', party: { AEGIS: '艾吉斯', CLIENT: '客户', FACTORY: '制造方' }, status: { SENT: '已发出', SEALED: '已盖章发出', SIGNED: '已签署', PENDING: '待签署' },
    steps: ['阅读合同', '确认身份', '签署'], scroll: '请阅读至合同末尾后继续', next: '下一步：确认身份', decline: '申请修改', declineTitle: '请写明需要修改的内容', declinePh: '例：第5条的交货期请改为45天', cancel: '取消', declineSend: '提交修改申请', declined: '修改申请已提交，修改后的合同将重新发给您。',
    otpTitle: '用电子邮箱确认身份', otpDesc: (e) => `将向 ${e} 发送6位验证码。`, otpSend: '获取验证码', otpAgain: '重新获取验证码', otpSent: (e) => `验证码已发送至 ${e}，10分钟内有效。如未收到，请查看垃圾邮件。`, otpPh: '6位验证码', confirm: '确认', otpNote: '错误5次将锁定30分钟。艾吉斯员工不会向您索取验证码。', back: '返回查看合同',
    name: '签署人姓名', job: '职务', jobPh: '例：法定代表人、总经理', company: '公司名称（与营业执照一致）', methods: { SEAL: '公章图片', DRAW: '手写签名', TYPE: '输入姓名' }, sealHint: '上传公司公章图片（PNG / JPG）', sealNote: '请使用在白纸上盖章后拍摄的清晰照片。', draw: '请在此处签名', clear: '清除', typeHint: '输入姓名后将作为签名使用', verified: '身份已确认，请在15分钟内完成签署', sign: '确认签署', needSign: '请添加签名或公章', imgBad: '仅支持 PNG 或 JPG 图片',
    done: '签署完成', doneAll: '合同已由各方签署完成，请下载并保存完成文件。', doneWait: '您已签署。其他方签署完成后，我们会发邮件通知您，届时可用同一链接下载完成文件。', completed: '合同已签署完成', download: '下载完成文件', end: '合同末尾', page: '页', lang: '한국어', time: '中国时间',
  },
  ko: {
    title: '전자계약 서명', pinTitle: '비밀번호를 넣어 주세요', pinHint: '비밀번호 6자리는 이지스 담당자가 보내 드립니다', open: '계약서 열기', notFound: '링크를 찾을 수 없습니다. 이지스 담당자에게 문의하세요.', gone: '더 이상 쓸 수 없는 링크입니다. 이지스 담당자에게 문의하세요.', retry: '다시 시도', failed: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요', loadFail: '불러오지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요',
    due: '서명 기한', party: { AEGIS: '이지스', CLIENT: '고객', FACTORY: '제조사' }, status: { SENT: '보냄', SEALED: '직인 찍어 보냄', SIGNED: '서명함', PENDING: '서명 전' },
    steps: ['계약서 확인', '본인 확인', '서명'], scroll: '계약서를 끝까지 내리면 다음으로 넘어갑니다', next: '다음: 본인 확인', decline: '수정 요청', declineTitle: '고칠 내용을 적어 주세요', declinePh: '예: 제5조 납기를 45일로 바꿔 주세요', cancel: '취소', declineSend: '수정 요청 보내기', declined: '수정 요청을 보냈습니다. 고친 계약서를 다시 보내 드립니다.',
    otpTitle: '이메일로 본인 확인', otpDesc: (e) => `${e} 주소로 인증번호 6자리를 보냅니다.`, otpSend: '인증번호 받기', otpAgain: '인증번호 다시 받기', otpSent: (e) => `${e} 주소로 보냈습니다. 10분 동안 유효합니다. 없으면 스팸함을 확인하세요.`, otpPh: '인증번호 6자리', confirm: '확인', otpNote: '5번 틀리면 30분 동안 잠깁니다. 이지스 직원은 인증번호를 묻지 않습니다.', back: '계약서 다시 보기',
    name: '서명자 이름', job: '직책', jobPh: '예: 법정대표자, 총경리', company: '회사명 (영업집조와 같게)', methods: { SEAL: '회사 도장 이미지', DRAW: '직접 그리기', TYPE: '이름 입력' }, sealHint: '회사 도장(公章) 이미지 올리기 (PNG·JPG)', sealNote: '흰 종이에 찍은 도장을 또렷하게 찍은 사진을 써 주세요.', draw: '여기에 서명해 주세요', clear: '지우기', typeHint: '이름을 입력하면 서명으로 쓰입니다', verified: '본인 확인 완료 · 15분 안에 서명해 주세요', sign: '서명 완료', needSign: '서명이나 도장을 넣어 주세요', imgBad: 'PNG 또는 JPG 이미지만 올릴 수 있습니다',
    done: '서명을 마쳤습니다', doneAll: '모든 당사자가 서명했습니다. 완료본을 내려받아 보관하세요.', doneWait: '다른 당사자가 모두 서명하면 메일로 알려 드립니다. 같은 링크에서 완료본을 받을 수 있습니다.', completed: '체결된 계약', download: '완료본 내려받기', end: '계약서 끝', page: '쪽', lang: '中文', time: '중국 시각',
  },
};
const cnDate = (iso) => (iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 10) : '');
const cnTime = (iso) => (iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : '');
const errOf = (e) => ({ status: e?.response?.status || e?.status || 0, data: e?.response?.data || e?.data || {}, message: e?.message || '' });
const store = { get: (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 저장이 막혀도 동작 */ } } };

// 도장 사진은 휴대폰 원본이 크다: 화면에서 900px 로 줄여 600KB 안에 맞춘다
async function shrinkSeal(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    for (const max of [900, 640, 420]) {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const png = c.toDataURL('image/png');
      if (png.length < 780000) return png;
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}

export default function FactorySign() {
  const token = window.location.pathname.replace(/^\/s\//, '').split(/[/?#]/)[0];
  const [lang, setLang] = useState('zh');
  const t = T[lang];
  const [phase, setPhase] = useState('loading'); // loading · pin · ready · notFound · gone · error
  const [closedText, setClosedText] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [data, setData] = useState(null);
  const [step, setStep] = useState(0);
  const [readEnd, setReadEnd] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [f, setF] = useState({ name: '', title: '', company: '' });
  const [method, setMethod] = useState('SEAL');
  const [drawn, setDrawn] = useState(false);
  const [seal, setSeal] = useState('');
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState(null);
  const pad = useRef(null);
  const r = data?.request;

  const call = async (body) => (await base44.functions.invoke('factorySignature', { token, ...body })).data;
  const act = (action, payload = {}) => call({ pin: store.get(`fs:${token}`) || pin, action, ...payload });
  const fail = (e) => {
    const { status, data: d, message } = errOf(e);
    if (status === 404) setPhase('notFound');
    else if (status === 410) { setPhase('gone'); setClosedText(d.error || ''); }
    else return d.error || (status ? '' : message && !/network/i.test(message) ? message : '') || t.failed;
    return '';
  };
  const run = async (label, fn) => {
    setBusy(label); setError('');
    try { await fn(); } catch (e) { setError(fail(e)); } finally { setBusy(''); }
  };

  const openWith = async (p) => {
    setBusy('open'); setError('');
    try {
      const d = await call({ pin: p });
      store.set(`fs:${token}`, p);
      setData(d);
      const q = d.request;
      setReadEnd(!!q.read_to_end);
      setStep(q.otp?.verified ? 2 : q.read_to_end ? 1 : 0);
      setF({ name: q.my.name, title: '', company: q.my.company });
      setPhase('ready');
    } catch (e) {
      const msg = fail(e);
      if (msg) { store.set(`fs:${token}`, ''); setPhase('pin'); setError(msg); }
    } finally { setBusy(''); }
  };
  const start = async () => {
    setPhase('loading'); setError('');
    const saved = store.get(`fs:${token}`);
    if (saved) return openWith(saved);
    try { await call({}); setPhase('pin'); } catch (e) { if (fail(e)) setPhase('error'); }
  };
  useEffect(() => { document.title = 'AEGIS · 电子合同签署'; start(); }, [token]);

  const onReachEnd = () => { setReadEnd(true); if (r && !r.block && !r.read_to_end) act('read_to_end').catch(() => {}); };
  const sendOtp = () => run('otp', async () => { const d = await act('send_otp'); setSentTo(d.email_masked); });
  const verify = () => run('verify', async () => { await act('verify_otp', { code }); setStep(2); });
  const decline = () => run('decline', async () => { await act('decline', { reason }); setPhase('gone'); setClosedText(t.declined); });
  const sign = () => run('sign', async () => {
    const png = method === 'DRAW' ? pad.current?.toPng() : method === 'TYPE' ? typedSignaturePng(f.name.trim()) : seal;
    if (!png) throw new Error(t.needSign);
    setDone(await act('sign', { version: r.version, original_sha256: r.original_sha256, name: f.name, title: f.title, company: f.company, method, signature_png: png, consent, consent_text: r.consent_text }));
    window.scrollTo(0, 0);
  });
  const download = () => run('download', async () => { const d = await act('download'); window.location.assign(d.url); });
  const pickSeal = async (file) => {
    if (!file) return;
    setError('');
    if (!/^image\/(png|jpeg)$/.test(file.type)) { setError(t.imgBad); return; }
    const png = await shrinkSeal(file).catch(() => null);
    if (png) setSeal(png); else setError(t.imgBad);
  };
  const canSign = consent && f.name.trim() && f.company.trim() && (method === 'DRAW' ? drawn : method === 'SEAL' ? !!seal : true);
  const viewer = (props) => <PdfViewer url={data.file_url} endLabel={t.end} pageUnit={t.page} errorText={t.loadFail} {...props} />;
  const spin = (k) => busy === k && <Loader2 className="mr-1 h-4 w-4 animate-spin" />;
  const alert = error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-label text-destructive">{error}</p>;

  const content = () => {
    if (done || r.status === 'COMPLETED') {
      const complete = done ? done.completed : true;
      return (
        <>
          <div className="space-y-3 rounded-xl border bg-background p-6 text-center">
            {complete ? <CheckCircle2 className="mx-auto h-11 w-11 text-primary" /> : <Clock className="mx-auto h-11 w-11 text-primary" />}
            <p className="text-title font-semibold">{done ? t.done : t.completed}</p>
            <p className="text-body text-muted-foreground">{complete ? t.doneAll : t.doneWait}</p>
            {complete && <Button className="h-11 gap-1.5" disabled={busy === 'download'} onClick={download}>{spin('download') || <Download className="h-4 w-4" />}{t.download}</Button>}
            {alert}
          </div>
          {!done && viewer({ className: 'h-[70vh]' })}
        </>
      );
    }
    if (r.block) {
      return (
        <>
          <p className="flex items-start gap-2 rounded-xl border bg-background p-4 text-body"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />{r.block === 'ALREADY_SIGNED' ? t.doneWait : lang === 'zh' ? r.block_text : t.gone}</p>
          {r.block === 'ALREADY_SIGNED' && viewer({ className: 'h-[70vh]' })}
        </>
      );
    }
    return (
      <>
        <ol className="flex gap-1">
          {t.steps.map((label, i) => <li key={label} aria-current={i === step ? 'step' : undefined} className={`flex flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-label ${i === step ? 'bg-primary text-primary-foreground' : i < step ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}><span className="font-semibold">{i + 1}</span>{label}</li>)}
        </ol>
        {step === 0 && (
          <>
            {viewer({ onReachEnd, className: 'h-[62vh]' })}
            {declining ? (
              <div className="space-y-2 rounded-xl border bg-background p-3">
                <p className="text-body font-medium">{t.declineTitle}</p>
                <Textarea rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t.declinePh} />
                <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDeclining(false)}>{t.cancel}</Button><Button variant="outline" disabled={busy === 'decline' || reason.trim().length < 2} onClick={decline}>{spin('decline')}{t.declineSend}</Button></div>
              </div>
            ) : (
              <div className="space-y-2">
                {!readEnd && <p className="text-center text-label text-muted-foreground">{t.scroll}</p>}
                <div className="flex gap-2"><Button variant="outline" className="h-11" onClick={() => setDeclining(true)}>{t.decline}</Button><Button className="h-11 flex-1" disabled={!readEnd} onClick={() => setStep(1)}>{t.next}</Button></div>
              </div>
            )}
            {alert}
          </>
        )}
        {step === 1 && (
          <div className="space-y-3 rounded-xl border bg-background p-5">
            <div className="text-center"><MailCheck className="mx-auto h-9 w-9 text-primary" /><p className="mt-2 font-semibold">{t.otpTitle}</p><p className="mt-1 text-body text-muted-foreground">{sentTo ? t.otpSent(sentTo) : t.otpDesc(r.my.email_masked)}</p></div>
            <Button variant="outline" className="h-11 w-full" disabled={busy === 'otp'} onClick={sendOtp}>{spin('otp')}{sentTo || r.otp?.sent_at ? t.otpAgain : t.otpSend}</Button>
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder={t.otpPh} aria-label={t.otpPh} className="h-11 text-center text-title tracking-[0.3em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
            <Button className="h-11 w-full" disabled={code.length !== 6 || busy === 'verify'} onClick={verify}>{spin('verify')}{t.confirm}</Button>
            {alert}
            <p className="text-center text-caption text-muted-foreground">{t.otpNote}</p>
            <Button variant="ghost" className="w-full text-label" onClick={() => setStep(0)}>{t.back}</Button>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-3 rounded-xl border bg-background p-4">
            <label className="block space-y-1 text-label"><span className="text-muted-foreground">{t.company}</span><Input className="h-11" value={f.company} maxLength={80} onChange={(e) => setF({ ...f, company: e.target.value })} /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1 text-label"><span className="text-muted-foreground">{t.name}</span><Input className="h-11" value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
              <label className="space-y-1 text-label"><span className="text-muted-foreground">{t.job}</span><Input className="h-11" value={f.title} maxLength={40} placeholder={t.jobPh} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
            </div>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {Object.entries(t.methods).map(([k, label]) => <button key={k} type="button" aria-pressed={method === k} onClick={() => setMethod(k)} className={`flex-1 rounded-md px-2 py-2 text-label font-medium ${method === k ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}>{label}</button>)}
            </div>
            {method === 'SEAL' && (
              <div className="space-y-1">
                <label className="flex h-40 cursor-pointer items-center justify-center rounded-lg border-2 border-dashed bg-white px-3 text-center">
                  {seal ? <img src={seal} alt={t.methods.SEAL} className="max-h-36 object-contain" /> : <span className="text-body text-muted-foreground">{t.sealHint}</span>}
                  <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { pickSeal(e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                <p className="text-caption text-muted-foreground">{t.sealNote}</p>
              </div>
            )}
            {method === 'DRAW' && <SignaturePad ref={pad} onChange={setDrawn} hint={t.draw} clearLabel={t.clear} />}
            {method === 'TYPE' && <div className="flex h-36 items-center justify-center rounded-lg border-2 border-dashed bg-white text-4xl font-bold text-foreground">{f.name.trim() || <span className="text-body font-normal text-muted-foreground">{t.typeHint}</span>}</div>}
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-body"><Checkbox className="mt-1" checked={consent} onCheckedChange={(v) => setConsent(v === true)} /><span lang="zh">{r.consent_text}</span></label>
            {alert}
            <Button className="h-12 w-full gap-1.5" disabled={!canSign || busy === 'sign'} onClick={sign}>{spin('sign') || <PenLine className="h-4 w-4" />}{t.sign}</Button>
            <p className="flex items-center justify-center gap-1 text-caption text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" />{t.verified}</p>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="min-h-screen bg-muted/30" lang={lang === 'zh' ? 'zh-CN' : 'ko'}>
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b bg-background px-4 py-3">
        <span className="text-body font-bold text-primary">AEGIS</span>
        <span className="flex-1 text-label text-muted-foreground">{t.title}</span>
        <button type="button" className="rounded-full border px-2.5 py-1 text-caption" onClick={() => setLang(lang === 'zh' ? 'ko' : 'zh')}>{t.lang}</button>
      </header>
      <main className="mx-auto max-w-2xl space-y-3 px-4 py-4">
        {phase === 'loading' && <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
        {['notFound', 'gone', 'error'].includes(phase) && (
          <div className="flex flex-col items-center gap-3 rounded-xl border bg-background p-6 text-center">
            <AlertTriangle className="h-8 w-8 text-warning-text" /><p className="text-body">{phase === 'gone' ? closedText || t.gone : phase === 'error' ? t.loadFail : t.notFound}</p>
            {phase === 'error' && <Button variant="outline" onClick={start}>{t.retry}</Button>}
          </div>
        )}
        {phase === 'pin' && (
          <form className="space-y-3 rounded-xl border bg-background p-5" onSubmit={(e) => { e.preventDefault(); if (/^\d{6}$/.test(pin)) openWith(pin); }}>
            <div className="flex items-center gap-2 text-body font-semibold"><Lock className="h-4 w-4 text-primary" />{t.pinTitle}</div>
            <Input inputMode="numeric" autoComplete="off" maxLength={6} autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} className="h-12 text-center font-mono text-2xl tracking-[0.5em]" aria-label={t.pinTitle} />
            <p className="text-caption text-muted-foreground">{t.pinHint}</p>
            {alert}
            <Button type="submit" className="h-11 w-full" disabled={busy === 'open' || pin.length !== 6}>{spin('open')}{t.open}</Button>
          </form>
        )}
        {phase === 'ready' && r && (
          <>
            <section className="space-y-2 rounded-xl border bg-background p-4">
              <h1 className="text-title font-semibold">{r.document_title}</h1>
              <p className="text-caption text-muted-foreground">{r.document_no}{r.version > 1 ? ` · v${r.version}` : ''} · {t.due} {cnDate(r.due_at)}</p>
              <ul className="divide-y rounded-lg border">
                {r.parties.map((p) => (
                  <li key={p.party} className="flex items-center gap-2 px-3 py-2 text-label">
                    <span className="w-12 shrink-0 text-muted-foreground">{t.party[p.party]}</span><span className="min-w-0 flex-1 break-words font-medium">{p.company}</span>
                    <span className={`shrink-0 ${p.status === 'PENDING' && !(done && p.party === 'FACTORY') ? 'text-muted-foreground' : 'font-medium text-primary'}`}>{done && p.party === 'FACTORY' ? t.status.SIGNED : t.status[p.status]}</span>
                  </li>
                ))}
              </ul>
              {r.my.signed_at && <p className="text-caption text-muted-foreground">{t.status.SIGNED} {cnTime(r.my.signed_at)} ({t.time})</p>}
            </section>
            {content()}
          </>
        )}
      </main>
    </div>
  );
}
