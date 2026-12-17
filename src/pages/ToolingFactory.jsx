import React, { useEffect, useState } from 'react';
import { Factory, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ToolingForm from '@/components/prototype/tooling/ToolingForm';
import { factoryCall } from '@/components/prototype/tooling/toolingApi';

// 공장 금형 제작 증빙 제출 — 로그인 없이 링크(token)와 PIN 으로 연다. 공장 담당자를 위해 한국어·중국어를 함께 쓴다.
const STAGE = { BUILD: '금형 가공 / 模具加工', TRIAL: '시사출·수정 / 试模·修模', DFM: '준비 중 / 准备中', QUOTES: '준비 중 / 准备中', APPROVAL: '준비 중 / 准备中', ORDER: '준비 중 / 准备中', HANDOFF: '양산 인계 / 量产移交', DONE: '완료 / 已完成' };
const errText = (e) => e?.response?.data?.error || e?.message || '처리하지 못했습니다 / 处理失败';
const store = { get: (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 저장 못 해도 동작 */ } } };

export default function ToolingFactory() {
  const token = window.location.pathname.replace(/^\/tooling-factory\//, '').split(/[/?#]/)[0];
  const [phase, setPhase] = useState('loading'); // loading · pin · ready · gone
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [run, setRun] = useState(null);
  const [busy, setBusy] = useState(false);

  const open = async (p) => {
    setBusy(true); setError('');
    try {
      const data = await factoryCall({ token, pin: p, action: 'get' });
      setRun(data.run); setPhase('ready'); store.set(`tf:${token}`, p);
    } catch (e) {
      const status = e?.response?.status;
      if (status === 404 || status === 410) { setPhase('gone'); setError(errText(e)); } else { setPhase('pin'); setError(errText(e)); store.set(`tf:${token}`, ''); }
    }
    setBusy(false);
  };

  useEffect(() => {
    const saved = store.get(`tf:${token}`);
    if (saved) { setPin(saved); open(saved); return; }
    factoryCall({ token }).then(() => setPhase('pin')).catch((e) => { setPhase('gone'); setError(errText(e)); });
  }, [token]);

  const send = async (action, data) => {
    try { setRun((await factoryCall({ ...data, token, pin, action, revision: run.revision })).run); }
    catch (e) { if (e?.response?.status === 409) await open(pin); throw e; }
  };
  const trial = run?.stage === 'TRIAL';

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-5 sm:p-10">
      <header className="space-y-2">
        <Factory className="text-primary" />
        <h1 className="text-2xl font-bold">공장 제작 증빙 제출 / 模具制作资料提交</h1>
        <p className="text-body text-muted-foreground">AEGIS 담당자가 보낸 링크와 PIN 으로만 열립니다 / 仅可通过 AEGIS 负责人发送的链接和验证码打开。</p>
      </header>
      {phase === 'loading' && <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />불러오는 중 / 加载中…</p>}
      {phase === 'gone' && <p role="alert" className="text-destructive">{error || '링크를 찾을 수 없습니다 / 找不到此链接'}</p>}
      {phase === 'pin' && (
        <form className="space-y-3 rounded-xl border bg-card p-5" onSubmit={(e) => { e.preventDefault(); open(pin); }}>
          <label className="block text-label font-medium">PIN 6자리 / 6位验证码
            <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} className="mt-1 max-w-[200px] tracking-widest" />
          </label>
          {error && <p role="alert" className="text-label text-destructive">{error}</p>}
          <Button disabled={busy || pin.length !== 6}>{busy ? '확인 중 / 验证中…' : '열기 / 打开'}</Button>
        </form>
      )}
      {phase === 'ready' && run && (
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-title font-bold">{run.project_title} · {STAGE[run.stage] || run.stage}</h2>
            <Button variant="outline" disabled={busy} onClick={() => open(pin)}>상태 새로고침 / 刷新</Button>
          </div>
          {run.schedule?.[run.stage] && <p className="text-label">예정일 / 预计日期 {run.schedule[run.stage].due}</p>}
          {run.feedback.map((e, i) => <p key={i} className="whitespace-pre-wrap rounded-lg bg-muted p-3 text-label">{e.decision === 'revise' ? '수정 요청 / 需要修改' : '승인 / 已通过'} · {e.note}</p>)}
          {run.pending
            ? <p role="status">증빙 제출 완료 · 담당자가 검토 중입니다 / 已提交，负责人审核中。</p>
            : ['BUILD', 'TRIAL'].includes(run.stage)
              ? <ToolingForm key={`${run.stage}-${run.revision}`} action="submit" title={trial ? '시사출·검사 결과 제출 / 提交试模·检验结果' : '가공 진행 증빙 제출 / 提交加工进度资料'} send={send}
                  fields={[['note', trial ? '시사출 회차·진행 내용 / 试模次数·进展' : '가공 결과·완료 일자 / 加工结果·完成日期', 'memo'], ...(trial ? [['sample', '실물 샘플 번호 / 样品编号'], ['test', '측정값·시험 조건·판정 / 测量值·测试条件·判定', 'memo']] : [])]}
                  file={trial ? '샘플 사진·검사 성적서 (25MB 이하, 여러 개면 zip) / 样品照片·检验报告（25MB以内，多个文件请压缩）' : '가공 사진 또는 제작 보고서 (25MB 이하) / 加工照片或制作报告（25MB以内）'} />
              : <p className="text-label text-muted-foreground">현재 단계에는 제출할 항목이 없습니다 / 当前阶段无需提交。</p>}
        </section>
      )}
    </main>
  );
}
