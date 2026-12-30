"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { openHilfe } from "@/lib/hilfe";
import { cn } from "@/lib/utils";
import type { WithClassName } from "@/types";
import tauriConfig from "../../../src-tauri/tauri.conf.json";

// Version der installierten App (gleiche Quelle wie das Release).
const APP_VERSION = tauriConfig.version;

const NAV_ITEMS = [
  { label: "Deine Klassen", href: "/klassen", icon: "school" },
  {
    label: "Vorlagen für Lernkontrollen",
    href: "/lernziele",
    icon: "target",
  },
  { label: "Einstellungen", href: "/einstellungen", icon: "settings" },
];

type HeaderProps = {
  siteName?: string;
} & WithClassName;

export const Header = ({ siteName = "Lezio", className }: HeaderProps) => {
  const pathname = usePathname();

  return (
    <header
      className={cn(
        "sticky top-0 z-50 w-full bg-card border-b border-border/70 shadow-sm",
        className,
      )}
    >
      <div className="page-container grid grid-cols-[1fr_auto_1fr] py-1.5 items-center">
        <Link
          href="/klassen"
          className="flex items-center text-primary font-bold tracking-tight hover:opacity-80 transition-opacity"
        >
          <span className="text-3xl font-bold tracking-tight">{siteName}</span>
          <span className="ml-2 self-end mb-1 text-xs font-medium text-muted-foreground">
            v{APP_VERSION}
          </span>
        </Link>

        <div />

        <nav className="flex justify-end">
          <ul className="flex items-center gap-3">
            {NAV_ITEMS.map((item) => {
              const isActive = pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "flex items-center gap-2 px-2 py-1 rounded-md text-sm font-medium transition-all whitespace-nowrap",
                      isActive
                        ? "bg-accent text-accent-foreground"
                        : "text-muted-foreground hover:text-foreground hover:bg-accent/60",
                    )}
                  >
                    {item.icon && <Icon name={item.icon} size={16} />}
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => void openHilfe()}
                className="flex items-center gap-2 px-2 py-1 rounded-md text-sm font-medium transition-all whitespace-nowrap text-muted-foreground hover:text-foreground hover:bg-accent/60"
              >
                <Icon name="help" size={16} />
                Hilfe
              </button>
            </li>
          </ul>
        </nav>
      </div>
    </header>
  );
};
