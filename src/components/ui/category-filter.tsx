"use client";

import { useEffect, useRef } from "react";

interface CategoryFilterProps {
  categories: string[];
  selectedCategory: string | null;
  onSelect: (category: string | null) => void;
  allCount: number;
  categoryCounts?: Record<string, number>;
}

export function CategoryFilter({
  categories,
  selectedCategory,
  onSelect,
  allCount,
  categoryCounts,
}: CategoryFilterProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const selected = list?.querySelector<HTMLButtonElement>("[data-selected='true']");
    if (!list || !selected) return;

    const buttons = list.querySelectorAll("button");
    if (selected === buttons[0] || selected === buttons[1]) {
      list.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }

    const listRect = list.getBoundingClientRect();
    const selectedRect = selected.getBoundingClientRect();
    const selectedCenter = selectedRect.left - listRect.left + list.scrollLeft + selectedRect.width / 2;
    list.scrollTo({
      left: selectedCenter - list.clientWidth / 2,
      behavior: "smooth",
    });
  }, [categories, selectedCategory]);

  if (categories.length === 0) return null;

  const chipClass = (selected: boolean) =>
    `inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-colors ${
      selected
        ? "border-slate-900 bg-slate-900 text-white"
        : "border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:text-blue-700"
    }`;
  const countClass = (selected: boolean) =>
    `min-w-5 rounded-full px-1.5 text-center text-[10px] leading-5 tabular-nums ${
      selected ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"
    }`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-2.5">
      <div
        ref={listRef}
        className="no-scrollbar flex items-center gap-2 overflow-x-auto scroll-smooth"
      >
        <button
          type="button"
          onClick={() => onSelect(null)}
          aria-pressed={selectedCategory === null}
          data-selected={selectedCategory === null}
          className={`${chipClass(selectedCategory === null)} cursor-pointer`}
        >
          <span>All</span>
          <span className={countClass(selectedCategory === null)}>{allCount}</span>
        </button>
        {categories.map((category) => {
          const normalizedCategory = category.trim().toLowerCase();
          const selected = selectedCategory?.trim().toLowerCase() === normalizedCategory;
          const count = categoryCounts
            ? Object.entries(categoryCounts).find(([name]) => name.trim().toLowerCase() === normalizedCategory)?.[1]
            : undefined;
          return (
            <button
              key={category}
              type="button"
              onClick={() => onSelect(selected ? null : category)}
              aria-pressed={selected}
              data-selected={selected}
              className={`${chipClass(selected)} cursor-pointer`}
            >
              <span>{category}</span>
              {count !== undefined && (
                <span className={countClass(selected)}>{count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
