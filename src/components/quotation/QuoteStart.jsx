import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ExternalLink, FileText, PencilLine, Search, X } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useLanguage } from '@/lib/LanguageContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import DropZone from '@/components/ui/drop-zone';
import QuotationTab from '@/components/taskcard/QuotationTab';
import RiskAlertPopup from './RiskAlertPopup';

const ACCEPT = '.xlsx,.xls,.docx,.pdf,.jpg,.jpeg,.png,.webp';

/**
 * 견적 넣기 한 곳: 파일을 올리거나 직접 입력 → 업무 카드 고르기 → 카드의 견적 편집기.
 * 견적 관리의 '신규 견적', 견적 업로드 화면, 업무 카드의 견적 탭이 모두 같은 편집기를 쓴다.
 */
export default function QuoteStart({ user }) {
  const { lang, content } = useLanguage();
  const L = (ko, zh) => (lang === 'zh' ? zh : ko);
  const [file, setFile] = useState(null);
  const [card, setCard] = useState(null);
  const [search, setSearch] = useState('');
  const [riskOpen, setRiskOpen] = useState(false);

  const { data: cards = [], isLoading } = useQuery({ queryKey: ['quote-start-cards'], queryFn: () => base44.entities.TaskCard.list('-updated_date', 500) });
  const { data: qcLogs = [] } = useQuery({ queryKey: ['qc-logs'], queryFn: () => base44.entities.QCKnowledgeLog.list() });
  const alerts = card?.target_machine_category ? qcLogs.filter((log) => log.target_category === card.target_machine_category) : [];

  const found = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    const text = (c) => [c.title, c.title_kr, c.title_cn, c.client_name, c.factory_name].filter(Boolean).join(' ').toLowerCase();
    return cards.filter((c) => (words.length ? words.every((w) => text(c).includes(w)) : c.status !== 'DONE'));
  }, [cards, search]);

  const pick = (c) => {
    setCard(c);
    setRiskOpen(!!c.target_machine_category && qcLogs.some((log) => log.target_category === c.target_machine_category));
  };

  if (card) return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <Button type="button" variant="ghost" size="sm" onClick={() => setCard(null)}><ChevronLeft className="h-4 w-4" />{L('카드 다시 고르기', '重新选择卡片')}</Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-body font-semibold">{content(card, 'title')}</p>
          <p className="truncate text-caption text-muted-foreground">{[card.client_name, card.factory_name].filter(Boolean).join(' · ') || L('고객사 미지정', '未指定客户')}</p>
        </div>
        <Link to={`/task-board?card=${card.id}&tab=quote`} className="inline-flex items-center gap-1 text-caption text-primary hover:underline">{L('업무 카드에서 보기', '在任务卡中查看')}<ExternalLink className="h-3 w-3" /></Link>
      </div>
      <QuotationTab key={card.id} card={card} user={user} autoOpen initialFile={file} />
      <RiskAlertPopup alerts={alerts} open={riskOpen} onClose={() => setRiskOpen(false)} />
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="text-body font-semibold">1. {L('공장 견적서 파일 (없으면 건너뛰기)', '工厂报价单文件（没有可跳过）')}</h2>
        {file ? (
          <div className="flex items-center gap-3 rounded-xl border bg-muted/30 p-4">
            <FileText className="h-5 w-5 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate text-body">{file.name}</span>
            <Button type="button" variant="ghost" size="sm" aria-label={L('파일 빼기', '移除文件')} onClick={() => setFile(null)}><X className="h-4 w-4" /></Button>
          </div>
        ) : (
          <DropZone onFile={async (f) => setFile(f)} accept={ACCEPT} label={L('엑셀·워드·PDF·사진을 끌어 놓거나 눌러서 고르세요', '拖入或点击选择 Excel·Word·PDF·图片')} />
        )}
        <p className="text-caption text-muted-foreground">{L('카드를 고르면 AI가 파일을 읽어 편집기에 채웁니다. 저장하기 전에 내용을 확인할 수 있습니다.', '选择卡片后，AI 会读取文件并填入编辑器，保存前可以核对内容。')}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-body font-semibold">2. {L('어느 업무 카드의 견적인가요?', '这是哪张任务卡的报价？')}</h2>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" placeholder={L('카드 이름·고객사·공장으로 찾기', '按卡片名称·客户·工厂查找')} aria-label={L('업무 카드 찾기', '查找任务卡')} />
        </div>
        <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border">
          {isLoading && <li className="p-6 text-center text-body text-muted-foreground">{L('불러오는 중…', '加载中…')}</li>}
          {!isLoading && found.length === 0 && <li className="p-6 text-center text-body text-muted-foreground">{L('맞는 카드가 없습니다', '没有匹配的卡片')}</li>}
          {found.slice(0, 50).map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => pick(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium">{content(c, 'title')}</span>
                  <span className="block truncate text-caption text-muted-foreground">{[c.client_name, c.factory_name].filter(Boolean).join(' · ') || L('고객사 미지정', '未指定客户')}</span>
                </span>
                <PencilLine className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
        <p className="text-caption text-muted-foreground">
          {found.length > 50 ? L(`${found.length}개 중 50개만 보입니다. 이름으로 찾아 주세요. `, `共 ${found.length} 张，仅显示 50 张，请搜索。`) : ''}
          {L('카드가 없으면 ', '没有卡片？')}<Link to="/task-board" className="text-primary hover:underline">{L('소싱 보드에서 새 카드를 만드세요', '请在看板新建任务卡')}</Link>
        </p>
      </section>
    </div>
  );
}
