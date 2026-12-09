Wer mit einem Starter-Kit beginnen oder einen Befehl ausführen wollte, musste in die Desktop-App wechseln. Im Web passierte beim Tippen von `/` im Composer nichts. Die Idee lag auf Ihrer Canvas, das gewünschte Kit existierte, und der kürzeste Weg dazwischen führte durch ein anderes Fenster.

Diese Lücke ist geschlossen. Die `/`-Befehle funktionieren jetzt im Web-Composer: im Brain-Panel, in Studio und auf der Creation Canvas.

## Tippen Sie `/` und sehen Sie, was möglich ist

Tippen Sie `/`, und eine Vorschlagsliste mit den verfügbaren Befehlen öffnet sich. Die Prompt-Optionen haben außerdem einen Reiter **Aktionen**, damit Sie einen Befehl finden, ohne seinen Namen zu kennen. `/help` listet alles auf.

```bf-figure
{
  "kind": "screen",
  "frame": "Die Creation Canvas, mit / im Prompt",
  "ratio": 1.62,
  "regions": [
    { "label": "Ihr Board", "note": "Die Idee, an der Sie arbeiten, unverändert", "x": 4, "y": 8, "w": 92, "h": 52, "hue": "idea" },
    { "label": "Befehlsvorschläge", "note": "/starter-kit, /help und die übrigen, beim Tippen gefiltert", "x": 22, "y": 50, "w": 56, "h": 26, "hue": "make" },
    { "label": "Prompt", "note": "/ starter-kit react-node", "x": 22, "y": 82, "w": 56, "h": 12, "hue": "accent" }
  ],
  "caption": "Der Prompt sitzt auf der Canvas unten mittig. Die Befehlsliste öffnet sich direkt darüber, sodass das Board beim Auswählen im Blick bleibt."
}
```

## Eine Zeile von der Idee zum laufenden Start

Der erste Befehl, der im Web live ist, lautet `/starter-kit <kit>`. Auf einem leeren Board erstellt `/starter-kit react-node` eine neue App aus diesem Kit und öffnet sie. Dafür muss kein Modell etwas schreiben: Der Befehl ist deterministisch, also sofort fertig, und liefert jedes Mal dieselbe App.

```bf-figure
{
  "kind": "flow",
  "title": "Von einer Zeile zur geöffneten App",
  "steps": [
    { "label": "Tippen", "note": "/starter-kit react-node im Prompt, auf einem leeren Board", "hue": "idea" },
    { "label": "Erstellen", "note": "Aus dem Kit entsteht eine neue App. Keine Modell-Runde: kein Warten, keine Abweichungen.", "hue": "make" },
    { "label": "Öffnen", "note": "Die App öffnet sich auf dem Board, bereit für Ihre erste Änderung.", "hue": "make", "tag": "auf dem Board" }
  ],
  "caption": "Der Befehl und sein Ergebnis erscheinen im Chatverlauf, sodass Sie sehen, was passiert ist. Beides wird nie an das Modell gesendet."
}
```

Weil der Befehl das Modell nie erreicht, verbrauchen Sie keinen Durchgang und warten auf keinen, um etwas zu erledigen, das nur eine richtige Antwort hat. Heben Sie sich das Modell für das auf, was Urteilsvermögen braucht: was die App als Nächstes tun soll.

## Noch nicht alles ist im Web

Einige Befehle sind im Web noch nicht verfügbar. Sie erscheinen trotzdem in der Liste, ausgegraut, mit dem Grund daneben, zum Beispiel „Vorerst in der Desktop-App verfügbar“. Sie müssen nie raten, ob es einen Befehl gibt.

`/launch`, `/manifest`, `/loc` und `/scan` kommen ins Web. Bis dahin bleiben sie in der Desktop-App.

```bf-figure
{
  "kind": "compare",
  "title": "Desktop und Web, dieselben Befehle",
  "columns": [
    { "title": "Desktop-App", "hue": "muted", "items": ["/ tippen und einen Befehl wählen", "/starter-kit erstellt und öffnet eine App", "/help listet alles auf", "Befehl und Ergebnis im Chat sichtbar"] },
    { "title": "Im Web", "hue": "make", "items": ["/ tippen und einen Befehl wählen", "/starter-kit erstellt und öffnet eine App", "/help listet alles auf", "Befehl und Ergebnis im Chat sichtbar", "Funktioniert im Brain-Panel, in Studio und auf der Canvas"] }
  ],
  "caption": "Dieselben Befehle, dasselbe Verhalten, wo immer Sie mit dem Brain chatten. Befehle, die im Web noch fehlen, sagen das, statt zu verschwinden."
}
```

## Wo es in der Methode sitzt

Das sitzt bei **Make**, dem Schritt von Idea zu Make. Es ist der Startzug des Bauens. Read und Prove sagen Ihnen, ob eine Idee es wert ist, gebaut zu werden; in den ersten Minuten von Build geht am meisten Schwung verloren, denn zwischen einer Idee auf der Canvas und einer laufenden App liegt ein Stück Einrichtung: einen Stack wählen, das Gerüst aufsetzen, die Stelle finden, an der man mit dem Ändern beginnen kann.

`/starter-kit` beseitigt dieses Stück. Sie haben eine Idee auf dem Board, tippen eine Zeile, und auf demselben Board öffnet sich eine laufende App. Ab da richten Sie nicht mehr ein, Sie machen: Bitten Sie um die erste Änderung, sehen Sie sie, und machen Sie weiter. Das ist die Einrichtungslücke, und im Web ist sie jetzt eine Zeile breit.

## Was Sie heute tun können

- **Mit einem Kit starten, ohne den Browser zu verlassen.** `/starter-kit react-node` auf einem leeren Board liefert eine neue App, geöffnet und bereit.
- **Befehle finden, ohne sie auswendig zu kennen.** Tippen Sie `/` oder nutzen Sie den Reiter Aktionen in den Prompt-Optionen.
- **Überall dasselbe Verhalten.** Brain-Panel, Studio, Canvas: dieselben Befehle mit denselben Ergebnissen.
- **Eine klare Spur behalten.** Der Befehl und sein Ergebnis bleiben im Chatverlauf.

---

**Weiterlesen:** [Ein Agententeam aus einem Starter-Kit starten](/blog/start-an-agent-team-from-a-starter-kit) · [Führen Sie die App aus, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas) · [Read, Prove, Build: die innere Schleife](/blog/read-prove-build-the-inner-loop)

[Öffnen Sie eine Canvas](/create) und tippen Sie `/`.
