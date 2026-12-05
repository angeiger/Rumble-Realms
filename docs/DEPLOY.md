# Server ausliefern (Supabase)

Stand 17.11.2026, siehe D-091. Die GitHub-Integration von Supabase spielt beim Merge **nichts** ein. Nach jedem
Merge, der etwas unter `supabase/` ändert (neue Migration oder geänderte Function), machst du die folgenden Schritte
im SSH-Terminal der VM. Was ein Merge braucht, steht im Pull Request.

## 1. Anmelden und Stand holen

```bash
cd ~/Rumble-Realms
git checkout main && git pull
supabase login
```

Das Projekt ist schon verknüpft (`supabase link`, Project ID `snkjfqcqtbjarsjlrwcz`). Falls die CLI danach fragt:
`supabase link --project-ref snkjfqcqtbjarsjlrwcz`.

## 2. Migration einspielen (nur wenn der PR eine neue Datei in `supabase/migrations/` hat)

```bash
supabase db push --remote --dry-run   # zeigt nur, was eingespielt würde
supabase db push --remote             # spielt ein, mit Y bestätigen
```

**Immer mit `--remote`.** Ohne `--remote` spielt die CLI 3 in den lokalen Test-Stack der VM ein, nicht ins echte
Projekt. Der Probelauf muss genau die neuen Dateien des PRs zeigen; steht dort etwas anderes, hör auf. Eine
eingespielte Migration lässt sich nicht zurücknehmen.

## 3. Function ausliefern

```bash
supabase functions deploy api --use-api
```

Erst nach der Migration, weil die neue Function die neuen Datenbankfunktionen braucht.

## 4. Abmelden und prüfen

```bash
supabase logout
```

Im Dashboard: **Database → Migrations** zeigt die neue Migration, **Edge Functions → api** ist frisch ausgeliefert.
Vercel baut die App beim Merge selbst neu; danach https://rumble-realms.vercel.app in einem privaten Fenster öffnen.
Eine schon installierte App lädt die neue Version beim nächsten Start (eventuell einmal ganz schließen).
