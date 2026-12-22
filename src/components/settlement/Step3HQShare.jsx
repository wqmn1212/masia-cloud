import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Crown, Plus } from 'lucide-react';
import { MONTHLY_FEE_RMB, isReceived, sharePercentOf, splitLedger } from '@/lib/settlementRule';

export default function Step3HQShare({ data, onChange, totalMarginRmb }) {
  const percent = sharePercentOf(data);
  const { hq: hqShare, branch } = splitLedger({ ...data, actual_margin_rmb: totalMarginRmb });

  const handleChange = (field, value) => {
    onChange({ ...data, [field]: value });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="w-6 h-6 rounded-full bg-primary text-primary-foreground text-caption font-bold flex items-center justify-center">3</span>
        <h3 className="font-semibold text-body">본사·지사 수익 배분</h3>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between items-center py-2 border-b border-border text-body">
          <span className="text-muted-foreground">수익</span>
          <span className="font-mono font-semibold">¥{totalMarginRmb.toLocaleString()}</span>
        </div>
        {!isReceived(data) && <p className="text-caption text-warning-text">상태가 '대기'이면 아직 수익에 넣지 않습니다. 선금을 받으면 상태를 '수금완료'로 바꾸세요.</p>}
        <div className="space-y-2 py-2 border-b border-border">
          <div className="flex items-center justify-between">
            <span className="text-body text-muted-foreground flex items-center gap-1.5">
              <Plus className="w-3 h-3 text-primary" /> 정산 조율 (본사 몫 ±)
            </span>
            <div className="flex items-center gap-1">
              <Input
                type="number"
                step="0.01"
                value={data.adjustment_rmb || ''}
                onChange={(e) => handleChange('adjustment_rmb', Number(e.target.value))}
                placeholder="0"
                className="w-32 h-7 text-caption font-mono text-right"
              />
              <span className="text-caption text-muted-foreground">RMB</span>
            </div>
          </div>
          <div>
            <Input
              value={data.adjustment_note || ''}
              onChange={(e) => handleChange('adjustment_note', e.target.value)}
              placeholder="예: 지난달 이월 금액 조율"
              className="h-7 text-caption"
            />
          </div>
        </div>

        <div className="flex justify-between items-center py-2 border-b border-border text-body">
          <span className="text-muted-foreground">지사 몫</span>
          <span className={`font-mono font-semibold ${branch >= 0 ? '' : 'text-destructive'}`}>
            ¥{branch.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      <div className="p-4 rounded-xl bg-primary text-primary-foreground">
        <div className="flex items-center gap-2 mb-2">
          <Crown className="w-5 h-5" />
          <span className="text-body font-bold">본사 몫 ({percent}%)</span>
        </div>
        <p className={`text-3xl font-extrabold font-mono ${hqShare < 0 ? 'text-destructive' : ''}`}>
          ¥{hqShare.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
        <p className="text-caption text-primary-foreground/60 mt-1">= 수익 × {percent}% ± 조율. 월 고정비 ¥{MONTHLY_FEE_RMB.toLocaleString()}은 건별로 빼지 않고 본사가 지사에 매달 따로 지급합니다.</p>
      </div>

      <div>
        <Label className="text-caption text-muted-foreground">정산 전달일</Label>
        <Input
          type="date"
          value={data.payout_date || ''}
          onChange={(e) => handleChange('payout_date', e.target.value)}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-caption text-muted-foreground">비고 #1</Label>
          <Textarea
            value={data.note_1 || ''}
            onChange={(e) => handleChange('note_1', e.target.value)}
            rows={2}
            className="text-caption resize-none"
            placeholder="정산 특이사항"
          />
        </div>
        <div>
          <Label className="text-caption text-muted-foreground">비고 #2 (이월)</Label>
          <Textarea
            value={data.note_2 || ''}
            onChange={(e) => handleChange('note_2', e.target.value)}
            rows={2}
            className="text-caption resize-none"
            placeholder="이월 정산 내용"
          />
        </div>
      </div>
    </div>
  );
}