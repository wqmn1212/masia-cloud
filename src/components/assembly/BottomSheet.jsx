import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

// 휴대폰에서 아래로 올라오는 창 (부품함, 부품 목록, 부품 정보). 바깥을 누르거나 닫기를 누르면 내려간다
export default function BottomSheet({ title, note, tall, onClose, children }) {
  return (
    <Dialog.Root open onOpenChange={(v) => { if (!v) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content aria-describedby={undefined} onOpenAutoFocus={(e) => e.preventDefault()} className={`touch-roomy touch-form fixed inset-x-0 bottom-0 z-50 flex flex-col overflow-hidden rounded-t-2xl border-t bg-card text-foreground shadow-lg outline-none ${tall ? 'h-[80%]' : 'max-h-[80%]'}`}>
          <div className="flex shrink-0 items-center gap-2 border-b py-1 pl-4 pr-1">
            <Dialog.Title className="min-w-0 flex-1 truncate text-label font-semibold">{title}{note ? <span className="ml-2 text-caption font-normal text-muted-foreground">{note}</span> : null}</Dialog.Title>
            <Dialog.Close className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg active:bg-secondary" aria-label="닫기"><X className="h-5 w-5" /></Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
