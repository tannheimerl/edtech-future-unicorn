// Gemeinsame Testdaten des Lehrpersonen-Flows.
import { STATUS } from '../lib.mjs'

const { R, T, N, U } = STATUS

export const KLASSE = '5a'
export const KLASSE_NEU = '5b' // nach Umbenennen in Schritt 03
export const FACH = 'Mathematik'
export const VORLAGE = 'Bruchrechnen'

export const SCHUELER = [
  ['Anna', 'Meier'], ['Ben', 'Keller'], ['Chiara', 'Brunner'], ['David', 'Frei'], ['Elif', 'Yilmaz'],
  ['Finn', 'Huber'], ['Greta', 'Baumann'], ['Hugo', 'Schmid'], ['Ines', 'Gerber'], ['Jonas', 'Weber'],
]

export const LZ_G = ['Brüche erkennen', 'Brüche erweitern', 'Brüche kürzen']
export const LZ_A = ['Brüche addieren', 'Textaufgaben lösen']

// Schüler-Index → Status je Lernziel (G1 G2 G3 A1 A2). Index 3 bleibt teilweise offen.
export const BEWERTUNGEN = {
  0: [R, R, R, T, N],
  1: [R, T, N, N, N],
  2: [T, T, R, R, T],
  3: [N, N, T, U, U],
  4: [R, R, R, R, R],
}

export const KOMMENTAR = 'Sehr gute Mitarbeit, kürzen üben'
