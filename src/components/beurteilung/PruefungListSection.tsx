"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

type Props = {
  title: ReactNode;
  count: number;
  /** Optionaler Hinweis rechts neben dem Titel (z. B. "Fälligkeit erreicht"). */
  hint?: string;
  hintClassName?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
};

export const PruefungListSection = ({
  title,
  count,
  hint,
  hintClassName,
  collapsed,
  onToggle,
  children,
}: Props) => (
  <section>
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className="flex w-full items-center gap-2 px-1 mb-2 text-left select-none"
    >
      <Icon
        name={collapsed ? "chevron_right" : "expand_more"}
        size={16}
        className="text-primary shrink-0"
      />
      <h3 className="heading-xs flex items-center gap-2">{title}</h3>
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
        {count}
      </span>
      {hint && (
        <span className={cn("text-xs text-muted-foreground", hintClassName)}>
          {hint}
        </span>
      )}
    </button>
    {!collapsed && (
      <div className="rounded-2xl border bg-card overflow-hidden shadow-sm divide-y divide-border/40">
        {children}
      </div>
    )}
  </section>
);
