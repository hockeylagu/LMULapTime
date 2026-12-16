import React, { useRef } from 'react';
import type { CornerSubView } from './CornerPanelHeader.js';

export function useCornerReturn(selectedCornerNumber: number | null, cornerSubView: CornerSubView) {
  const pane = useRef<HTMLDivElement>(null);
  const origin = useRef<{ row: string; top: number; view: CornerSubView } | null>(null);
  React.useLayoutEffect(() => {
    const saved = origin.current;
    if (selectedCornerNumber != null || !saved || !pane.current) return;
    origin.current = null;
    if (saved.view !== cornerSubView) return;
    const row = pane.current.querySelector<HTMLElement>(`[data-row="${saved.row}"]`);
    const scroll = row?.closest('.overflow-y-auto');
    if (scroll) scroll.scrollTop = saved.top;
    row?.focus({ preventScroll: true });
  }, [selectedCornerNumber, cornerSubView]);
  const rememberRow = (event: React.MouseEvent<HTMLDivElement>) => {
    const row = (event.target as Element).closest<HTMLElement>('[data-row]');
    if (row?.dataset.row) origin.current = {
      row: row.dataset.row, top: row.closest('.overflow-y-auto')?.scrollTop ?? 0, view: cornerSubView,
    };
  };
  return { pane, rememberRow };
}
