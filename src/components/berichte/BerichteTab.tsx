"use client";

import { BerichtFlow } from "@/components/berichte/BerichtFlow";

// Berichte pro Lernkontrolle. Das Elterngespräch-Dokument hat
// einen eigenen Tab (`ElterngespraechFlow`).
export const BerichteTab = ({
  klassId,
  onOpenBeurteilung,
}: {
  klassId: string;
  onOpenBeurteilung?: (pruefungId: string) => void;
}) => (
  <div className="space-y-4">
    <BerichtFlow klassId={klassId} onOpenBeurteilung={onOpenBeurteilung} />
  </div>
);
