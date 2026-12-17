import React from 'react';
import { Droppable, Draggable } from '@hello-pangea/dnd';
import { GripVertical } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NO_PLAN, processStageKey } from '@/lib/processBoard';
import ProcessCard from '@/components/processboard/ProcessCard';

export default function ProcessStageColumn({ column, factoryName, onOpen, active, saving }) {
  const { key, label, items } = column;
  const unavailable = active && !active.milestones.some((m) => processStageKey(m) === key && m.status !== 'skipped' && (m.seq < active.current.seq || m.status !== 'done'));
  return (
    <Droppable droppableId={key} isDropDisabled={saving || key === NO_PLAN || !!unavailable}>
      {(drop, snapshot) => (
        <div ref={drop.innerRef} {...drop.droppableProps} className={cn('w-64 shrink-0 rounded-lg p-2', key === NO_PLAN ? 'bg-warning/10' : 'bg-muted/60', snapshot.isDraggingOver && 'bg-primary/10 ring-1 ring-inset ring-primary/40')}>
          <div className="flex items-center justify-between px-1 pb-2">
            <span className="text-label font-semibold truncate">{label}</span>
            <span className="text-micro text-muted-foreground">{items.length}</span>
          </div>
          <div className="space-y-2 min-h-[48px]">
            {items.map((item, index) => (
              <Draggable key={item.card.id} draggableId={item.card.id} index={index} isDragDisabled={saving || !item.current || !item.milestones.some((m) => m.id !== item.current.id && processStageKey(m) !== key && m.status !== 'skipped' && (m.seq < item.current.seq || m.status !== 'done'))}>
                {(drag) => (
                  <div ref={drag.innerRef} {...drag.draggableProps} className="relative">
                    <ProcessCard item={item} factoryName={factoryName} onOpen={onOpen} hasHandle={!!drag.dragHandleProps} />
                    {drag.dragHandleProps && (
                      <span {...drag.dragHandleProps} title="끌어서 단계 변경" aria-label={`${item.card.title} 단계 이동`} className="absolute right-1.5 top-1.5 flex h-8 w-7 cursor-grab items-center justify-center rounded text-muted-foreground hover:bg-muted focus-visible:ring-1 focus-visible:ring-ring active:cursor-grabbing">
                        <GripVertical className="h-4 w-4" />
                      </span>
                    )}
                  </div>
                )}
              </Draggable>
            ))}
            {drop.placeholder}
            {!items.length && !snapshot.isDraggingOver && <p className="text-micro text-muted-foreground text-center py-3">없음</p>}
          </div>
        </div>
      )}
    </Droppable>
  );
}