import React, { useState } from 'react';
import { Loader2, MailX } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';

// 영업 메일 수신거부 (/optout?t=<토큰>) — 로그인 없이 버튼 한 번으로 처리
export default function OptOut() {
  const token = new URLSearchParams(window.location.search).get('t') || '';
  const [state, setState] = useState({ busy: false, done: false, error: '', email: '' });

  const submit = async () => {
    setState((s) => ({ ...s, busy: true, error: '' }));
    try {
      const { data } = await base44.functions.invoke('outreachOptOut', { token });
      setState({ busy: false, done: true, error: '', email: data.email || '' });
    } catch (e) {
      const status = e?.response?.status;
      setState((s) => ({ ...s, busy: false, error: status === 400 || status === 404 ? '링크가 올바르지 않거나 만료되었습니다.' : '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' }));
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <MailX className="mx-auto h-8 w-8 text-muted-foreground" />
        {!token ? (
          <p className="text-body text-muted-foreground">링크가 올바르지 않습니다. 받으신 메일의 수신거부 링크를 다시 눌러 주세요.</p>
        ) : state.done ? (
          <>
            <h1 className="text-title font-bold">수신거부되었습니다</h1>
            <p className="text-body text-muted-foreground">{state.email ? `${state.email} 주소로 ` : ''}더 이상 AEGIS 영업 메일을 보내지 않습니다.</p>
            <p className="text-caption text-muted-foreground">Unsubscribed. You will not receive further emails from us.</p>
          </>
        ) : (
          <>
            <h1 className="text-title font-bold">메일 수신을 거부하시겠습니까?</h1>
            <p className="text-body text-muted-foreground">아래 버튼을 누르면 이 주소로는 더 이상 영업 메일을 보내지 않습니다. 비용은 들지 않습니다.</p>
            <Button className="w-full" onClick={submit} disabled={state.busy}>
              {state.busy && <Loader2 className="h-4 w-4 animate-spin" />}수신거부 (Unsubscribe)
            </Button>
          </>
        )}
        {state.error && <p className="text-caption text-destructive">{state.error}</p>}
      </div>
    </main>
  );
}