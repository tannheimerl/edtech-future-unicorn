'use client'

import React, { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { StatusCell, HoverStatusPicker } from '@/components/shared/StatusCell'
import { cn, statusAvgPct, scoreColor } from '@/lib/utils'
import { todayISO } from '@/lib/dates'
import { versucheForPruefung, lastStatus } from '@/lib/versuche'
import { buildUpsertBase } from '@/lib/pruefungen'
import { isNotAttemptedSupported } from '@/lib/db'
import type { PruefungErgebnis, Schueler, Status, Lernkontrolle, Versuch } from '@/types/domain'

// Eine Schüler-Zeile des Prüfungs-Grids: Status-Zellen (mit Versuchs-Historie
// pro Lernziel) und Kommentar (debounced Autosave).
const useDebounce = <T,>(value: T, delay: number): T => {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}

type RowState = {
  kommentar: string
}

const useRowState = (ergebnis: PruefungErgebnis | undefined) => {
  const [state, setState] = useState<RowState>({
    kommentar: ergebnis?.kommentar ?? '',
  })
  const prevId = useRef(ergebnis?.id)
  useEffect(() => {
    if (ergebnis?.id !== prevId.current) {
      prevId.current = ergebnis?.id
      setState({ kommentar: ergebnis?.kommentar ?? '' })
    }
  }, [ergebnis])
  return [state, setState] as const
}

// Attempts (Versuche) für ein Lernziel innerhalb einer Zelle: alle bisherigen
// Versuche als Status-Chips linksbündig nebeneinander, dahinter ein
// immer sichtbarer "+"-Button, der beim Hover die Status-Auswahl zeigt.
const AttemptsCell = ({
  versuche,
  readOnly,
  allowNotAttempted,
  onChangeVersuch,
  onAddVersuch,
  onDeleteVersuch,
}: {
  versuche: Versuch[]
  readOnly: boolean
  /** Nur bei anspruchsvollen Lernzielen — und nur, wenn die DB umgestellt ist. */
  allowNotAttempted: boolean
  onChangeVersuch: (idx: number, status: Status | undefined) => void
  onAddVersuch: (status: Status | undefined) => void
  onDeleteVersuch: (idx: number) => void
}) => {
  const attempts: Versuch[] = versuche.length > 0 ? versuche : [{ date: todayISO(), status: undefined }]

  return (
    <div className="flex items-center justify-start gap-1">
      {attempts.map((v, idx) => (
        <StatusCell
          key={idx}
          status={v.status}
          readOnly={readOnly}
          allowNotAttempted={allowNotAttempted}
          onSelect={s => onChangeVersuch(idx, s)}
          onDelete={attempts.length > 1 ? () => onDeleteVersuch(idx) : undefined}
        />
      ))}
      {!readOnly && (
        <HoverStatusPicker
          onSelect={onAddVersuch}
          allowNotAttempted={allowNotAttempted}
          triggerTitle="Versuch hinzufügen"
          side="bottom"
          triggerClassName="flex size-5 shrink-0 items-center justify-center rounded-md border border-primary text-primary bg-background transition-colors hover:bg-primary/10 cursor-pointer"
        >
          <Icon name="add" size={16} />
        </HoverStatusPicker>
      )}
    </div>
  )
}

type StudentRowProps = {
  student: Schueler
  pruefungId: string
  lzGroups: { thema: Lernkontrolle; grundlegend: { id: string; label: string }[]; anspruchsvoll: { id: string; label: string }[] }[]
  ergebnis: PruefungErgebnis | undefined
  rowIdx: number
  locked: boolean
  onUpsert: (data: Omit<PruefungErgebnis, 'createdAt'>) => void
  onSetVersuche: (studentId: string, lernzielId: string, versuche: Versuch[]) => void
  /** Hervorheben + hinscrollen (Sprung aus dem Abschliessen-Dialog). */
  fokus?: boolean
}

export const StudentRow = ({
  student, pruefungId, lzGroups, ergebnis,
  rowIdx, locked,
  onUpsert, onSetVersuche,
  fokus = false,
}: StudentRowProps) => {
  const [row, setRow] = useRowState(ergebnis)
  const debouncedRow = useDebounce(row, 500)
  const ergebnisId = useRef(ergebnis?.id ?? crypto.randomUUID())
  // Taucht das Ergebnis später mit anderer id auf (z. B. nach reloadData),
  // muss die Ref folgen — sonst legt der nächste Upsert einen Duplikat-Datensatz an.
  useEffect(() => {
    if (ergebnis?.id) ergebnisId.current = ergebnis.id
  }, [ergebnis?.id])

  // Nur speichern, wenn der Kommentar wirklich vom gespeicherten Stand abweicht.
  // (Ein firstRender-Ref reicht nicht: StrictMode führt Effekte doppelt aus und
  // hat so beim Mount leere Ergebnisse geschrieben — noch vor der Prüfung selbst.)
  useEffect(() => {
    if ((debouncedRow.kommentar || undefined) === (ergebnis?.kommentar || undefined)) return
    onUpsert({
      ...buildUpsertBase(ergebnisId.current, pruefungId, student.id, ergebnis),
      kommentar: debouncedRow.kommentar || undefined,
    })
  }, [debouncedRow]) // eslint-disable-line react-hooks/exhaustive-deps

  // Verlässt die Lehrperson das Grid, solange der Debounce noch läuft (< 500 ms
  // nach dem Tippen), wird der Kommentar sofort gespeichert statt verworfen.
  // Die Funktion wird nach jedem Render im Effect aktualisiert (nie im Render
  // gelesen) und beim Unmount einmal aufgerufen.
  const speichereAusstehendRef = useRef<() => void>(() => {})
  useEffect(() => {
    speichereAusstehendRef.current = () => {
      if ((row.kommentar || undefined) === (ergebnis?.kommentar || undefined)) return
      onUpsert({
        ...buildUpsertBase(ergebnisId.current, pruefungId, student.id, ergebnis),
        kommentar: row.kommentar || undefined,
      })
    }
  })
  useEffect(() => () => speichereAusstehendRef.current(), [])

  // Fokussierte Zeile (Sprung aus „leere Felder“) einmal in die Mitte scrollen.
  // Ein Callback-Ref täte das bei jedem Re-Render erneut — jeder Statusklick in
  // einer anderen Zeile sprang dann zurück.
  const rowRef = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    if (fokus) rowRef.current?.scrollIntoView({ block: 'center' })
  }, [fokus])

  // Deckend (muted 10 % auf card gemischt) statt bg-muted/10 — sonst scheinen
  // beim horizontalen Scrollen die Zellen durch die sticky Namensspalte.
  const rowBg = rowIdx % 2 === 0
    ? 'bg-card'
    : 'bg-[color-mix(in_oklab,var(--color-muted)_10%,var(--color-card))]'

  // Erreichung getrennt nach grundlegenden und anspruchsvollen Lernzielen.
  // RILZ-Schüler dürfen A-LZ ebenfalls probieren → keine Sonderbehandlung.
  const gIds = lzGroups.flatMap(g => g.grundlegend).map(lz => lz.id)
  const aIds = lzGroups.flatMap(g => g.anspruchsvoll).map(lz => lz.id)
  // Nur Versuche dieser Prüfung — jede Prüfung startet leer, auch wenn eine
  // andere (aus derselben Vorlage) dieselben Lernziele schon bewertet hat.
  const attemptsFor = (lzId: string): Versuch[] =>
    versucheForPruefung(student.lernzielVersuche?.[lzId], pruefungId)

  // Modulweiter Wert aus lib/db, gesetzt beim Öffnen der DB — also bevor
  // überhaupt Daten (und damit diese Zeile) da sind.
  const notAttemptedSupported = isNotAttemptedSupported()

  const pctG = statusAvgPct(gIds.map(id => lastStatus(attemptsFor(id))))
  const pctA = statusAvgPct(aIds.map(id => lastStatus(attemptsFor(id))))

  const handleChangeVersuch = (lzId: string, idx: number, status: Status | undefined) => {
    const existing = attemptsFor(lzId)
    const base = existing.length > 0 ? existing : [{ date: todayISO(), status: undefined }]
    const next = base.map((v, i) => (i === idx ? { ...v, status } : v))
    onSetVersuche(student.id, lzId, next)
  }

  const handleAddVersuch = (lzId: string, status: Status | undefined) => {
    const existing = attemptsFor(lzId)
    const base = existing.length > 0 ? existing : [{ date: todayISO(), status: undefined }]
    onSetVersuche(student.id, lzId, [...base, { date: todayISO(), status }])
  }

  const handleDeleteVersuch = (lzId: string, idx: number) => {
    const existing = attemptsFor(lzId)
    const base = existing.length > 0 ? existing : [{ date: todayISO(), status: undefined }]
    onSetVersuche(student.id, lzId, base.filter((_, i) => i !== idx))
  }

  return (
    <tr
      ref={rowRef}
      data-fokus={fokus || undefined}
      className={cn('transition-colors group', rowBg, fokus && 'ring-2 ring-inset ring-primary')}
    >
      <td className={cn('sticky left-0 z-10 px-3 py-1 border-r border-border max-w-36 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)]', rowBg)}>
        <span className="text-sm font-medium truncate block">
          {student.vorname} {student.nachname}
        </span>
      </td>

      {lzGroups.map((group, gi) => {
        const isLastGroup = gi === lzGroups.length - 1
        const cells = [
          ...group.grundlegend.map((lz, lzIdx) => (
            <td
              key={lz.id}
              className={cn(
                'px-1 py-1 text-center',
                rowBg,
                lzIdx === group.grundlegend.length - 1 && group.anspruchsvoll.length > 0 && 'border-r border-dashed border-border/60',
              )}
            >
              <AttemptsCell
                versuche={attemptsFor(lz.id)}
                readOnly={locked}
                allowNotAttempted={false}
                onChangeVersuch={(idx, s) => handleChangeVersuch(lz.id, idx, s)}
                onAddVersuch={s => handleAddVersuch(lz.id, s)}
                onDeleteVersuch={idx => handleDeleteVersuch(lz.id, idx)}
              />
            </td>
          )),
          ...group.anspruchsvoll.map((lz, lzIdx) => (
            <td
              key={lz.id}
              className={cn(
                'px-1 py-1 text-center',
                rowBg,
                !isLastGroup && lzIdx === group.anspruchsvoll.length - 1 && 'border-r-2 border-border/50',
              )}
            >
              <AttemptsCell
                versuche={attemptsFor(lz.id)}
                readOnly={locked}
                allowNotAttempted={notAttemptedSupported}
                onChangeVersuch={(idx, s) => handleChangeVersuch(lz.id, idx, s)}
                onAddVersuch={s => handleAddVersuch(lz.id, s)}
                onDeleteVersuch={idx => handleDeleteVersuch(lz.id, idx)}
              />
            </td>
          )),
        ]
        return <React.Fragment key={group.thema.id}>{cells}</React.Fragment>
      })}

      {/* G-% / A-% */}
      {gIds.length > 0 && (
        <td className={cn('px-2 py-1 text-center border-l border-border', rowBg)}>
          <span className={cn('text-xs font-bold tabular-nums', pctG == null ? 'text-muted-foreground' : scoreColor(pctG))}>{pctG == null ? '–' : `${pctG}%`}</span>
        </td>
      )}
      {aIds.length > 0 && (
        <td className={cn('px-2 py-1 text-center border-l', gIds.length > 0 ? 'border-border/40' : 'border-border', rowBg)}>
          <span className={cn('text-xs font-bold tabular-nums', pctA == null ? 'text-muted-foreground' : scoreColor(pctA))}>{pctA == null ? '–' : `${pctA}%`}</span>
        </td>
      )}

      <td className="py-1 px-2 border-l border-border/40">
        <input
          type="text"
          value={row.kommentar}
          onChange={e => setRow(r => ({ ...r, kommentar: e.target.value }))}
          disabled={locked}
          className={cn(
            'h-6 w-36 rounded-md border border-border bg-white px-2 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary',
            locked && 'cursor-default',
          )}
        />
      </td>
    </tr>
  )
}
