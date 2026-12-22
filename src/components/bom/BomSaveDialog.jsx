import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import ProjectSelect from '@/components/prototype/ProjectSelect';

/** BOM 을 업무 카드(기존·새 카드)와 시제품에 저장. 둘 중 하나만 골라도 된다 */
export default function BomSaveDialog({ open, onOpenChange, onConfirm, isSaving, partCount }) {
  const [mode, setMode] = useState('existing');
  const [cardId, setCardId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [projectId, setProjectId] = useState('');

  const { data: cards = [], isLoading } = useQuery({
    queryKey: ['taskcards-for-bom'],
    queryFn: () => base44.entities.TaskCard.list('-created_date', 100),
    enabled: open,
  });

  const canSubmit = mode === 'none' ? !!projectId : mode === 'existing' ? !!cardId : newTitle.trim().length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[460px] w-[95vw]">
        <DialogHeader>
          <DialogTitle className="text-title">BOM 저장 · 업무 카드와 시제품 연결</DialogTitle>
        </DialogHeader>

        <p className="text-caption text-muted-foreground">{partCount}개 부품을 아래에 고른 업무 카드와 시제품에 저장합니다.</p>

        <RadioGroup value={mode} onValueChange={setMode} className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <RadioGroupItem value="existing" id="bom-existing" />
              <Label htmlFor="bom-existing" className="text-body">기존 카드에 추가</Label>
            </div>
            {mode === 'existing' && (
              <Select value={cardId} onValueChange={setCardId}>
                <SelectTrigger className="h-9 text-caption">
                  <SelectValue placeholder={isLoading ? '불러오는 중...' : '업무 카드 선택'} />
                </SelectTrigger>
                <SelectContent>
                  {cards.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}{c.client_name ? ` · ${c.client_name}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <RadioGroupItem value="new" id="bom-new" />
              <Label htmlFor="bom-new" className="text-body">새 카드 생성</Label>
            </div>
            {mode === 'new' && (
              <Input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="새 업무 카드 제목"
                className="h-9 text-caption"
              />
            )}
          </div>

          <div className="flex items-center gap-2">
            <RadioGroupItem value="none" id="bom-none" />
            <Label htmlFor="bom-none" className="text-body">카드 없이 시제품에만 저장</Label>
          </div>
        </RadioGroup>

        <div className="space-y-1.5 border-t pt-3">
          <Label className="text-caption">시제품 연결 {mode === 'none' ? '' : '(선택)'}</Label>
          <ProjectSelect value={projectId} onChange={setProjectId} empty={mode === 'none' ? '시제품을 고르세요' : '연결하지 않음'} />
          <p className="text-micro text-muted-foreground">STEP 원본과 부품표(엑셀)가 시제품 파일에 들어갑니다.</p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>취소</Button>
          <Button
            disabled={!canSubmit || isSaving}
            onClick={() => onConfirm({ projectId, ...(mode === 'existing' ? { cardId } : mode === 'new' ? { newTitle: newTitle.trim() } : {}) })}
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            저장
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}