/**
 * Shown instead of the app when it cannot start, e.g. because a preset file or the CAM config is
 * invalid (validated when the app loads). Plain text in both languages: i18n may not be loaded.
 */
export function StartupError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : String(error);
  return (
    <main className="startup-error" role="alert">
      <h1>Die App konnte nicht starten · The app could not start</h1>
      <pre>{message}</pre>
      <p>
        Bitte die genannte Datei korrigieren und die Seite neu laden. · Please fix the file named
        above and reload the page.
      </p>
    </main>
  );
}
