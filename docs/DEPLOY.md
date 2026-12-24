# Server ausliefern (Supabase)

Stand 24.12.2026, siehe D-091. Die GitHub-Integration von Supabase spielt beim Merge **nichts** ein. Nach jedem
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

## Welcher Pull Request braucht was

| Pull Request | Neue Migration               | Function |
| ------------ | ---------------------------- | -------- |
| M5a          | `20261117120000_friends.sql` | ja       |
| M5b          | `20261224120000_online.sql`  | ja       |
| M6           | keine                        | ja       |

Werden mehrere Pull Requests nacheinander gemergt, genügt es, die Schritte einmal nach dem letzten zu machen; der
Probelauf zeigt dann alle neuen Dateien zusammen. Zwischen Merge und Schritt 3 funktionieren neue Teile der App noch
nicht: Bot-Matches melden „neue Version“, Online-Kämpfe eine Fehlermeldung. Es geht dabei nichts verloren.

**Einmalig für M5b:** Im Dashboard unter **Realtime → Settings** muss Realtime eingeschaltet sein. Die Migration legt die
Zugriffsregel dafür selbst an.

## 4. Abmelden und prüfen

```bash
supabase logout
```

Im Dashboard: **Database → Migrations** zeigt die neue Migration, **Edge Functions → api** ist frisch ausgeliefert.
Vercel baut die App beim Merge selbst neu; danach https://rumble-realms.vercel.app in einem privaten Fenster öffnen.
Eine schon installierte App oder ein offener Tab zeigt nach dem Merge von M6 zunächst noch die alte Version: einmal **alle**
Fenster der App schließen und neu öffnen. Ab M6 erscheint stattdessen im Menü „Neue Version bereit“ mit einem Knopf.
