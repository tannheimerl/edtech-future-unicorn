import type { Lernkontrolle, Lernziel, Pruefung, Schueler, Status, Versuch } from '@/types/domain'
import { lastStatus } from '@/lib/versuche'

// Vorlagen (Bibliothek) und die Lernkontrollen in Klassen liegen in denselben
// Tabellen. Beim Anlegen einer Lernkontrolle in einer Klasse (= Prüfung) wird
// die Vorlage kopiert; die Kopie gehört genau dieser Prüfung und ist an der
// sonst ungenutzten Spalte `autor` erkennbar (`pruefung:<pruefungId>`).
// Bearbeiten oder Löschen der Vorlage berührt die Kopie nicht.

export const KOPIE_PREFIX = 'pruefung:'

/** pruefungId, zu der diese Lernkontrolle als Kopie gehört — sonst undefined (= Vorlage). */
export const kopieFuerPruefung = (lk: Pick<Lernkontrolle, 'autor'>): string | undefined =>
  lk.autor?.startsWith(KOPIE_PREFIX) ? lk.autor.slice(KOPIE_PREFIX.length) : undefined

export const isVorlage = (lk: Pick<Lernkontrolle, 'autor'>): boolean => kopieFuerPruefung(lk) === undefined

export const kopienDerPruefung = (lernkontrollen: Lernkontrolle[], pruefungId: string): Lernkontrolle[] =>
  lernkontrollen.filter((lk) => kopieFuerPruefung(lk) === pruefungId)

/**
 * Prüfungen aller Klassen, die ein Fach verwenden — direkt (`fachId`) oder
 * über eine Vorlagen-Kopie dieses Fachs. Solange es welche gibt, darf das Fach
 * nicht gelöscht werden: Das Löschen nähme sonst alle diese Prüfungen samt
 * Beurteilungen mit.
 */
export const pruefungenMitFach = (
  fachId: string, pruefungen: Pruefung[], lernkontrollen: Lernkontrolle[],
): Pruefung[] => {
  const ueberKopie = new Set(
    lernkontrollen
      .filter((lk) => lk.fachId === fachId)
      .map(kopieFuerPruefung)
      .filter((id): id is string => id !== undefined),
  )
  return pruefungen.filter((p) => p.fachId === fachId || ueberKopie.has(p.id))
}

export type VorlageKopie = {
  lernkontrolle: Lernkontrolle
  lernziele: Lernziel[]
  /** Vorlagen-Lernziel-ID → Kopie-Lernziel-ID */
  idMap: Map<string, string>
}

/**
 * Kopiert eine Vorlage samt allen Lernzielen für eine Prüfung. Die Prüfung
 * referenziert danach nur die ausgewählten Lernziele — die übrigen bleiben in
 * der Kopie, damit sie beim Bearbeiten wieder angewählt werden können.
 * `idFor(kind, vorlageId)` liefert die neue ID (zufällig oder deterministisch).
 */
export const buildVorlageKopie = (
  vorlage: Lernkontrolle,
  vorlageLernziele: Lernziel[],
  pruefungId: string,
  idFor: (kind: 'lk' | 'lz', vorlageId: string) => string,
): VorlageKopie => {
  const lkId = idFor('lk', vorlage.id)
  const lernkontrolle: Lernkontrolle = {
    id: lkId,
    fachId: vorlage.fachId,
    name: vorlage.name,
    typ: vorlage.typ,
    stufe: [...vorlage.stufe],
    ...(vorlage.zyklus ? { zyklus: [...vorlage.zyklus] } : {}),
    autor: `${KOPIE_PREFIX}${pruefungId}`,
  }
  const idMap = new Map<string, string>()
  const lernziele = vorlageLernziele.map((lz): Lernziel => {
    const id = idFor('lz', lz.id)
    idMap.set(lz.id, id)
    return {
      id,
      lernkontrolleId: lkId,
      kategorie: lz.kategorie,
      label: lz.label,
      ...(lz.kriterien ? { kriterien: [...lz.kriterien] } : {}),
      ...(lz.stufe ? { stufe: [...lz.stufe] } : {}),
      ...(lz.beschreibung ? { beschreibung: lz.beschreibung } : {}),
    }
  })
  return { lernkontrolle, lernziele, idMap }
}

// Deterministische UUID-förmige ID aus einem Seed (4× FNV-1a, 32 bit). Die
// Umstellung erzeugt damit bei einem erneuten Lauf (z.B. nach Absturz) exakt
// dieselben Zeilen — Upsert statt Duplikat.
const fnv1a = (s: string, seed: number): string => {
  let h = seed >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

const deterministicId = (seed: string): string => {
  const hex = [0x811c9dc5, 0x050c5d1f, 0x2b9c6e3d, 0x6a09e667].map((s) => fnv1a(seed, s)).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

export type UmstellungsDaten = {
  lernkontrollen: Lernkontrolle[]
  lernziele: Lernziel[]
  pruefungen: Pruefung[]
  students: Schueler[]
}

export type UmstellungsPlan<T extends UmstellungsDaten> = {
  data: T
  /** Nichts zu tun, wenn alle Listen leer sind. */
  writes: {
    lernkontrollen: Lernkontrolle[]
    lernziele: Lernziel[]
    /** Status-Änderungen je Schüler × Lernziel; undefined = Status löschen. */
    status: { schuelerId: string; lernzielId: string; status: Status | undefined }[]
    students: Schueler[]
    pruefungen: Pruefung[]
  }
}

export const hasUmstellungsWrites = (w: UmstellungsPlan<UmstellungsDaten>['writes']): boolean =>
  w.lernkontrollen.length + w.lernziele.length + w.status.length + w.students.length + w.pruefungen.length > 0

const byDate = (a: Versuch, b: Versuch) => a.date.localeCompare(b.date)

/**
 * Einmalige Umstellung der Altdaten: Prüfungen, die noch direkt auf
 * Vorlagen-Lernziele zeigen, bekommen je Vorlage eine eigene Kopie. Die
 * Versuche dieser Prüfung (bereits per pruefungId getaggt, siehe
 * assignLegacyVersuche) wandern 1:1 auf die Kopie-Lernziele. Unbekannte IDs
 * (Lernziel existiert nicht mehr) bleiben unverändert. Idempotent: zeigt
 * keine Prüfung mehr auf eine Vorlage, sind alle writes leer.
 */
export const planVorlagenUmstellung = <T extends UmstellungsDaten>(input: T): UmstellungsPlan<T> => {
  const lkById = new Map(input.lernkontrollen.map((lk) => [lk.id, lk]))
  const lzById = new Map(input.lernziele.map((lz) => [lz.id, lz]))
  const lzByLk = new Map<string, Lernziel[]>()
  for (const lz of input.lernziele) {
    const list = lzByLk.get(lz.lernkontrolleId) ?? []
    list.push(lz)
    lzByLk.set(lz.lernkontrolleId, list)
  }

  const writes: UmstellungsPlan<T>['writes'] = {
    lernkontrollen: [], lernziele: [], status: [], students: [], pruefungen: [],
  }
  const newLk: Lernkontrolle[] = []
  const newLz: Lernziel[] = []
  const studentsById = new Map(input.students.map((s) => [s.id, s]))
  const changedStudents = new Set<string>()
  const pruefungen = input.pruefungen.map((p) => {
    const vorlageIds: string[] = []
    for (const lzId of p.lernzielIds) {
      const lz = lzById.get(lzId)
      const lk = lz && lkById.get(lz.lernkontrolleId)
      if (lk && isVorlage(lk) && !vorlageIds.includes(lk.id)) vorlageIds.push(lk.id)
    }
    if (vorlageIds.length === 0) return p

    const idMap = new Map<string, string>()
    for (const vorlageId of vorlageIds) {
      const kopie = buildVorlageKopie(
        lkById.get(vorlageId)!, lzByLk.get(vorlageId) ?? [], p.id,
        (kind, id) => deterministicId(`${p.id}|${kind}|${id}`),
      )
      // Nach einem abgebrochenen Lauf kann die Kopie schon existieren.
      if (!lkById.has(kopie.lernkontrolle.id)) newLk.push(kopie.lernkontrolle)
      for (const lz of kopie.lernziele) if (!lzById.has(lz.id)) newLz.push(lz)
      writes.lernkontrollen.push(kopie.lernkontrolle)
      writes.lernziele.push(...kopie.lernziele)
      kopie.idMap.forEach((v, k) => idMap.set(k, v))
    }

    // Alle Schüler*innen der Klasse, nicht nur aktuelle Teilnehmende — getaggte
    // Versuche sollen nirgends auf der Vorlage zurückbleiben.
    for (const s0 of input.students) {
      if (s0.klassId !== p.klasseId) continue
      const s = studentsById.get(s0.id)
      if (!s?.lernzielVersuche) continue
      const versuche = { ...s.lernzielVersuche }
      const lernzielStatus = { ...s.lernzielStatus }
      let moved = false
      idMap.forEach((kopieLzId, vorlageLzId) => {
        const list = versuche[vorlageLzId] ?? []
        const mine = list.filter((v) => v.pruefungId === p.id)
        if (mine.length === 0) return
        moved = true
        const rest = list.filter((v) => v.pruefungId !== p.id)
        // Nach einem abgebrochenen Lauf können die Versuche dieser Prüfung schon
        // auf der Kopie liegen (Schüler*innen werden vor den Prüfungen
        // geschrieben). Dann nicht noch einmal anhängen — `mine` stammt in
        // diesem Fall aus dem noch nicht gelöschten Vorlagen-Status.
        const kopieHatSie = (versuche[kopieLzId] ?? []).some((v) => v.pruefungId === p.id)
        const target = kopieHatSie
          ? versuche[kopieLzId]
          : [...(versuche[kopieLzId] ?? []), ...mine].sort(byDate)
        versuche[kopieLzId] = target
        if (rest.length > 0) versuche[vorlageLzId] = rest
        else delete versuche[vorlageLzId]
        const kopieStatus = lastStatus(target)
        const vorlageStatus = lastStatus(rest)
        if (kopieStatus) lernzielStatus[kopieLzId] = kopieStatus
        else delete lernzielStatus[kopieLzId]
        if (vorlageStatus) lernzielStatus[vorlageLzId] = vorlageStatus
        else delete lernzielStatus[vorlageLzId]
        writes.status.push(
          { schuelerId: s.id, lernzielId: kopieLzId, status: kopieStatus },
          { schuelerId: s.id, lernzielId: vorlageLzId, status: vorlageStatus },
        )
      })
      if (!moved) continue
      studentsById.set(s.id, { ...s, lernzielVersuche: versuche, lernzielStatus })
      changedStudents.add(s.id)
    }

    const updated: Pruefung = { ...p, lernzielIds: p.lernzielIds.map((id) => idMap.get(id) ?? id) }
    writes.pruefungen.push(updated)
    return updated
  })

  const students = input.students.map((s) => studentsById.get(s.id) ?? s)
  writes.students = students.filter((s) => changedStudents.has(s.id))

  return {
    data: {
      ...input,
      lernkontrollen: [...input.lernkontrollen, ...newLk],
      lernziele: [...input.lernziele, ...newLz],
      pruefungen,
      students,
    },
    writes,
  }
}
