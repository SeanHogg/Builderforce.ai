Ein Agent steckt mitten in einer Änderung. Er hat die Dateien gelesen, die er braucht, die Bearbeitung geplant, und jetzt will er Ihre Testsuite ausführen. Sie möchten eine Minute, um sich anzusehen, was er bisher getan hat. Bis heute gab es dafür genau einen Button, **Stopp**, und Stopp beendet den Lauf. Der Plan, der Kontext, den er aufgebaut hatte, und seine Position in der Arbeit waren weg, und um sie zurückzubekommen, musste man von vorn beginnen.

Das Mockup der Agent World hatte schon immer bei jedem Agenten einen Pause-Chip neben Folgen gezeichnet. Wir hatten ihn absichtlich nicht ins Produkt übernommen, weil kein Host einen Lauf tatsächlich anhalten konnte, und wir zeigen keinen Button, der nichts tut. Diese Lücke ist jetzt geschlossen.

## Was Pause macht

Pause hält einen Lauf an seiner **nächsten sicheren Schrittgrenze** an: in der Lücke zwischen einem Modellzug und dem nächsten oder zwischen einem Tool-Aufruf und dem nächsten. Ein Tool-Aufruf oder eine gestreamte Antwort wird dabei nie mittendrin abgeschnitten. Läuft gerade ein Befehl, wenn Sie Pause drücken, wird der Befehl zu Ende ausgeführt, und der Lauf wartet, bevor er den nächsten startet. **Fortsetzen** macht genau an dieser Stelle weiter, ohne etwas zu wiederholen und ohne etwas zu verlieren.

```bf-figure
{
  "kind": "flow",
  "title": "Wo ein Lauf angehalten werden kann",
  "steps": [
    { "label": "Modellzug", "note": "Das Modell antwortet oder fordert Tools an. Eine jetzt gedrückte Pause greift, sobald die Antwort fertig ist.", "hue": "idea" },
    { "label": "Schrittgrenze", "note": "Nichts ist in Arbeit, also wartet der Lauf hier, bis Sie Fortsetzen drücken.", "hue": "accent", "tag": "hier angehalten" },
    { "label": "Tool-Aufruf", "note": "Ein Tool läuft bis zum Ende. Bevor das nächste Tool startet, prüft der Lauf erneut.", "hue": "make" },
    { "label": "Schrittgrenze", "note": "Dieselbe Prüfung, vor jedem Tool und vor jedem Modellzug.", "hue": "accent", "tag": "oder hier" }
  ],
  "caption": "Der Lauf prüft an genau einer Stelle auf eine Pause: in der Agentenschleife, die jede Oberfläche nutzt. Der Web-Chat, der Canvas und die VS Code-Erweiterung verhalten sich alle gleich, weil sie alle durch diese Schleife laufen."
}
```

Zwei Regeln machen die Funktion sicher:

- **Stopp hat immer Vorrang.** Ein pausierter Lauf, den Sie stoppen, endet sauber. Er wartet nicht auf ein Fortsetzen, das nie kommt, und jeder geplante Tool-Aufruf erhält eine Antwort „gestoppt“, sodass der Gesprächsverlauf vollständig bleibt.
- **Eine Pause gilt für das ganze Team.** Ein Agent, der Arbeit an Sub-Agenten delegiert hat, wird zusammen mit ihnen pausiert, und Fortsetzen gibt sie gemeinsam wieder frei. Ein Sub-Agent, der startet, während sein übergeordneter Agent pausiert ist, startet ebenfalls pausiert.

## Wo Sie sie finden

```bf-figure
{
  "kind": "compare",
  "title": "Eine Steuerung, auf jeder Oberfläche, die einen laufenden Agenten zeigt",
  "columns": [
    { "title": "Chat- und Canvas-Eingabefeld", "hue": "make", "items": ["Pause sitzt neben Stopp, solange ein Lauf aktiv ist", "Während der Lauf angehalten ist, wird daraus Fortsetzen", "Derselbe Button im VS Code-Chat"] },
    { "title": "Agent World", "hue": "idea", "items": ["Ein Pause- / Fortsetzen-Chip in der Aktionsleiste jedes arbeitenden Agenten", "Ein pausierter Agent steht still, mit gesenktem Kopf und einem Pausiert-Tag", "Seine Spur in der Zeitleiste zeigt, wann er pausiert wurde"] }
  ],
  "caption": "Jede Oberfläche ruft dasselbe Pause-Verb im Lauf-Store auf. In VS Code sendet das Panel es an den Extension Host, wo der Lauf tatsächlich ausgeführt wird, genau wie bei Stopp."
}
```

Bei einem Lauf, den Pause nicht anhalten kann, sehen Sie den Button nicht. Ein Zug, den ein externer lokaler Agent beantwortet (ein ACP-Agent wie Claude Code auf Ihrem Rechner), läuft nicht durch unsere Schleife, daher bietet sein Eingabefeld nur Stopp an. Auch die Workforce-Agenten im Launcher bekommen den Chip nicht.

## Wo sie in der Methode steht

Pause gehört zum dritten Akt, **Bauen**. [Lesen und Beweisen](/blog/read-prove-build-the-inner-loop) kosten nichts und entscheiden, was es wert ist, gebaut zu werden. Beim Bauen geben die Agenten Ihr Budget aus. Agenten beim Bauen zuzusehen, nützt nur, wenn Sie eingreifen können, ohne wegzuwerfen, was sie schon getan haben. Vor dieser Änderung gab es nur zwei Möglichkeiten: einen Lauf zu Ende laufen lassen oder ihn beenden. Jetzt gibt es eine dritte: ihn anhalten, ansehen, was er getan hat, und entscheiden.

## Was Sie heute damit tun können

- **Die Arbeit zwischendurch prüfen.** Pausieren Sie, bevor der Agent Ihre Tests ausführt oder pusht, lesen Sie den Diff und setzen Sie dann fort.
- **Ein ganzes Review-Team auf einmal pausieren.** Wenn Sie den übergeordneten Agenten pausieren, wird jeder Reviewer angehalten, den er gestartet hat, und Fortsetzen gibt sie gemeinsam frei.
- **Aus der 3D-Welt heraus pausieren.** Wählen Sie in der Agent World einen Agenten aus, drücken Sie Pause in seiner Aktionsleiste, und seine Spur in der Zeitleiste zeigt, wie lange er angehalten war.

---

**Weiterlesen:** [Der Canvas ist die Agent World](/blog/the-canvas-is-the-agent-world) · [Führen Sie die App aus, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas)

[Öffnen Sie einen Canvas](/create), starten Sie einen Agenten und drücken Sie Pause, während er arbeitet.
