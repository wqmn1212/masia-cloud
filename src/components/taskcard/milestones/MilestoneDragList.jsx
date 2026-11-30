import React from 'react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { GripVertical } from 'lucide-react';
import { endOf } from '@/lib/gantt';
import MilestoneRow from './MilestoneRow';

// 생산 계획 단계 목록: 끌어서 순서를 바꾸고, 시작일(= 직전 단계 종료일)을 바로 고친다.
export default function MilestoneDragList({ list, planStart, canManage, onReorder, onChange, ...rowProps }) {
  const onDragEnd = ({ source, destination }) => {
    if (!destination || destination.index === source.index) return;
    const ids = list.map((m) => m.id);
    const [moved] = ids.splice(source.index, 1);
    ids.splice(destination.index, 0, moved);
    onReorder(ids);
  };

  // 시작일: 직전(건너뛰지 않은) 단계의 종료일, 첫 단계는 계획 시작일
  let prev = planStart ? String(planStart).slice(0, 10) : '';
  let prevStep = null;
  const rows = list.map((m) => {
    const row = { m, start: prev, prevStep };
    if (m.status !== 'skipped') { if (endOf(m)) prev = endOf(m); prevStep = m; }
    return row;
  });

  return (
    <DragDropContext onDragEnd={onDragEnd}>
      <Droppable droppableId="milestones" isDropDisabled={!canManage}>
        {(drop) => (
          <div ref={drop.innerRef} {...drop.droppableProps} className="space-y-2">
            {rows.map(({ m, start, prevStep: p }, i) => (
              <Draggable key={m.id} draggableId={m.id} index={i} isDragDisabled={!canManage}>
                {(drag, snap) => (
                  <div ref={drag.innerRef} {...drag.draggableProps} className={`rounded-lg bg-card ${snap.isDragging ? 'shadow-lg ring-1 ring-primary/40' : ''}`}>
                    <MilestoneRow
                      {...rowProps}
                      m={m}
                      canManage={canManage}
                      onChange={onChange}
                      start={start}
                      onStartChange={p && p.status !== 'done' ? (d) => onChange(p, { planned_date: d }) : null}
                      dragHandle={canManage && (
                        <span {...drag.dragHandleProps} className="cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing" title="끌어서 순서 변경">
                          <GripVertical className="w-4 h-4" />
                        </span>
                      )}
                    />
                  </div>
                )}
              </Draggable>
            ))}
            {drop.placeholder}
          </div>
        )}
      </Droppable>
    </DragDropContext>
  );
}