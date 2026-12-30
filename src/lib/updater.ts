import { check } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { ask } from '@tauri-apps/plugin-dialog'
import { toast } from '@/lib/toast'
import { waitForPendingWrites } from '@/lib/drizzle/client'

// Kommentarfelder speichern entprellt (bis 500 ms) — so lange warten, bis auch
// die letzte Eingabe in der Schreib-Warteschlange steht.
const DEBOUNCE_PUFFER_MS = 1000

// Runs once on app start. Logs every step so a failed/errored check is
// visible in devtools instead of silently looking like "no update".
export const checkForUpdate = async (): Promise<void> => {
  let update
  try {
    console.log('[updater] checking for update...')
    update = await check()
  } catch (error) {
    console.error('[updater] check failed', error)
    return
  }

  if (!update) {
    console.log('[updater] no update available')
    return
  }

  console.log(
    `[updater] update available: ${update.version} (current: ${update.currentVersion})`
  )

  try {
    const shouldInstall = await ask(
      `Version ${update.version} ist verfügbar. Jetzt installieren und neu starten?`,
      { title: 'Update verfügbar', kind: 'info' }
    )
    if (!shouldInstall) {
      console.log('[updater] update declined by user')
      return
    }

    let downloaded = 0
    let contentLength = 0
    // Erst herunterladen, dann installieren: Unter Windows beendet install()
    // den Prozess sofort (der Installer übernimmt) — vorher muss alles, was
    // die Lehrperson während des Downloads eingegeben hat, gespeichert sein.
    await update.download((event) => {
      switch (event.event) {
        case 'Started':
          contentLength = event.data.contentLength ?? 0
          console.log(`[updater] download started (${contentLength} bytes)`)
          break
        case 'Progress':
          downloaded += event.data.chunkLength
          console.log(`[updater] downloaded ${downloaded}/${contentLength}`)
          break
        case 'Finished':
          console.log('[updater] download finished')
          break
      }
    })
    toast.success('Update wird installiert – Lezio startet gleich neu.')
    await new Promise((resolve) => setTimeout(resolve, DEBOUNCE_PUFFER_MS))
    await waitForPendingWrites()
    console.log('[updater] pending writes saved, installing')
    await update.install()
    console.log('[updater] update installed, relaunching')
    await relaunch()
  } catch (error) {
    console.error('[updater] download/install failed', error)
    toast.error('Update konnte nicht installiert werden.')
  }
}
