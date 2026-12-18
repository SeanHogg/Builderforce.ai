Ihre App hat einen Server. Irgendwo im Projekt liegt eine `server.js`, die Express startet, oder eine kleine Hono-App, mit `GET /api/todos`, `POST /api/todos` und einer `/api/todos/:id` für den Eintrag, den Sie gerade bearbeiten. In der Vorschau hat alles funktioniert: Die Seite hat die API aufgerufen, und die API hat geantwortet.

Dann haben Sie auf Veröffentlichen gedrückt, und bis jetzt ging dabei nur die statische Website online. Die Seiten luden. Hinter den Aufrufen an `/api` stand nichts. Die Liste blieb leer, das Formular schickte seine Daten ins Leere, und nichts auf dem Bildschirm sagte, warum. Der übliche Ausweg war, einen Server zu mieten, ihn am Laufen zu halten und die Website darauf zu zeigen, oder das Backend von Hand neu zu schreiben.

Beides ist nicht mehr nötig. Builderforce liest jetzt Ihren Server, und wenn Sie die Umwandlung im Veröffentlichen-Panel anwenden, bringt es die API zusammen mit der Website online.

## Was passiert, wenn Sie die Umwandlung anwenden

```bf-figure
{
  "kind": "flow",
  "title": "Von einem selbst geschriebenen Server zu einer gehosteten API",
  "steps": [
    { "label": "Lesen", "note": "Builderforce findet den Express- oder Hono-Server in Ihrem Projekt und listet die Routen auf, die er deklariert, einschließlich eingehängter Router und Basispfade.", "hue": "read" },
    { "label": "Umwandeln", "note": "Jede Route, die sich sicher umwandeln lässt, wird zu einem gehosteten Handler. Pfade mit Parametern wie /todos/:id funktionieren.", "hue": "make" },
    { "label": "Freigeben", "note": "Jede umgewandelte Route wird Ihnen als der Handler gezeigt, der aus ihr entstanden ist, zusammen mit den Anmeldeprüfungen, die davor gefunden wurden. Sie geht live, sobald Sie sie freigeben.", "hue": "prove", "tag": "Sie entscheiden" },
    { "label": "Live", "note": "Ihre veröffentlichte Website beantwortet ihre eigenen API-Aufrufe, ohne einen eigenen Server dahinter.", "hue": "run", "tag": "auf der Plattform" }
  ],
  "caption": "Die Umwandlung läuft, wenn Sie sie im Veröffentlichen-Panel anwenden, auf dem Code, den Sie tatsächlich haben. An Ihrem Projekt muss vorher nichts geändert werden."
}
```

**Ihre Daten bekommen eigene Sammlungen.** Wenn eine Route Datensätze liest oder speichert, nutzt ihr Handler die eigenen, getrennten `srv-`-Sammlungen Ihrer Website, die die Umwandlung dafür anlegt. Es sind nicht die Sammlungen, in die die Formulare Ihrer Website schreiben, aber sie haben dieselben Grenzen wie Formulare: dieselbe Größenbeschränkung für das Gespeicherte und dasselbe tägliche Schreibkontingent pro Sammlung. Ein Handler kann das Budget einer Sammlung nicht schneller verbrauchen als ein Formular, und er erreicht nur die Sammlungen seiner eigenen Website.

**Jede umgewandelte Route geben Sie frei, bevor sie läuft.** Keine umgewandelte Route geht auf Vertrauen live, auch keine statische, die bloß antwortet. Das Veröffentlichen-Panel zeigt den Handler, der für jede Route erzeugt wurde, und die Anmeldeprüfungen, die davor gefunden wurden. Eine Route ohne solche Prüfung wird markiert, denn sobald sie live ist, ist sie öffentlich. Auch Handler, die ein Agent schreibt, warten auf Ihre Freigabe. Die Umwandlung wenden Sie selbst an, indem Sie im Veröffentlichen-Panel auf Anwenden (und veröffentlichen) klicken; von allein wird nichts umgewandelt.

## Nicht umgewandelte Routen stehen in der Liste, mit Begründung

Manchen Server-Code kann eine Regel nicht in einen gehosteten Handler verwandeln, und mancher kann auf einer gehosteten Website überhaupt nicht laufen. Builderforce rät in keinem der beiden Fälle. Jede dieser Routen steht mit ihrer Begründung im Veröffentlichen-Panel, und keine von ihnen hält den Rest Ihrer App vom Veröffentlichen ab.

```bf-figure
{
  "kind": "screen",
  "frame": "Veröffentlichen-Panel — Server",
  "ratio": 1.5,
  "regions": [
    { "label": "Per Regel umgewandelt", "note": "GET /api/todos und POST /api/todos, jeweils als Handler, und ebenso ein statisches GET /api/health", "x": 4, "y": 8, "w": 58, "h": 36, "hue": "make" },
    { "label": "Warten auf Ihre Freigabe", "note": "Jede umgewandelte Route, wie GET und POST /api/todos, mit dem erzeugten Handler daneben und einer Warnung bei jeder Route, die öffentlich sein wird", "x": 66, "y": 8, "w": 30, "h": 36, "hue": "prove" },
    { "label": "Nicht umgewandelt, mit Begründung", "note": "Websocket, Hintergrund-Timer, Datenbanktreiber: Diese gehen nie an den Agenten", "x": 4, "y": 50, "w": 58, "h": 34, "hue": "muted" },
    { "label": "Mit Agent umwandeln", "note": "Schlägt Handler für das vor, was eine Regel nicht umwandeln konnte, etwa GET /api/todos/:id, Middleware oder Berechnungen", "x": 66, "y": 50, "w": 30, "h": 34, "hue": "idea" },
    { "label": "Veröffentlichen", "x": 4, "y": 88, "w": 92, "h": 8, "hue": "accent" }
  ],
  "caption": "Alles zu Ihrem Server steht an einer Stelle, direkt neben dem Veröffentlichen-Button. Eine nicht umgewandelte Route ist eine Zeile mit Begründung, keine gescheiterte Veröffentlichung."
}
```

Die Begründungen sind klar. Eine Route, die zuerst **Middleware** ausführt, etwa eine Anmeldeprüfung oder eine Validierung der Anfrage, wird nicht per Regel umgewandelt, denn nur die letzte Funktion umzuwandeln würde eine geschützte Route als öffentliche veröffentlichen. Ein Aufruf eines anderen Dienstes wird nur dann per Regel umgewandelt, wenn er an eine Aktion eines Connectors geht, den Ihr Workspace verbunden hat: Er wird zu einem Aufruf über dieses verbundene Konto und wartet wie jede umgewandelte Route auf Ihre Freigabe. Ein Aufruf an jede andere Adresse oder an eine URL, die erst zur Laufzeit der Route entsteht, echte Berechnungen oder ein Kontrollfluss, dem eine Regel nicht folgen kann, werden nicht per Regel umgewandelt; diese Route bleibt für den Agenten. Mancher Code kann auf einer gehosteten Website nie laufen, egal was man mit ihm macht: **Websockets**, **Hintergrund-Timer**, **Kindprozesse**, **native Module** und **Datenbanktreiber**. Diese Routen gehen nie an den Agenten. Sie bleiben in der Liste, damit Sie stets wissen, was Ihre veröffentlichte API nicht tut.

## Mit Agent umwandeln

Für die Routen, die eine Regel nicht umwandeln konnte, drücken Sie **Mit Agent umwandeln**. Ein Agentenlauf liest diese Routen und schlägt für jede einen Handler vor. Sie prüfen jeden Vorschlag und geben die frei, die Sie haben möchten. Nichts, was der Agent schreibt, geht ohne diese Freigabe live, und alles, was Sie ablehnen, bleibt wie zuvor mit seiner Begründung in der Liste. Routen, die auf einer gehosteten Website nie laufen können, gehen nicht an den Agenten, und **Mit Agent umwandeln** ist für Projekte, die von einem Repository gestützt werden, nicht verfügbar.

```bf-figure
{
  "kind": "compare",
  "title": "Eine App mit Server veröffentlichen",
  "columns": [
    { "title": "Bisher", "hue": "muted", "items": ["Die Vorschau führt Ihren Server aus", "Veröffentlichen bringt die statische Website online", "Jeder API-Aufruf auf der Live-Website schlägt fehl", "Sie mieten einen Server oder schreiben das Backend neu", "Nichts sagt Ihnen, welcher Teil fehlt"] },
    { "title": "Jetzt", "hue": "run", "items": ["Das Veröffentlichen-Panel liest Ihren Express- oder Hono-Server", "Umwandelbare Routen werden zu gehosteten Handlern, sobald Sie sie anwenden", "Daten liegen in den eigenen `srv-`-Sammlungen Ihrer Website, mit denselben Grenzen wie ihre Formulare", "Sie geben jede umgewandelte Route frei und sehen, welche öffentlich sein werden", "Der Rest steht mit Begründung in der Liste, und ein Agent kann ihn vorschlagen"] }
  ],
  "caption": "Der Unterschied, den ein Besucher sieht: Die veröffentlichte App tut, was die Vorschau getan hat."
}
```

## Was es Sie kostet

Nichts zusätzlich. Es gibt keinen separaten Server zu mieten, keinen Container wach zu halten und kein Deployment pro App zu bezahlen. Ihre API läuft als Handler auf der Plattform, die Ihre Website ohnehin hostet. Die App aus der Vorschau und die App unter Ihrer Adresse sind also eine App, zum Preis einer statischen Website.

Und es ist keine Einbahnstraße. Umgewandelte Handler werden mit Ihrer App auf selbst gehostete Ziele exportiert. Wenn Sie das Projekt auf Ihre eigene Infrastruktur mitnehmen, kommt die API, die Sie freigegeben haben, mit.

## Wo es in der Methode steht

Builderforce verkauft einen Bogen: **Idee → Bauen → Betreiben → Messen → Reichweite**. Die Schleife, die von der Idee ins Bauen führt, heißt [Lesen, Beweisen, Bauen](/blog/read-prove-build-the-inner-loop): die Idee lesen, den günstigsten Beweis wählen, der sie zu Fall bringen könnte, und erst dann bauen. Diese Änderung betrifft den nächsten Schritt. Sie schaltet **Betreiben** für jede App frei, die einen eigenen Server hat.

```bf-figure
{
  "kind": "flow",
  "title": "Die Phase, die das freischaltet",
  "steps": [
    { "label": "Idee", "note": "Die Idee lesen und den Beweis wählen", "hue": "idea" },
    { "label": "Bauen", "note": "Die App samt Server bauen und in der Vorschau arbeiten sehen", "hue": "make" },
    { "label": "Betreiben", "note": "Veröffentlichen, und die API läuft mit", "hue": "run", "tag": "freigeschaltet" },
    { "label": "Messen", "note": "Den Beweis an der Zahl messen, die ihn stoppen würde", "hue": "measure" }
  ],
  "caption": "Bisher blieb eine App mit Server beim Bauen stehen, sobald sie die Vorschau verließ."
}
```

Warum Betreiben hier zählt, zeigt der Katalog der Beweise. Von den acht Wegen, eine Idee zu beweisen, veröffentlichen sechs etwas unter einer Adresse, die Menschen öffnen können: ein Rauchtest, ein Wizard of Oz, ein Machbarkeitsnachweis, ein Pilot, eine Telefonleitung und ein Live-System. Die meisten davon sind eine App mit Backend. Eine Anmeldung, die nichts speichert, oder ein Pilot mit leerer Liste beweist nichts, und ein Beweis, der nie echte Menschen erreicht, erreicht auch nie [Messen](/blog/grade-the-proof-and-close-the-loop), wo seine Abbruchbedingung bewertet wird. Erst wenn der Server online ist, können diese sechs Beweise wirklich laufen.

## Was Sie heute tun können

- **Eine Express- oder Hono-App so veröffentlichen, wie sie ist**, und ihre API auf Ihrer veröffentlichten Website antworten lassen.
- **Routenparameter nutzen**, etwa `/api/todos/:id`; eine Suche nach ID wie diese geht an den Agenten.
- **Daten speichern und lesen** über die eigenen `srv-`-Sammlungen Ihrer Website, mit den Grenzen, die Sie von ihren Formularen kennen.
- **Jede umgewandelte Route freigeben**, nachdem Sie den Handler gesehen haben, der aus ihr wurde, und ob eine Anmeldeprüfung sie schützt.
- **Sehen, was nicht umgewandelt wurde und warum**, ohne dass das die Veröffentlichung blockiert.
- **Einen Agenten den Rest vorschlagen lassen** und bei jedem Vorschlag das letzte Wort behalten.
- **Es mitnehmen**: Umgewandelte Handler lassen sich auf selbst gehostete Ziele exportieren.

---

**Weiterlesen:** [Die App ausführen, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas) · [Die App auf Ihrer Leinwand ist jetzt ein echtes Projekt](/blog/your-canvas-app-is-a-real-project) · [Lesen, Beweisen, Bauen](/blog/read-prove-build-the-inner-loop)

[Öffnen Sie einen Canvas](/create), bauen Sie etwas mit einem Server darin, und veröffentlichen Sie es.
