Sie bitten einen Agenten um eine Änderung. Er schreibt den Code, sagt, die Änderung sei gut, und schließt die Aufgabe. Wer hat sie geprüft?

Lautet die Antwort „dasselbe Modell, das sie geschrieben hat“, gab es kein Review. Es gab ein zweites Lesen durch den Autor, mit denselben blinden Flecken wie beim ersten. Die übliche Abhilfe ist, den Diff in ein anderes Werkzeug zu kopieren und um eine zweite Meinung zu bitten. Das funktioniert, ist aber lästig, und an hektischen Tagen lassen Sie es sein, obwohl es gerade dann zählt.

Daneben gibt es eine kleinere Lücke. Wenn ein Agent etwas erklärt, bekommen Sie oft eine Textwand. Einen Anfrageablauf oder eine Zahlenreihe versteht man als Bild leichter als in sechs Absätzen.

## Ein Tab für Ihre Agenten

Öffnen Sie im VS-Code-Chat die Optionen und wählen Sie den Tab **Agenten**. Drei Dinge stehen dort beisammen.

```bf-figure
{
  "kind": "screen",
  "frame": "Der Agenten-Tab in den Chat-Optionen von VS Code",
  "ratio": 1.62,
  "regions": [
    { "label": "Modus", "note": "Chat oder Arbeit", "x": 4, "y": 8, "w": 28, "h": 24, "hue": "idea" },
    { "label": "Modell des Koordinators", "note": "Das Modell, das entscheidet, wer was tut", "x": 35, "y": 8, "w": 61, "h": 24, "hue": "idea" },
    { "label": "Auto-Ablauf", "note": "Standardmäßig an. Wählt für jede Aufgabe einen Entwickler und einen anderen Prüfer", "x": 4, "y": 36, "w": 92, "h": 20, "hue": "make" },
    { "label": "Entwickler", "note": "Nur im manuellen Modus festgelegt", "x": 4, "y": 60, "w": 44, "h": 20, "hue": "make" },
    { "label": "Prüfer", "note": "Nur im manuellen Modus festgelegt", "x": 52, "y": 60, "w": 44, "h": 20, "hue": "prove" },
    { "label": "Auf Ihrem Rechner installierte Agenten", "note": "Claude Code, Codex, Kimi, Gemini CLI und die BuilderForce-Laufzeit, an einem Ort", "x": 4, "y": 84, "w": 92, "h": 12, "hue": "accent" }
  ],
  "caption": "Modus, Modell des Koordinators und jeder installierte Agent stehen in einem Tab, Sie müssen sie nicht mehr in den Einstellungen suchen."
}
```

- **Der Modus** ist Chat oder Arbeit.
- **Das Modell des Koordinators** ist das Modell, das entscheidet, wer was tut.
- **Die auf Ihrem Rechner installierten Agenten** (Claude Code, Codex, Kimi, Gemini CLI und die BuilderForce-Laufzeit) sind an einem Ort aufgelistet.

## Der Auto-Ablauf wählt den Prüfer

Der **Auto-Ablauf** ist die Voreinstellung. Der Koordinator entscheidet, welcher aktive Agent baut und welcher prüft. Die Regel ist einfach: Der Prüfer ist nie das Modell, das die Änderung geschrieben hat.

```bf-figure
{
  "kind": "flow",
  "title": "Was mit einer Anfrage im Auto-Ablauf passiert",
  "steps": [
    { "label": "Anfrage", "note": "Sie beschreiben die Änderung im Chat.", "hue": "idea" },
    { "label": "Entwickler", "note": "Der Koordinator wählt einen aktiven Agenten, der sie schreibt.", "hue": "make" },
    { "label": "Prüfer", "note": "Ein anderes Modell liest die Änderung. Es ist nie dasjenige, das sie geschrieben hat.", "hue": "prove" },
    { "label": "Fertig", "note": "Die Aufgabe schließt nach dem Review, nicht davor.", "hue": "make", "tag": "geprüft" }
  ],
  "caption": "Das Review liegt zwischen der Änderung und dem Ende der Aufgabe. Eine Änderung, die ein Agent pusht, wird geprüft, bevor seine Aufgabe geschlossen wird."
}
```

Wenn Sie die Kontrolle wollen, wechseln Sie auf **Manuell**. Dann legen Sie Entwickler und Prüfer selbst fest. Nutzen Sie das, wenn Sie schon wissen, welchem Agenten Sie für einen Teil des Codes vertrauen.

```bf-figure
{
  "kind": "compare",
  "title": "Ein Agent oder zwei, die sich gegenseitig prüfen",
  "columns": [
    { "title": "Ein Agent", "hue": "muted", "items": ["Schreibt die Änderung", "Liest seine eigene Änderung", "Sagt, sie sieht gut aus", "Schließt die Aufgabe", "Sie kopieren den Diff für eine zweite Meinung woandershin"] },
    { "title": "Auto-Ablauf", "hue": "make", "items": ["Der Koordinator wählt einen Entwickler", "Ein anderes Modell prüft die Änderung", "Das Review kommt vor dem Schließen der Aufgabe", "Im manuellen Modus legen Sie beide Rollen selbst fest"] }
  ],
  "caption": "Die zweite Meinung gehört zum Ablauf, also findet sie auch an hektischen Tagen statt."
}
```

## Es funktioniert mit Konto und ohne

Der Agenten-Tab passt sich an Ihren Anmeldestatus an.

- **Bezahlt:** Sie können Builderforce-Modelle festlegen.
- **Kostenlos:** Sie laufen auf dem kostenlosen Builderforce-Pool, und jede Aufgabe wird für Sie weitergeleitet.
- **Abgemeldet:** Es funktioniert trotzdem. Nutzen Sie Ihre eigene Anmeldung bei einem Anbieter, ein Modell auf Ihrem eigenen Rechner oder einen bereits installierten Agenten.

Der Auto-Ablauf funktioniert auch auf der Web-Leinwand und in Studio, mit demselben Tab. Dort kann er Arbeit an die Workforce-Agenten Ihrer App übergeben, und der Prüfer ist ein zweiter Lauf auf einem anderen Modell. Die auf Ihrem Rechner installierten Agenten bleiben in VS Code.

## Antworten, die man auf einen Blick liest

Antworten können jetzt **Mermaid-Diagramme** und **2D- und 3D-Diagramme** enthalten, die direkt im Chat gezeichnet werden. Jedes hat eine Schaltfläche **Kopieren**, damit Sie es in ein Dokument oder ein Ticket einfügen können.

Eine Kleinigkeit für den Alltag: Drücken Sie in einem leeren Eingabefeld **Pfeil hoch** oder **Pfeil runter**, um frühere Nachrichten zurückzuholen, wie im Terminal.

## Wo es in der Methode sitzt

Der Bogen läuft von Idea über Make und Run zu Measure. Darin ist die innere Schleife Read, Prove, Build. Lesen Sie zuerst die [innere Schleife](/blog/read-prove-build-the-inner-loop), falls Sie das noch nicht getan haben.

Diese Version stärkt vor allem zwei Schritte.

- **Make, der Schritt Build.** Beim Bauen setzen Agenten Aufwand ein. Ein unabhängiger Prüfer im Ablauf heißt: Die Änderung wird von einem Modell geprüft, das kein Interesse daran hat, sie geschrieben zu haben.
- **Prove.** Ein unabhängiges Review ist ein Beleg. Es ist keine der acht Nachweisformen wie ein klickbarer Prototyp oder ein Pilot, die eine Idee mit Menschen testen. Es belegt, dass das Gebaute tut, was die Anfrage verlangte, und zwar vor dem Schließen der Aufgabe.

Die Diagramme helfen am anderen Ende. Ein Mermaid-Diagramm eines Ablaufs oder ein Diagramm einer Zahlenreihe beschleunigt Read und Idea, weil Sie die Form sehen, bevor Sie die Details lesen.

## Was Sie heute damit tun können

- **Einen Agenten-Tab öffnen** und Modus, Modell des Koordinators und jeden installierten Agenten zusammen sehen.
- **Den Auto-Ablauf eingeschaltet lassen** und einen Prüfer bekommen, der nie das Modell ist, das die Änderung geschrieben hat.
- **Auf Manuell wechseln** und Entwickler und Prüfer selbst festlegen.
- **Mit jedem Konto arbeiten:** mit dem bezahlten Tarif Builderforce-Modelle festlegen, den kostenlosen Pool nutzen oder sich abmelden und die eigene Anmeldung, ein lokales Modell oder einen installierten Agenten mitbringen.
- **Ein Diagramm anfordern** und es aus dem Chat kopieren.
- **Pfeil hoch drücken** in einem leeren Eingabefeld, um frühere Eingaben zurückzuholen.

---

**Weiterlesen:** [Bringen Sie Ihren eigenen Coding-Agenten mit](/blog/bring-your-own-coding-agent) · [Sehen Sie, was Ihre Agenten geändert haben](/blog/see-what-your-agents-changed-on-the-canvas) · [Read, Prove, Build: die innere Schleife](/blog/read-prove-build-the-inner-loop)

Aktualisieren Sie die VS-Code-Erweiterung auf Version 2026.11.263 oder neuer, öffnen Sie die Chat-Optionen und probieren Sie den Agenten-Tab aus.
