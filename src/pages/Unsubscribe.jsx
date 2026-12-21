import React, { useEffect, useState } from 'react';
import { Loader2, MailX } from 'lucide-react';
import { Button } from '@/components/ui/button';

// 메일 수신거부 (/unsubscribe#token=...) — 로그인 없이 열리고, 링크의 토큰으로 바로 처리한다
const isPreview = () => window.self !== window.top || /^preview(-sandbox)?--/.test(window.location.hostname);

export default function Unsubscribe() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
  const legacyEmail = new URLSearchParams(window.location.search).get('email') || '';
  const preview = !token && isPreview();
  const [state, setState] = useState(token ? 'loading' : preview ? 'done' : 'invalid');

  const send = async () => {
    setState('loading');
    const res = await fetch('/api/app-emails/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    }).catch(() => null);
    setState(res?.ok ? 'done' : res?.status === 400 ? 'invalid' : 'error');
  };

  useEffect(() => { if (token) send(); }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 text-center shadow-sm">
        <MailX className="mx-auto h-8 w-8 text-muted-foreground" />
        {preview && <span className="inline-block rounded-full bg-muted px-2 py-0.5 text-micro text-muted-foreground">Preview</span>}
        {state === 'loading' && <p className="flex items-center justify-center gap-2 text-body text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />처리 중…</p>}
        {state === 'done' && (
          <>
            <h1 className="text-title font-bold">수신거부되었습니다</h1>
            <p className="text-body text-muted-foreground">더 이상 AEGIS Trade 의 마케팅 메일을 보내지 않습니다. 영수증·비밀번호 재설정 같은 안내 메일은 계속 받습니다.</p>
            <p className="text-caption text-muted-foreground">You're unsubscribed. Transactional emails (receipts, password resets) will still arrive.</p>
          </>
        )}
        {state === 'invalid' && (
          <>
            <h1 className="text-title font-bold">링크가 올바르지 않습니다</h1>
            {legacyEmail && <p className="text-body font-medium break-all">{legacyEmail}</p>}
            <p className="text-body text-muted-foreground">받으신 메일 하단의 수신거부 링크를 다시 눌러 주세요. 링크가 없으면 그 메일에 ‘수신거부’라고 회신해 주시면 처리해 드립니다.</p>
          </>
        )}
        {state === 'error' && (
          <>
            <p className="text-body text-muted-foreground">처리하지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
            <Button className="w-full" onClick={send}>다시 시도</Button>
          </>
        )}
      </div>
    </main>
  );
}