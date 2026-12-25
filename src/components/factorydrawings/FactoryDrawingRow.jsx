import React, { useState } from 'react';
import { Download, Eye, FileBox, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { errorText } from '@/lib/prototypeApi';
import { isCad2d } from '@/components/cad2d/CadPreview';
import { downloadDrawing } from '@/components/factorydrawings/factoryDrawingsApi';

export default function FactoryDrawingRow({ row, canDelete, onOpen, onDelete, deleting }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try { await downloadDrawing(row.id); } catch (e) { toast({ title: '내려받지 못했습니다', description: errorText(e), variant: 'destructive' }); }
    setBusy(false);
  };
  return (
    <li className="flex flex-wrap items-center gap-3 py-3">
      <FileBox className="size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="break-all text-body font-medium">{row.name}</p>
        <p className="text-caption text-muted-foreground">
          {[row.note, row.uploaded_by_name, row.created_date?.slice(0, 10), `${Math.ceil((row.size || 0) / 1024).toLocaleString()} KB`].filter(Boolean).join(' · ')}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => onOpen(row)}><Eye className="size-4" />{isCad2d(row.name) ? '열람' : '열기'}</Button>
      <Button variant="outline" size="sm" onClick={download} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}다운로드</Button>
      {canDelete && (
        <Button variant="ghost" size="sm" onClick={() => onDelete(row)} disabled={deleting} aria-label="삭제"><Trash2 className="size-4 text-destructive" /></Button>
      )}
    </li>
  );
}