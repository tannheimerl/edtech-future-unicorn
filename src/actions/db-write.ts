import { and, eq } from 'drizzle-orm'
import { toInt } from '@/lib/db'
import { getDrizzle } from '@/lib/drizzle/client'
import { upsert } from '@/lib/drizzle/upsert'
import * as schema from '@/lib/drizzle/schema'
import type { Fach, Lernkontrolle, Lernziel, Klasse, Schueler, AssessmentKommentar, LernkontrolleKommentar, Status, BewertungStatus, Pruefung, PruefungErgebnis, BerichtIcon } from '@/types/domain'

// ── Klassen ──────────────────────────────────────────────────────────────────

export const dbSaveKlasse = async (klasse: Klasse) => {
  const db = getDrizzle()
  await upsert(schema.dimKlassen, {
    id: klasse.id, name: klasse.name,
    schuljahr: klasse.schuljahr ?? null,
    vorgaengerKlasseId: klasse.vorgaengerKlasseId ?? null,
  })

  await db.delete(schema.bridgeLpZuweisungen).where(eq(schema.bridgeLpZuweisungen.klasseId, klasse.id))
  for (const z of klasse.lpZuweisungen ?? []) {
    await db.insert(schema.bridgeLpZuweisungen).values({
      id: crypto.randomUUID(), klasseId: klasse.id, lpId: z.lpId,
      fachIds: JSON.stringify(z.fachIds), rolle: z.rolle ?? null,
    })
  }
}

export const dbDeleteKlasse = async (id: string) => {
  const db = getDrizzle()
  // Zuerst den Schritt, der sonst am Fremdschlüssel scheitert: Eine Folgeklasse
  // (vorgaenger_klasse_id, ohne ON DELETE) würde das Löschen der Klasse
  // verweigern — nachdem die Schüler*innen schon weg wären.
  await db.update(schema.dimKlassen).set({ vorgaengerKlasseId: null }).where(eq(schema.dimKlassen.vorgaengerKlasseId, id))
  // Datenbanken älterer Versionen haben dim_schueler.klasse_id ohne ON DELETE
  // CASCADE — Schüler*innen darum ausdrücklich zuerst löschen. Ihre eigenen
  // Zeilen (Lernziel-Status, Kommentare, Prüfung-Ergebnisse) cascaden von dim_schueler.
  await db.delete(schema.dimSchueler).where(eq(schema.dimSchueler.klasseId, id))
  await db.delete(schema.dimKlassen).where(eq(schema.dimKlassen.id, id))
}

// ── Schüler ───────────────────────────────────────────────────────────────────

export const dbSaveSchueler = async (s: Schueler) => {
  await upsert(schema.dimSchueler, {
    id: s.id, klasseId: s.klassId,
    vorname: s.vorname, nachname: s.nachname,
    note: s.note ?? '', bvsa: toInt(s.bvsa ?? false),
    rilzFachIds: JSON.stringify(s.rilzFachIds ?? []),
    competencyStatus: JSON.stringify(s.competencyStatus ?? {}),
    lernzielVersuche: JSON.stringify(s.lernzielVersuche ?? {}),
    progressHistory: JSON.stringify(s.progressHistory ?? []),
  })
}

export const dbDeleteSchueler = async (id: string) => {
  const db = getDrizzle()
  await db.delete(schema.dimSchueler).where(eq(schema.dimSchueler.id, id))
}

// ── Lernziel-Status ───────────────────────────────────────────────────────────

export const dbSaveLernzielStatus = async (schueler_id: string, lernziel_id: string, status: Status) => {
  await upsert(
    schema.factLernzielStatus,
    { schuelerId: schueler_id, lernzielId: lernziel_id, status },
    ['schuelerId', 'lernzielId'],
  )
}

export const dbDeleteLernzielStatus = async (schueler_id: string, lernziel_id: string) => {
  const db = getDrizzle()
  await db.delete(schema.factLernzielStatus).where(
    and(
      eq(schema.factLernzielStatus.schuelerId, schueler_id),
      eq(schema.factLernzielStatus.lernzielId, lernziel_id),
    ),
  )
}

// ── Kommentare ────────────────────────────────────────────────────────────────

export const dbSaveKommentar = async (k: AssessmentKommentar) => {
  await upsert(
    schema.factKommentare,
    { schuelerId: k.studentId, lernzielId: k.lernzielId, text: k.text, createdAt: k.createdAt },
    ['schuelerId', 'lernzielId'],
  )
}

export const dbDeleteKommentar = async (studentId: string, lernzielId: string) => {
  const db = getDrizzle()
  await db.delete(schema.factKommentare).where(
    and(
      eq(schema.factKommentare.schuelerId, studentId),
      eq(schema.factKommentare.lernzielId, lernzielId),
    ),
  )
}

export const dbSaveLernkontrolleKommentar = async (k: LernkontrolleKommentar) => {
  await upsert(
    schema.factLernkontrolleKommentare,
    { schuelerId: k.studentId, lernkontrolleId: k.lernkontrolleId, text: k.text, updatedAt: k.updatedAt },
    ['schuelerId', 'lernkontrolleId'],
  )
}

export const dbDeleteLernkontrolleKommentar = async (studentId: string, lernkontrolleId: string) => {
  const db = getDrizzle()
  await db.delete(schema.factLernkontrolleKommentare).where(
    and(
      eq(schema.factLernkontrolleKommentare.schuelerId, studentId),
      eq(schema.factLernkontrolleKommentare.lernkontrolleId, lernkontrolleId),
    ),
  )
}

// ── Bericht-Icons ─────────────────────────────────────────────────────────────

export const dbSaveBerichtIcon = async (status: BewertungStatus, icon: BerichtIcon) => {
  await upsert(
    schema.dimBerichtIcons,
    {
      status,
      kind: icon.kind,
      value: icon.kind === 'image' ? icon.dataUrl : icon.name,
      updatedAt: new Date().toISOString(),
    },
    ['status'],
  )
}

// Zurücksetzen heisst: Zeile weg — dann greift beim Lesen wieder der Default.
export const dbDeleteBerichtIcon = async (status: BewertungStatus) => {
  const db = getDrizzle()
  await db.delete(schema.dimBerichtIcons).where(eq(schema.dimBerichtIcons.status, status))
}

// ── Fächer ────────────────────────────────────────────────────────────────────

export const dbSaveFach = async (f: Fach) => {
  await upsert(schema.dimFaecher, { id: f.id, name: f.name, colorIndex: f.colorIndex ?? null })
}

export const dbDeleteFach = async (id: string) => {
  const db = getDrizzle()
  // dim_lernkontrollen.fach_id und fact_pruefungen.fach_id haben KEIN ON DELETE
  // CASCADE, sonst verweigert SQLite das Löschen eines Fachs mit Lernkontrollen
  // oder Prüfungen (und das Fach taucht nach Refresh wieder auf).
  const lernkontrollenToDelete = await db.select({ id: schema.dimLernkontrollen.id })
    .from(schema.dimLernkontrollen)
    .where(eq(schema.dimLernkontrollen.fachId, id))
  for (const { id: lkId } of lernkontrollenToDelete) {
    await dbDeleteLernkontrolle(lkId)
  }
  await db.delete(schema.factPruefungen).where(eq(schema.factPruefungen.fachId, id))
  await db.delete(schema.dimFaecher).where(eq(schema.dimFaecher.id, id))
}

// ── Lernkontrollen ────────────────────────────────────────────────────────────

export const dbSaveLernkontrolle = async (t: Lernkontrolle) => {
  await upsert(schema.dimLernkontrollen, {
    id: t.id, fachId: t.fachId, name: t.name,
    typ: t.typ ?? 'standard',
    standardLernkontrolleId: t.standardLernkontrolleId ?? null,
    faelligAm: t.faelligAm ?? null,
    stufe: t.stufe ? JSON.stringify(t.stufe) : null,
    zyklus: t.zyklus ? JSON.stringify(t.zyklus) : null,
    autor: t.autor ?? null,
    autorLpId: t.autorLpId ?? null,
  })
}

export const dbDeleteLernkontrolle = async (id: string) => {
  const db = getDrizzle()
  // dim_lernziele.lernkontrolle_id hat KEIN ON DELETE CASCADE — diese Kinder
  // müssen zuerst weg, sonst verweigert SQLite das Löschen (und die
  // Lernkontrolle taucht nach Refresh wieder auf).
  // RILZ-Lernkontrollen, die diese als Standard referenzieren, entkoppeln.
  await db.update(schema.dimLernkontrollen).set({ standardLernkontrolleId: null }).where(eq(schema.dimLernkontrollen.standardLernkontrolleId, id))
  // Lernziele löschen — deren fact_lernziel_status/fact_kommentare cascaden via lernziel_id.
  await db.delete(schema.dimLernziele).where(eq(schema.dimLernziele.lernkontrolleId, id))
  // Lernkontrolle selbst — fact_lernkontrolle_kommentare cascaded via lernkontrolle_id.
  await db.delete(schema.dimLernkontrollen).where(eq(schema.dimLernkontrollen.id, id))
}

// ── Lernziele ─────────────────────────────────────────────────────────────────

export const dbSaveLernziel = async (l: Lernziel) => {
  await upsert(schema.dimLernziele, {
    id: l.id, lernkontrolleId: l.lernkontrolleId, kategorie: l.kategorie, label: l.label,
    kriterien: l.kriterien ? JSON.stringify(l.kriterien) : null,
    stufe: l.stufe ? JSON.stringify(l.stufe) : null,
    beschreibung: l.beschreibung ?? null,
  })
}

export const dbDeleteLernziel = async (id: string) => {
  const db = getDrizzle()
  await db.delete(schema.dimLernziele).where(eq(schema.dimLernziele.id, id))
}

// ── Prüfungen ─────────────────────────────────────────────────────────────────

export const dbSavePruefung = async (p: Pruefung) => {
  await upsert(schema.factPruefungen, {
    id: p.id, klasseId: p.klasseId, fachId: p.fachId,
    name: p.name, datum: p.datum,
    lernzielIds: JSON.stringify(p.lernzielIds),
    typ: p.typ,
    status: p.status,
    erstelltVonId: p.erstelltVonId ?? null,
    nurRilz: toInt(p.nurRilz),
    schuelerIds: JSON.stringify(p.schuelerIds),
  })
}

export const dbDeletePruefung = async (id: string) => {
  const db = getDrizzle()
  await db.delete(schema.factPruefungen).where(eq(schema.factPruefungen.id, id))
}

export const dbSavePruefungErgebnis = async (e: PruefungErgebnis) => {
  await upsert(schema.factPruefungErgebnisse, {
    id: e.id, pruefungId: e.pruefungId, schuelerId: e.schuelerId,
    anzahlVersuche: e.anzahlVersuche,
    zweiterVersuchAusstehend: toInt(e.zweiterVersuchAusstehend),
    abgeschlossen: toInt(e.abgeschlossen),
    versuchSnapshots: JSON.stringify(e.versuchSnapshots),
    kommentar: e.kommentar ?? null,
    status: e.status ?? null,
  })
}

export const dbDeletePruefungErgebnis = async (id: string) => {
  const db = getDrizzle()
  await db.delete(schema.factPruefungErgebnisse).where(eq(schema.factPruefungErgebnisse.id, id))
}
