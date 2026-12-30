"use client";

import { Icon } from "@/components/ui/Icon";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/** "So wird gerechnet": fester Erklärtext zu allen Zahlen der Klassen-Statistik. */
export const StatistikErklaerung = () => (
  <Popover>
    <PopoverTrigger
      aria-label="So wird gerechnet"
      title="So wird gerechnet"
      className="flex items-center rounded-sm text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Icon name="info" size={24} />
    </PopoverTrigger>
    <PopoverContent align="end" className="w-80 gap-2 p-3 text-xs">
      <p>
        <span className="font-semibold">Bewertung:</span> Jedes Lernziel, das
        eine Schüler*in in einer Prüfung erhält, ist eine Bewertung. Es zählt
        der letzte Versuch in dieser Prüfung, wie im Tab Lernkontrollen.
      </p>
      <p>
        <span className="font-semibold">Prozent:</span> (erreicht + ½ ×
        teilweise) ÷ alle bewerteten, inklusive nicht bearbeitete. Teilweise
        erreicht zählt also halb.
      </p>
      <p>
        <span className="font-semibold">Nur abgeschlossene Lernkontrollen</span>{" "}
        zählen. Laufende siehst du im Tab Lernkontrollen.
      </p>
      <p>
        <span className="font-semibold">Nicht bearbeitet:</span>{" "}
        So markierte anspruchsvolle Lernziele zählen in den Prozenten wie
        „nicht erreicht“ (0). Sie werden aber separat gezählt und im Balken
        violett gezeigt.
      </p>
      <p>
        <span className="font-semibold">A-Lernziele bearbeitet:</span> Anteil
        der anspruchsvollen Lernziele, die bearbeitet wurden (alles ausser
        „nicht bearbeitet“). Der Klassenwert ist der Durchschnitt der Kinder —
        jedes Kind zählt gleich.
      </p>
      <p>
        <span className="font-semibold">Beurteilung ausstehend durch LP:</span> Leere
        Felder bleiben auch nach dem Abschluss ausstehend und zählen in keinem
        Prozentwert, bis sie nachgetragen sind. Zum Nachtragen den Abschluss
        der Lernkontrolle aufheben.
      </p>
      <p>
        <span className="font-semibold">Gewichtung:</span> Alle Bewertungen
        werden zusammengezählt, nicht Durchschnitte gemittelt. Eine Prüfung mit
        mehr Lernzielen oder Teilnehmenden zählt deshalb mehr.
      </p>
      <p>
        <span className="font-semibold">Klassenschnitt (Dashboard):</span>{" "}
        Durchschnitt der Prozentwerte aller Schüler*innen. Jedes Kind zählt
        gleich. Beim Vergleich mit einem Kind zählen nur die Prüfungen, an
        denen es teilgenommen hat.
      </p>
      <p>
        <span className="font-semibold">RILZ:</span> Kinder mit RILZ zählen in
        ihrem RILZ-Fach nicht in den Klassenwerten, und RILZ-Prüfungen
        erscheinen nicht in der Klassenansicht. Wählst du das Kind im Filter,
        siehst du seine Werte einzeln – ohne Vergleich mit der Klasse. In
        regulären Prüfungen zählen anspruchsvolle Lernziele in seinem RILZ-Fach
        für das Kind nicht.
      </p>
      <p>
        <span className="font-semibold">Filter:</span> Fach, Schüler*in,
        Prüfung und G/A grenzen ein, welche Bewertungen mitzählen.
      </p>
      <p className="text-muted-foreground">
        Fahre über eine Prozentzahl, um ihre Zusammensetzung zu sehen.
      </p>
    </PopoverContent>
  </Popover>
);
