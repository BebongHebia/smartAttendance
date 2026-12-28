import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, X } from 'lucide-react';

export function useBulkSelection(items: { id: number }[], allItems?: { id: number }[]) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());

  const pruningSource = allItems ?? items;
  const visibleIdSet = useMemo(() => new Set(pruningSource.map((item) => item.id)), [pruningSource]);

  // Drop stale IDs if records disappeared or fell outside the active filter
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<number>();
      prev.forEach((id) => {
        if (visibleIdSet.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [visibleIdSet]);

  const selectedCount = selectedIds.size;

  const isSelected = useCallback((id: number) => selectedIds.has(id), [selectedIds]);

  const toggleOne = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const isAllSelected = items.length > 0 && items.every((item) => selectedIds.has(item.id));
  const isSomeSelected = !isAllSelected && items.some((item) => selectedIds.has(item.id));

  const toggleAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (items.length === 0) return prev;
      const allChecked = items.every((item) => prev.has(item.id));
      const next = new Set(prev);
      if (allChecked) {
        items.forEach((item) => next.delete(item.id));
      } else {
        items.forEach((item) => next.add(item.id));
      }
      return next;
    });
  }, [items]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const getSelectedArray = useCallback(() => Array.from(selectedIds), [selectedIds]);

  const selectIds = useCallback((ids: number[]) => {
    setSelectedIds(new Set(ids));
  }, []);

  return {
    selectedIds,
    selectedCount,
    isSelected,
    toggleOne,
    isAllSelected,
    isSomeSelected,
    toggleAll,
    clearSelection,
    getSelectedArray,
    selectIds,
  };
}

interface SelectAllCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
  ariaLabel?: string;
}

export function SelectAllCheckbox({
  checked,
  indeterminate = false,
  onChange,
  ariaLabel = 'Select all rows',
}: SelectAllCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={ariaLabel}
      className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-600/30 cursor-pointer"
    />
  );
}

interface BulkActionBarProps {
  selectedCount: number;
  totalFilteredCount?: number;
  onSelectAllFiltered?: () => void;
  onClear: () => void;
  onDelete: () => void;
  deleteLabel?: string;
}

export function BulkActionBar({
  selectedCount,
  totalFilteredCount,
  onSelectAllFiltered,
  onClear,
  onDelete,
  deleteLabel = 'Delete Selected',
}: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  const canExpandToAll =
    onSelectAllFiltered &&
    typeof totalFilteredCount === 'number' &&
    totalFilteredCount > selectedCount;

  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-semibold text-slate-900 tabular-nums">
          {selectedCount} selected
        </span>
        {canExpandToAll && (
          <button
            type="button"
            onClick={onSelectAllFiltered}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            Select all {totalFilteredCount} matching
          </button>
        )}
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
        >
          <X className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <button
        type="button"
        onClick={onDelete}
        className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Trash2 className="h-3.5 w-3.5" />
        {deleteLabel} ({selectedCount})
      </button>
    </div>
  );
}
