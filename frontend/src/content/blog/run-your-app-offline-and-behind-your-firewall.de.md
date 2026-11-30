Eine Laufzeit im Browser hatte immer eine stille Abhängigkeit: das öffentliche Internet. Jede Vorschau holt ihre Pakete von einem CDN. Jeder Reload fragt erneut. Für ein Team in einem regulierten Netz, im Zug oder bei einer Demo in der Messehalle trug „läuft in deinem Browser-Tab“ eine Fußnote: „sofern esm.sh erreichbar ist“.

Diese Version streicht die Fußnote. Außerdem rückt sie mehr Probleme vor die Vorschau, statt sie dahinter zu zeigen, und sie startet ein Projekt aus einem Ordner auf Ihrem Rechner mit einer einzigen Einstellungsdatei.

Wenn Sie die Laufzeit noch nicht kennen, beginnen Sie mit [BuilderForce WebContainers ist Open Source](/blog/builderforce-webcontainers-open-source). Das Folgende setzt voraus, dass Sie mit Builderforce bauen oder die Laufzeit in Ihr eigenes Produkt einbetten.

## Neu laden ohne Netzwerk

Nachdem eine Vorschau einmal geladen wurde, löst ein Reload keine Netzwerkanfragen mehr aus. Die Laufzeit löst jeden Abhängigkeitsbereich in eine exakte Version auf (`react@^18` wird zu `react@18.3.1`) und behält jede Paketantwort mit exakter Version im Cache des Browsers. Ein Bereich, `latest` oder eine Adresse ohne Version wird nie zwischengespeichert, nichts kann also veralten. Ist der Cache nicht verfügbar, etwa in einem privaten Fenster, greift die Laufzeit auf das Netzwerk zurück.

Offline-Demos sind damit keine Probe mehr. Laden Sie das Projekt, solange Sie Verbindung haben, klappen Sie im Zug den Laptop zu und wieder auf.

## Pakete aus der eigenen Infrastruktur

Für manche Teams reicht der Cache nicht. Der erste Ladevorgang ist immer noch eine Anfrage an ein öffentliches CDN, und in einem abgeschotteten oder regulierten Netz ist genau diese Anfrage das Problem.

Die Laufzeit enthält jetzt einen Referenz-Paketproxy. Er holt Pakete aus der npm-Registry (oder Ihrem eigenen Mirror), wandelt jedes in ein ES-Modul um und liefert es von einem Server aus, den Sie selbst betreiben. Richten Sie die Laufzeit darauf aus, und nichts erreicht ein öffentliches CDN.

```bf-figure
{
  "kind": "compare",
  "title": "Woher ein Paket kommt",
  "columns": [
    { "title": "Standard", "hue": "muted", "items": ["Die Vorschau fragt ein öffentliches CDN", "Schnell und ohne Einrichtung", "Braucht ausgehenden Zugriff auf dieses CDN", "Hinter einer strengen Firewall keine Option"] },
    { "title": "Ihr eigener Proxy", "hue": "run", "items": ["Die Vorschau fragt Ihren Server", "Pakete liegen auf Ihrer Platte im Cache", "Nur Ihr Server spricht mit der Registry", "Nichts erreicht ein öffentliches CDN"] }
  ],
  "caption": "Gleiche Vorschau, gleiche Pakete. Geändert hat sich nur die Adresse, die die Laufzeit fragt. Den Referenzserver starten Sie mit bfwc-package-proxy, oder Sie rufen ihn aus Ihrem eigenen Framework auf."
}
```

Es ist derselbe Paket-Cache-Gedanke wie zuvor, nur innerhalb Ihres Perimeters.

## Probleme zeigen sich, bevor die Vorschau läuft

Die Typprüfung lief schon im Browser. Zwei Dinge sind neu.

**Lint.** Aktivieren Sie ihn im Check-Worker, und ESLint läuft nach der Typprüfung mit der Flat-Config Ihres Projekts. Die Meldungen erscheinen in derselben Liste wie die Typfehler, mit der Regel markiert. Ein Panel und eine Agentenschleife decken also beides ab.

**Komponenten.** Eine `.vue`- oder `.svelte`-Datei mit TypeScript-Skript wird jetzt ebenfalls geprüft. Fehler werden in Zeile und Spalte innerhalb der Komponente gemeldet, und ein Import der Komponente ist mit ihren echten Props typisiert statt mit `any`. (Vue-Templates werden noch nicht typgeprüft.)

```bf-figure
{
  "kind": "flow",
  "title": "Was Sie erreicht, bevor Sie auf Run drücken",
  "steps": [
    { "label": "Typen", "note": "TypeScript über Ihre tsconfig, jetzt auch mit den Skripten in .vue- und .svelte-Dateien.", "hue": "prove" },
    { "label": "Lint", "note": "ESLint mit Ihrer Flat-Config, im selben Check-Worker. Aus, bis Sie ihn einschalten.", "hue": "prove" },
    { "label": "Vorschau", "note": "Erst danach läuft die App, und ein verbleibender Fehler ist ein Laufzeitfehler.", "hue": "make" }
  ],
  "caption": "Ein Bericht, ein Ort zum Lesen, und derselbe Bericht geht an den Agenten zurück, der den Code geschrieben hat."
}
```

Zwei Lücken im Build wurden nebenbei geschlossen. Ein Projekt, das in seiner Vite-Konfiguration mehrere Seiten auflistet, baut jetzt jede davon in einem Durchgang, einschließlich Inline-Modulskripten, mit gemeinsamem Code in gemeinsamen Chunks. Und Svelte-5-Rune-Module (`counter.svelte.ts`, `store.svelte.js`) werden kompiliert.

## Eine vollständigere Node-Laufzeit

Manche Programme scheiterten früher an einer Einschränkung, nicht an einem Fehler im Programm. Mehrere davon sind weg.

- **Node-Programme können WebSockets anwählen.** Der `ws`-Client und das globale `WebSocket` funktionieren, gegen Server, die in derselben Laufzeit laufen.
- **Importzyklen verhalten sich wie in Node.** ES-Modul-Importe sind Live-Bindungen, ein Zyklus, der einen Wert liest, bevor das andere Modul fertig ist, sieht also nicht mehr `undefined`.
- **`execSync` und `spawnSync` funktionieren**, wenn Ihre Hostseite cross-origin-isoliert ist. Das ist optional. Die Laufzeit verlangt Isolation weiterhin nie und setzt diese Header nie für Sie. Auf einer nicht isolierten Seite lösen die Aufrufe einen klaren Fehler aus, der sagt, was fehlt.
- **Installationsskripte können laufen.** `npm install --no-ignore-scripts` führt `postinstall` aus, auf Wunsch beschränkt auf die Pakete, die Sie nennen. Ohne Ihre Anweisung bleiben sie aus.
- **Ein rein nativ verfügbares Paket sagt Ihnen, was zu tun ist.** Wer `sharp` oder `better-sqlite3` installierte, hatte danach etwas Kaputtes. Jetzt nennt die Meldung das Paket und schlägt eine WebAssembly-Alternative vor.

Die Shell hat `fg` und `bg` (Jobsteuerung) und `$(( ))`-Arithmetik bekommen, damit die Skripte einer README so laufen, wie sie dort stehen.

## Ein lokales Projekt aus einem Manifest starten

`bfwc-launch` startet ein Projekt aus einem Ordner auf Ihrem Rechner, gesteuert von `.builderforce/builderforce.json`:

```json
{
  "version": 1,
  "name": "shop",
  "services": { "web": { "runtime": "node", "command": "npm run dev" } },
  "setup": ["npm install"],
  "startPage": "/index.html",
  "ingress": { "proxies": [{ "path": "/api", "target": "http://127.0.0.1:4000" }] },
  "egress": ["https://api.example.com"],
  "cdnPins": ["react@^18.3.0"]
}
```

```bf-figure
{
  "kind": "screen",
  "frame": "Was das Manifest einrichtet",
  "ratio": 1.7,
  "regions": [
    { "label": "Setup-Schritte", "note": "Laufen der Reihe nach vor dem Start; der erste Fehler bricht den Start ab", "x": 3, "y": 8, "w": 30, "h": 36, "hue": "build" },
    { "label": "Ihre App", "note": "Öffnet sich auf der gewählten Startseite", "x": 36, "y": 8, "w": 36, "h": 36, "hue": "make" },
    { "label": "/api-Proxy", "note": "Same-Origin, zu einem Dienst auf Ihrem Rechner", "x": 75, "y": 8, "w": 22, "h": 36, "hue": "run" },
    { "label": "Egress-Prüfungen und CDN-Pins", "note": "Nur die Ursprünge, die Sie nennen; die Versionen, die Sie festlegen", "x": 3, "y": 50, "w": 94, "h": 18, "hue": "prove" },
    { "label": "Statischer Fallback", "note": "Kein Manifest? Der Ordner wird als Website ausgeliefert", "x": 3, "y": 74, "w": 94, "h": 18, "hue": "muted", "style": "ghost" }
  ],
  "caption": "Setup, Startseite, API-Proxy, Egress-Liste und Versions-Pins stehen in einer Datei. Ganz ohne Datei öffnet sich der Ordner trotzdem als statische Website."
}
```

Standardmäßig lauscht der Launcher nur auf Ihrem eigenen Rechner, und seine Steuer-Endpunkte brauchen ein Token, das für jeden Start neu erzeugt wird. Mit `--lan` öffnen Sie die App auf Ihrem Telefon im selben Netzwerk. Das ist der echte Test für ein Layout, und er ist jetzt ein einziges Flag. Beim Einschalten erscheint eine Warnung, und danach muss jede Anfrage auf jedem Ursprung das Start-Token tragen. Alles andere bekommt ein 403.

## Was der Start kostet

Ein Prozess in einem großen Projekt kostete früher mehr, je mehr Dateien das Projekt hatte. Gemessen auf einem Ryzen 7 7735HS, mit eingeschaltetem Warm-Spare-Worker:

```bf-figure
{
  "kind": "compare",
  "title": "Ein wiederholter Prozessstart, nach Projektgröße",
  "columns": [
    { "title": "Ohne den Warm-Spare-Worker", "hue": "muted", "items": ["100 Dateien: 3 ms", "1.000 Dateien: 19 ms", "10.000 Dateien: 199 ms"] },
    { "title": "Mit dem Warm-Spare-Worker", "hue": "good", "items": ["100 Dateien: 0,39-0,66 ms", "1.000 Dateien: 0,39-0,66 ms", "10.000 Dateien: 0,39-0,66 ms"] }
  ],
  "caption": "Unabhängig von der Projektgröße. Eine Anfrage von der Seite an einen Server in der Laufzeit braucht unter 1 ms für den Hin- und Rückweg, eine 16-Byte-WebSocket-Runde 0,18 ms. Gemessen mit den Benchmark-Skripten des Projekts; Ihre Hardware wird abweichen."
}
```

Eine Zeit bis zur ersten Next.js-Seite haben wir nicht gemessen, deshalb nennen wir keine.

## Wo es in der Methode sitzt

Builderforce folgt einem Bogen, **Idee → Make → Run → Measure**, und jede Phase durchläuft [Lesen, Beweisen, Bauen](/blog/read-prove-build-the-inner-loop).

```bf-figure
{
  "kind": "flow",
  "title": "Wo welche Fähigkeit landet",
  "steps": [
    { "label": "Beweisen", "note": "Lint und Komponentenprüfung verlegen Fehler vor die Vorschau, damit ein Beweis schnell und billig scheitert.", "hue": "prove" },
    { "label": "Bauen", "note": "Mehrseitige Builds, Rune-Module und eine vollständigere Node-Laufzeit sorgen dafür, dass die gebaute App die gemeinte App ist.", "hue": "build" },
    { "label": "Run", "note": "Offline-Reloads, Ihr eigener Paketproxy und der lokale Launcher bringen die Laufzeit dorthin, wo Ihre Einschränkungen liegen.", "hue": "run" }
  ],
  "caption": "Die Laufzeit ist eine Fähigkeit für Make und Run. Diese Änderungen erweitern, wo sie laufen darf und was sie unterwegs auffängt."
}
```

Die Arbeit landet überwiegend in **Run**, der Phase, in der eine Idee auf die Einschränkungen anderer trifft: eine Firewall, ein Telefon, eine wacklige Verbindung, eine Sicherheitsprüfung. Eine Laufzeit, die das öffentliche Internet braucht, scheitert an dieser Phase, bevor es das Produkt tut. Die Prüfungen gehören zu **Beweisen**, denn der billigste Beweis ist der, der scheitert, bevor etwas läuft. Die Build- und Node-Korrekturen sind **Bauen**, und sie beseitigen die Überraschungen „läuft in Node, nicht im Tab“, die das Vertrauen in die Vorschau untergraben haben.

## Was Sie heute damit tun können

- **Ohne Verbindung vorführen**, nach einem einzigen Ladevorgang.
- **Die Laufzeit in Ihrem Netz betreiben**, indem Sie sie auf Ihren eigenen Paketproxy ausrichten.
- **Lint- und Komponentenfehler sehen**, im selben Bericht wie Ihre Typfehler und in der Schleife des Agenten.
- **Eine mehrseitige Website bauen** und Svelte-5-Rune-Module verwenden.
- **Ein Projekt auf dem Telefon öffnen** mit `bfwc-launch --lan`.

Frühere Beiträge decken den Rest ab: [eine Full-Stack-App in einem Tab](/blog/your-full-stack-app-now-runs-in-your-browser-tab), [warum eine leere Vorschau sich jetzt erklärt](/blog/a-blank-preview-now-tells-you-why), [Agenten, die ihren eigenen Code ausführen](/blog/agents-that-run-their-own-code), [Agenten, die in Ihrer App laufen](/blog/agents-that-run-inside-your-app) und [die IDE im Browser](/blog/in-browser-ide-and-collaboration).

---

[Zur Seite der Laufzeit](/open-source/builderforce-webcontainers) oder [öffnen Sie ein Canvas](/create) und lassen Sie etwas laufen.
