// Status-Icons für den Berichts-Output (PDF + Word-Vorlage).
//
// Gespeichert wird pro Status nur eine Kleinigkeit: entweder ein
// Material-Symbols-Ligaturname oder — bei einem eigenen Bild — dessen
// PNG-Data-URL (siehe dim_bericht_icons). Das für PDF/Word nötige PNG eines
// Symbols entsteht erst hier beim Rendern und wird danach wieder verworfen;
// es landet bewusst nie in der Datenbank, damit eine Änderung am Katalog oder
// an der Akzentfarbe nicht an einem veralteten Abbild vorbeiläuft.
//
// Canvas-gebunden, also nur im WebView/Browser aufrufbar — dieselbe
// Einschränkung, die die Word-Vorlage schon immer hatte.
import type { BerichtIcon, BerichtIcons, BewertungStatus } from '@/types/domain'

// Palette des Berichts-Layouts. Einzige Quelle — SchuelerBerichtPDF.tsx und
// berichtWordTemplate.ts importieren von hier, statt die Hex-Werte je eigen
// zu führen.
export const BERICHT_ACCENT = '#1e3a8a'
export const BERICHT_BORDER = '#cbd5e1'

// Eintrag im Icon-Picker: ein Material Symbol oder ein mitgeliefertes Bild
// aus public/bericht-icons. Nur Katalog-intern — gespeichert wird ein Preset
// erst nach dem Einfärben als gewöhnliches { kind: 'image' }.
export type BerichtIconOption =
  | { kind: 'symbol'; name: string }
  | { kind: 'preset'; src: string; label: string }

const sym = (name: string): BerichtIconOption => ({ kind: 'symbol', name })
const preset = (file: string, label: string): BerichtIconOption =>
  ({ kind: 'preset', src: `/bericht-icons/${file}`, label })

// Kuratierte Sets für den Icon-Picker. Jedes Set bildet die Progression
// «nicht erreicht → teilweise → erreicht» ab. Nur Glyphs, die schon bei
// FILL 0 klar unterscheidbar sind — der Canvas-Export kennt keine FILL-Achse
// (Ausnahme "circle", siehe FILLED_SYMBOLS).
export const BERICHT_ICON_SETS: Array<{ name: string; icons: Record<BewertungStatus, BerichtIconOption> }> = [
  {
    name: 'Kreise',
    icons: { not_reached: sym('radio_button_unchecked'), partially_reached: sym('contrast'), reached: sym('circle') },
  },
  {
    name: 'Ladekreis',
    icons: { not_reached: sym('clock_loader_10'), partially_reached: sym('clock_loader_60'), reached: sym('clock_loader_90') },
  },
  {
    name: 'Balken',
    icons: {
      not_reached: sym('signal_cellular_alt_1_bar'),
      partially_reached: sym('signal_cellular_alt_2_bar'),
      reached: sym('signal_cellular_alt'),
    },
  },
  {
    name: 'Haken',
    icons: { not_reached: sym('remove'), partially_reached: sym('check'), reached: sym('done_all') },
  },
  {
    name: 'Pflanzen',
    icons: {
      not_reached: preset('giesskanne.png', 'Giesskanne'),
      partially_reached: preset('keimling.png', 'Keimling'),
      reached: preset('tulpe.png', 'Tulpe'),
    },
  },
]

// Symbole, die gefüllt gemeint sind. Die Outlined-Schrift zeichnet sie bei
// FILL 0 nur als Kontur — "circle" wäre dann von "radio_button_unchecked"
// nicht zu unterscheiden. Die App setzt dafür FILL 1 (<Icon fill>); der Canvas
// kennt keine Font-Variation-Achsen, darum zeichnet der Export sie selbst.
const FILLED_SYMBOLS = new Set(['circle'])
export const isFilledSymbol = (name: string) => FILLED_SYMBOLS.has(name)

const FONT_FAMILY = 'Material Symbols Outlined'
// 96px Quelle für 12pt Ausgabe — im Druck reichlich scharf.
const RENDER_SIZE = 96

/** Zeichnet die ursprünglichen Kreise nach, falls das Symbol nicht darstellbar ist. */
// Radius wie das Material-Glyph "circle" (10 von 24 Einheiten).
const discRadius = (size: number) => size / 2 - size * 0.08

/** Voller Kreis — gefülltes "circle" und Rückfall für «erreicht». */
const drawDisc = (ctx: CanvasRenderingContext2D, color: string, size: number) => {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, discRadius(size), 0, Math.PI * 2)
  ctx.fill()
}

const drawFallbackCircle = (ctx: CanvasRenderingContext2D, status: BewertungStatus, size: number) => {
  const c = size / 2
  const r = discRadius(size)
  if (status === 'reached') {
    drawDisc(ctx, BERICHT_ACCENT, size)
    return
  }
  ctx.strokeStyle = status === 'not_reached' ? BERICHT_BORDER : BERICHT_ACCENT
  ctx.lineWidth = size * 0.1
  ctx.beginPath()
  ctx.arc(c, c, r, 0, Math.PI * 2)
  ctx.stroke()
  if (status === 'partially_reached') {
    ctx.fillStyle = BERICHT_ACCENT
    ctx.beginPath()
    ctx.arc(c, c, r, -Math.PI / 2, Math.PI / 2)
    ctx.closePath()
    ctx.fill()
  }
}

/**
 * Rastert ein Material Symbol zu einer PNG-Data-URL.
 *
 * `status` dient nur dem Rückfall auf den passenden Kreis, wenn die Schrift
 * fehlt (offline ohne selbst gehosteten Font) oder die Ligatur nicht greift —
 * dann stünde sonst der Klartext „radio_button_unchecked“ im Bericht.
 */
const renderSymbolPng = async (name: string, status: BewertungStatus, color: string): Promise<string> => {
  const canvas = document.createElement('canvas')
  canvas.width = RENDER_SIZE
  canvas.height = RENDER_SIZE
  const ctx = canvas.getContext('2d')!

  if (isFilledSymbol(name)) {
    drawDisc(ctx, color, RENDER_SIZE)
    return canvas.toDataURL('image/png')
  }

  try {
    await document.fonts?.load(`400 ${RENDER_SIZE}px "${FONT_FAMILY}"`, name)
  } catch {
    // Font-Loading-API nicht verfügbar — die Breitenprüfung unten fängt das ab.
  }

  ctx.font = `${RENDER_SIZE}px "${FONT_FAMILY}"`
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Greift die Ligatur, ist das Ergebnis ein einzelnes Glyph von rund einer
  // Em-Breite. Wird stattdessen der Name als Text gesetzt, ist er um ein
  // Vielfaches breiter — ein zuverlässigeres Signal als fonts.check(), das
  // auch bei geladener Schrift nichts über die Ligatur aussagt.
  if (ctx.measureText(name).width > RENDER_SIZE * 1.5) {
    drawFallbackCircle(ctx, status, RENDER_SIZE)
  } else {
    ctx.fillText(name, RENDER_SIZE / 2, RENDER_SIZE / 2)
  }

  return canvas.toDataURL('image/png')
}

/** Aufgelöste, direkt renderbare PNG-Data-URLs je Status. */
export type ResolvedBerichtIcons = Record<BewertungStatus, string>

/**
 * Löst die konfigurierten Icons in PNG-Data-URLs auf, die react-pdf (<Image>)
 * und docx (ImageRun) direkt verarbeiten. Einmal pro Export aufrufen und das
 * Ergebnis durch alle Render-Durchgänge reichen.
 */
export const resolveBerichtIcons = async (
  icons: BerichtIcons,
  color: string = BERICHT_ACCENT,
): Promise<ResolvedBerichtIcons> => {
  const entries = await Promise.all(
    (Object.keys(icons) as BewertungStatus[]).map(async (status) => {
      const icon = icons[status]
      const src = icon.kind === 'image'
        ? icon.dataUrl
        : await renderSymbolPng(icon.name, status, color)
      return [status, src] as const
    }),
  )
  return Object.fromEntries(entries) as ResolvedBerichtIcons
}

/** Wandelt eine PNG-Data-URL in die Bytes, die docx' ImageRun erwartet. */
export const dataUrlToBytes = (dataUrl: string): Uint8Array => {
  const binary = atob(dataUrl.split(',')[1] ?? '')
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

// Kantenlänge, auf die hochgeladene Bilder normalisiert werden. Klein genug,
// dass drei Icons die Datenbank nicht spürbar aufblähen, gross genug für
// scharfen Druck bei 12pt.
const UPLOAD_SIZE = 128
export const MAX_ICON_DATA_URL_BYTES = 256 * 1024

/**
 * Liest ein hochgeladenes Bild ein und normalisiert es auf ein quadratisches
 * PNG — unter Wahrung des Seitenverhältnisses, zentriert, mit transparentem
 * Rand. Das vereinheitlicht Format und Grösse in einem Schritt, sodass
 * downstream weder react-pdf noch docx Sonderfälle kennen müssen.
 */
export const normalizeIconImage = async (file: File): Promise<BerichtIcon> => {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'))
    reader.readAsDataURL(file)
  })

  const { canvas } = await rasterizeToSquare(source)
  const dataUrl = canvas.toDataURL('image/png')
  if (dataUrl.length > MAX_ICON_DATA_URL_BYTES) {
    throw new Error('Das Bild ist zu gross. Bitte ein einfacheres Icon verwenden.')
  }
  return { kind: 'image', dataUrl }
}

/** Lädt ein Bild und zeichnet es zentriert, seitenverhältnistreu ins UPLOAD_SIZE-Quadrat. */
const rasterizeToSquare = async (src: string) => {
  const img = new Image()
  img.src = src
  await img.decode()

  const canvas = document.createElement('canvas')
  canvas.width = UPLOAD_SIZE
  canvas.height = UPLOAD_SIZE
  const ctx = canvas.getContext('2d')!
  const scale = Math.min(UPLOAD_SIZE / img.naturalWidth, UPLOAD_SIZE / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, (UPLOAD_SIZE - w) / 2, (UPLOAD_SIZE - h) / 2, w, h)
  return { canvas, ctx }
}

const hexToRgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const
}

/**
 * Macht aus einem mitgelieferten Strichbild (public/bericht-icons) ein Icon in
 * der Akzentfarbe: Deckkraft = Dunkelheit × Quell-Alpha. So wird ein weisser
 * Hintergrund transparent und Graustufen ergeben weiche Kanten statt eines
 * Kastens. Ergebnis ist ein gewöhnliches Bild-Icon — kein eigener DB-Typ.
 */
export const loadPresetIcon = async (src: string, color: string = BERICHT_ACCENT): Promise<BerichtIcon> => {
  const { canvas, ctx } = await rasterizeToSquare(src)
  const [r, g, b] = hexToRgb(color)
  const data = ctx.getImageData(0, 0, UPLOAD_SIZE, UPLOAD_SIZE)
  const px = data.data
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
    px[i + 3] = Math.round((255 - lum) * (px[i + 3] / 255))
    px[i] = r
    px[i + 1] = g
    px[i + 2] = b
  }
  ctx.putImageData(data, 0, 0)
  return { kind: 'image', dataUrl: canvas.toDataURL('image/png') }
}
