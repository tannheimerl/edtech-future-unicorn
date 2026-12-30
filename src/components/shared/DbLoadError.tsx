import { Icon } from '@/components/ui/Icon'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/EmptyState'

type DbLoadErrorProps = {
  /** Pfad der konfigurierten, aber fehlenden DB-Datei (`missingDbPath` aus useData). */
  missingPath: string | null
  onRetry: () => void
  /** Wo man eine andere Datenbank wählt, z. B. „unter Einstellungen › Datenbank“. */
  ortHinweis: string
  size?: 'md' | 'lg'
}

// Ladefehler der Datenbank. Fehlt die Datei (Laufwerk getrennt, OneDrive noch
// nicht synchronisiert), wird bewusst keine leere Datenbank angelegt — die
// Lehrperson sieht den Pfad und kann nach dem Verbinden erneut laden.
export const DbLoadError = ({ missingPath, onRetry, ortHinweis, size }: DbLoadErrorProps) => (
  <EmptyState
    size={size}
    icon={<Icon name="cloud_off" size={24} className="text-accent-foreground" />}
    title={missingPath ? 'Datenbank nicht gefunden' : 'Daten konnten nicht geladen werden'}
    description={
      missingPath ? (
        <>
          Lezio findet die Datenbank-Datei nicht:{' '}
          <span className="break-all font-medium text-foreground">{missingPath}</span>
          <br />
          Ist das Laufwerk bzw. OneDrive verbunden? Danach „Erneut laden“. Eine andere Datenbank wählst du {ortHinweis}.
        </>
      ) : (
        `Die lokale Datenbank konnte nicht geöffnet werden. Prüfe den Speicherort ${ortHinweis}.`
      )
    }
    action={
      <Button variant="secondary" onClick={onRetry}>
        Erneut laden
      </Button>
    }
  />
)
