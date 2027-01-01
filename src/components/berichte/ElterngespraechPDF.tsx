import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import { BERICHT_ACCENT, BERICHT_BORDER } from "@/lib/berichtIcons";
import {
  RILZ_HINWEIS,
  type ElterngespraechDaten,
  type ElterngespraechLernziel,
} from "@/lib/elterngespraech";
import type { DashboardKpi } from "@/lib/statistik";

// Druck-Layout für das Elterngespräch: dieselben Daten wie das
// Bildschirm-Dashboard (`buildElterngespraech`). react-pdf kann kein
// Recharts rendern, daher sind die Balken einfache Rechtecke.

export type ElterngespraechPDFProps = {
  schuelerName: string;
  klasseName: string;
  datum: string;
  auswahl: string;
  daten: ElterngespraechDaten;
};

// ── Palette ───────────────────────────────────────────────────────────────────

const ACCENT = BERICHT_ACCENT;
const TEXT = "#0f172a";
const TEXT_MUTED = "#64748b";
const BORDER = BERICHT_BORDER;
const BG_SOFT = "#f8fafc";
const KIND = ACCENT;
const SCHNITT = "#94a3b8";
const REACHED = "#16a34a";
const PARTIAL = "#d97706";
const NOT_REACHED = "#dc2626";
const PAGE_PAD = 36;

const scoreHex = (pct: number) =>
  pct >= 75 ? REACHED : pct >= 25 ? PARTIAL : NOT_REACHED;

const s = StyleSheet.create({
  page: {
    paddingHorizontal: PAGE_PAD,
    paddingBottom: PAGE_PAD,
    paddingTop: 0,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: TEXT,
  },
  accentStrip: { height: 3, backgroundColor: ACCENT, marginBottom: 20 },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", marginBottom: 2 },
  subtitle: { fontSize: 10, color: TEXT_MUTED, marginBottom: 16 },

  infoRow: { flexDirection: "row", marginBottom: 18 },
  infoField: { flex: 1, marginRight: 8 },
  infoLabel: {
    fontSize: 7.5,
    color: TEXT_MUTED,
    marginBottom: 3,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  infoValue: {
    fontSize: 10.5,
    fontFamily: "Helvetica-Bold",
    borderBottomWidth: 0.75,
    borderBottomColor: BORDER,
    paddingBottom: 4,
  },

  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: ACCENT,
    marginBottom: 8,
  },
  section: { marginBottom: 18 },

  kpiRow: { flexDirection: "row" },
  kpi: {
    flex: 1,
    borderWidth: 0.75,
    borderColor: BORDER,
    borderRadius: 4,
    padding: 8,
    marginRight: 6,
  },
  kpiLast: { marginRight: 0 },
  kpiLabel: { fontSize: 8, color: TEXT_MUTED, marginBottom: 4 },
  kpiValue: { fontSize: 18, fontFamily: "Helvetica-Bold" },
  kpiSchnitt: { fontSize: 8, color: TEXT_MUTED, marginTop: 4 },

  barRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  barLabel: { width: 150, fontSize: 9, paddingRight: 8 },
  barTrackWrap: { flex: 1 },
  barTrack: {
    height: 7,
    backgroundColor: BG_SOFT,
    borderRadius: 2,
    marginBottom: 2,
  },
  barValue: { width: 70, fontSize: 8.5, textAlign: "right", color: TEXT_MUTED },
  legend: { flexDirection: "row", marginBottom: 8 },
  legendItem: { flexDirection: "row", alignItems: "center", marginRight: 12 },
  legendDot: { width: 7, height: 7, borderRadius: 3.5, marginRight: 4 },
  legendText: { fontSize: 8, color: TEXT_MUTED },

  columns: { flexDirection: "row" },
  column: { flex: 1, marginRight: 12 },
  columnLast: { flex: 1 },
  lzRow: {
    flexDirection: "row",
    alignItems: "center",
    borderTopWidth: 0.75,
    borderTopColor: BORDER,
    paddingVertical: 5,
  },
  lzKat: {
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    color: TEXT_MUTED,
    width: 14,
  },
  lzText: { flex: 1, paddingRight: 6 },
  lzLabel: { fontSize: 9 },
  lzKontext: { fontSize: 7.5, color: TEXT_MUTED, marginTop: 1 },
  lzPct: {
    width: 34,
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
  },
  lzSchnitt: { width: 44, fontSize: 8, color: TEXT_MUTED, textAlign: "right" },
  empty: { fontSize: 9, color: TEXT_MUTED },

  footnote: {
    position: "absolute",
    bottom: 20,
    left: PAGE_PAD,
    right: PAGE_PAD,
    fontSize: 7.5,
    color: TEXT_MUTED,
  },
});

const fmt = (v: number | null | undefined, einheit: DashboardKpi["einheit"]) =>
  v == null ? "–" : einheit === "%" ? `${v} %` : String(v);

const KpiInhalt = ({ kpi, label }: { kpi: DashboardKpi; label?: string }) => (
  <>
    <Text style={s.kpiLabel}>{label ?? kpi.label}</Text>
    <Text
      style={[
        s.kpiValue,
        {
          color:
            kpi.wert != null && kpi.einheit === "%" && kpi.skala !== "neutral"
              ? scoreHex(kpi.wert)
              : TEXT,
        },
      ]}
    >
      {fmt(kpi.wert, kpi.einheit)}
    </Text>
    {kpi.schnitt !== undefined && (
      <Text style={s.kpiSchnitt}>Klasse Ø {fmt(kpi.schnitt, kpi.einheit)}</Text>
    )}
  </>
);

const Kpi = ({ kpi, last }: { kpi: DashboardKpi; last: boolean }) => (
  <View style={last ? [s.kpi, s.kpiLast] : s.kpi}>
    <KpiInhalt kpi={kpi} />
  </View>
);

// Erreichung und Bearbeitung der anspruchsvollen Lernziele gehören zusammen:
// eine doppelt breite Box mit gemeinsamem Titel (wie im Dashboard).
const KpiDoppel = ({
  erreichung,
  bearbeitet,
  last,
}: {
  erreichung: DashboardKpi;
  bearbeitet: DashboardKpi;
  last: boolean;
}) => (
  <View style={last ? [s.kpi, s.kpiLast, { flex: 2 }] : [s.kpi, { flex: 2 }]}>
    <Text style={[s.kpiLabel, { fontFamily: "Helvetica-Bold", color: TEXT }]}>
      Anspruchsvolle Lernziele
    </Text>
    <View style={{ flexDirection: "row" }}>
      <View style={{ flex: 1 }}>
        <KpiInhalt kpi={erreichung} label="Erreichung" />
      </View>
      <View style={{ flex: 1, borderLeftWidth: 0.75, borderLeftColor: BORDER, paddingLeft: 8 }}>
        <KpiInhalt kpi={bearbeitet} label="Bearbeitet (versucht)" />
      </View>
    </View>
  </View>
);

const Bar = ({ pct, color }: { pct: number | null; color: string }) => (
  <View style={s.barTrack}>
    {pct != null && pct > 0 && (
      <View
        style={{
          width: `${pct}%`,
          height: 7,
          backgroundColor: color,
          borderRadius: 2,
        }}
      />
    )}
  </View>
);

const LzListe = ({
  rows,
  leer,
}: {
  rows: ElterngespraechLernziel[];
  leer: string;
}) =>
  rows.length === 0 ? (
    <Text style={s.empty}>{leer}</Text>
  ) : (
    <View>
      {rows.map((r) => (
        <View key={r.key} style={s.lzRow} wrap={false}>
          <Text style={s.lzKat}>
            {r.kategorie === "anspruchsvoll" ? "A" : "G"}
          </Text>
          <View style={s.lzText}>
            <Text style={s.lzLabel}>{r.label}</Text>
            {r.kontext ? <Text style={s.lzKontext}>{r.kontext}</Text> : null}
          </View>
          <Text style={[s.lzPct, { color: scoreHex(r.kind) }]}>{r.kind} %</Text>
          {r.schnitt !== null && <Text style={s.lzSchnitt}>Ø {r.schnitt} %</Text>}
        </View>
      ))}
    </View>
  );

// Eine A4-Seite pro Kind — Einzel- und Gesamt-PDF teilen dasselbe Layout.
const ElterngespraechSeite = ({
  schuelerName,
  klasseName,
  datum,
  auswahl,
  daten,
}: ElterngespraechPDFProps) => (
  <Page size="A4" style={s.page}>
    <View style={s.accentStrip} fixed />
    <Text style={s.title}>Lernstand für das Elterngespräch</Text>
    <Text style={s.subtitle}>
      {daten.ohneKlassenvergleich
        ? `Erreichung der Lernziele · ${RILZ_HINWEIS}`
        : "Erreichung der Lernziele im Vergleich zum Klassenschnitt"}
    </Text>

    <View style={s.infoRow}>
      <View style={s.infoField}>
        <Text style={s.infoLabel}>Schüler*in</Text>
        <Text style={s.infoValue}>{schuelerName}</Text>
      </View>
      <View style={s.infoField}>
        <Text style={s.infoLabel}>Klasse</Text>
        <Text style={s.infoValue}>{klasseName}</Text>
      </View>
      <View style={s.infoField}>
        <Text style={s.infoLabel}>Datum</Text>
        <Text style={s.infoValue}>{datum}</Text>
      </View>
      <View style={[s.infoField, { marginRight: 0 }]}>
        <Text style={s.infoLabel}>Auswahl</Text>
        <Text style={s.infoValue}>{auswahl}</Text>
      </View>
    </View>

    <View style={s.section}>
      <Text style={s.sectionTitle}>Überblick</Text>
      <View style={s.kpiRow}>
        {daten.kpis.map((k, i) => {
          const last = i === daten.kpis.length - 1;
          const bearbeitet = daten.kpis.find((x) => x.key === "bearbeitet");
          if (k.key === "bearbeitet" && bearbeitet) return null;
          if (k.key === "anspruchsvoll" && bearbeitet) {
            return <KpiDoppel key={k.key} erreichung={k} bearbeitet={bearbeitet} last={last} />;
          }
          return <Kpi key={k.key} kpi={k} last={last} />;
        })}
      </View>
    </View>

    {daten.vergleich.length > 0 && (
      <View style={s.section}>
        <Text style={s.sectionTitle}>
          {daten.ohneKlassenvergleich
            ? daten.vergleichTitel.replace("Vergleich", "Erreichung")
            : daten.vergleichTitel}
        </Text>
        <View style={s.legend}>
          <View style={s.legendItem}>
            <View style={[s.legendDot, { backgroundColor: KIND }]} />
            <Text style={s.legendText}>{schuelerName}</Text>
          </View>
          {!daten.ohneKlassenvergleich && (
            <View style={s.legendItem}>
              <View style={[s.legendDot, { backgroundColor: SCHNITT }]} />
              <Text style={s.legendText}>Klassenschnitt</Text>
            </View>
          )}
        </View>
        {daten.vergleich.map((v) => (
          <View key={v.id} style={s.barRow} wrap={false}>
            <Text style={s.barLabel}>{v.label}</Text>
            <View style={s.barTrackWrap}>
              <Bar pct={v.kind} color={KIND} />
              {!daten.ohneKlassenvergleich && <Bar pct={v.schnitt} color={SCHNITT} />}
            </View>
            <Text style={s.barValue}>
              {daten.ohneKlassenvergleich
                ? fmt(v.kind, "%")
                : `${fmt(v.kind, "%")} / Ø ${fmt(v.schnitt, "%")}`}
            </Text>
          </View>
        ))}
      </View>
    )}

    <View style={s.columns}>
      <View style={s.column}>
        <Text style={s.sectionTitle}>Stärken</Text>
        <LzListe rows={daten.staerken} leer="Noch keine Stärken erkennbar." />
      </View>
      <View style={s.columnLast}>
        <Text style={s.sectionTitle}>Hier gibt es noch Potenzial</Text>
        <LzListe rows={daten.luecken} leer="Keine offenen Lernziele." />
      </View>
    </View>

    <Text style={s.footnote} fixed>
      Erreichung: erreicht = 100 %, teilweise = 50 %, nicht erreicht und nicht
      bearbeitet = 0 %; noch nicht bewertete Lernziele zählen nicht mit.
      {daten.ohneKlassenvergleich
        ? " Individuelle Lernziele (RILZ): kein Vergleich mit der Klasse."
        : " Klassenschnitt = Durchschnitt der Werte aller Schüler*innen in denselben Prüfungen."}
    </Text>
  </Page>
);

export const ElterngespraechPDF = (props: ElterngespraechPDFProps) => (
  <Document title={`Elterngespräch ${props.schuelerName}`}>
    <ElterngespraechSeite {...props} />
  </Document>
);

// Ein Dokument mit allen übergebenen Elterngesprächen, je Kind eine eigene Seite.
export const GesamtElterngespraechPDF = ({
  berichte,
}: {
  berichte: ElterngespraechPDFProps[];
}) => (
  <Document title="Elterngespräche">
    {berichte.map((b, i) => (
      <ElterngespraechSeite key={i} {...b} />
    ))}
  </Document>
);
