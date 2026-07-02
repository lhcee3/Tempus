"use client";

import { TASK_TYPES, type TaskType } from "@/server/domain/types";
import { TASK_TYPE_FILTER_KEY } from "@/utils/constants";

type Props = {
  selected: TaskType[];
  onChange: (types: TaskType[]) => void;
};

export function TaskTypeFilter({ selected, onChange }: Props) {
  function isEnabled(type: TaskType) {
    if (selected.length === 0) return true;
    return selected.includes(type);
  }

  function toggle(type: TaskType) {
    const allEnabled = selected.length === 0;
    if (allEnabled) {
      onChange(TASK_TYPES.filter((t) => t !== type));
      localStorage.setItem(
        TASK_TYPE_FILTER_KEY,
        JSON.stringify(TASK_TYPES.filter((t) => t !== type)),
      );
      return;
    }

    const next = selected.includes(type)
      ? selected.filter((t) => t !== type)
      : [...selected, type];

    const normalized =
      next.length === TASK_TYPES.length ? [] : next;
    onChange(normalized);
    localStorage.setItem(TASK_TYPE_FILTER_KEY, JSON.stringify(normalized));
  }

  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {TASK_TYPES.map((type) => {
        const active = isEnabled(type);
        return (
          <button
            key={type}
            type="button"
            onClick={() => toggle(type)}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              active
                ? "border-[var(--accent)] bg-[var(--accent)] text-black"
                : "border-[var(--border)] text-[var(--text-muted)] hover:border-[var(--accent)]/50 hover:text-[var(--text)]"
            }`}
          >
            {type}
          </button>
        );
      })}
    </div>
  );
}

export function loadTaskTypeFilters(): TaskType[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TASK_TYPE_FILTER_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as TaskType[];
  } catch {
    return [];
  }
}
