import React from 'react';
import { AlertTriangle, Copy, KeyRound, MailCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { signInviteText } from '@/lib/signInvite';

// 공장 서명 링크와 비밀번호는 만들 때 한 번만 보인다 (서버에는 해시만 남음). 잃어버리면 전자서명 칸의 '공장 링크 다시 만들기'
export default function FactorySignLinkDialog({ invite, onClose }) {
  if (!invite?.factory) return null;
  const text = signInviteText(invite), f = invite.factory;
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast({ title: '복사했습니다. 위챗으로 공장에 보내세요' }); } catch { toast({ title: '복사하지 못했습니다. 아래 글을 직접 선택해 복사해 주세요', variant: 'destructive' }); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[96vh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-1.5 text-title"><KeyRound className="h-4 w-4 text-primary" />공장에 보낼 서명 링크</DialogTitle>
          <DialogDescription className="text-label">이 창을 닫으면 비밀번호를 다시 볼 수 없습니다. 지금 복사해 위챗으로 보내세요.</DialogDescription>
        </DialogHeader>
        <p className={`flex items-start gap-1.5 rounded-lg p-2.5 text-label ${f.mailed ? 'bg-primary/5' : 'bg-warning/10 text-warning-text'}`}>
          {f.mailed ? <MailCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          {f.mailed ? `${f.email} 주소로 링크를 보냈습니다. 메일에는 비밀번호를 넣지 않았으니 위챗으로 알려 주세요.` : `${f.email} 주소로 메일을 보내지 못했습니다. 아래 안내문을 위챗으로 보내세요.`}
        </p>
        <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 rounded-lg bg-muted/50 p-3 text-label">
          <span className="text-muted-foreground">비밀번호</span><span className="font-mono text-title font-semibold tracking-[0.3em]">{f.pin}</span>
          <span className="text-muted-foreground">링크</span><span className="break-all font-mono text-caption">{f.url}</span>
        </div>
        <Textarea readOnly rows={9} className="text-caption" value={text} aria-label="위챗 안내문" />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>닫기</Button>
          <Button className="gap-1" onClick={copy}><Copy className="h-4 w-4" />안내문 복사</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
