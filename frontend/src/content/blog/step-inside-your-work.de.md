Auf Ihrem Canvas liegt eine Kampagne. Sie hat einen Titel, einen Status und ein Bild. Ist sie versandbereit?

Bisher konnte Ihnen die Karte das nicht sagen. Die Zielgruppe stand in einem Bereich, der Absender in einem anderen und die Landingpage in einem dritten. Ein Agent konnte daran arbeiten, aber ob die Arbeit etwas taugte, mussten Sie selbst herausfinden. Und die 3D-World, in der Sie Ihren Agenten zusehen konnten, war ein Ort zum Anschauen, während Sie die Arbeit auf einem separaten Board anordneten.

Jetzt ist die World der Ort, an dem Sie arbeiten. Sie stellen Dinge auf ihren Boden, gehen hinein, geben sie an Agenten weiter und prüfen, was zurückkommt.

## Anordnen, wo Sie es sehen

Drücken Sie **Objekt hinzufügen**, wählen Sie aus, was Sie brauchen, und klicken Sie auf die Stelle am Boden, an der es stehen soll. Ziehen Sie es, um es zu verschieben. Ziehen Sie von seinem Verbindungsgriff zu einem anderen Objekt, um beide zu verbinden. Wählen Sie mehrere Objekte aus, zeichnen Sie auf den Boden oder sehen Sie sich alles von oben an. Das alles geschieht in der World, ohne Wechsel zu einem separaten Board.

```bf-figure
{
  "kind": "screen",
  "frame": "Die World mit einer ausgewählten Kampagne",
  "ratio": 1.62,
  "regions": [
    { "label": "Der Boden", "note": "Ihre Objekte stehen dort, wo Sie sie hingestellt haben, mit den Verbindungen, die Sie gezogen haben", "x": 4, "y": 8, "w": 62, "h": 72, "hue": "make" },
    { "label": "E-Mail-Kampagne", "note": "Ausgewählt: verschieben, Größe ändern, verbinden oder betreten", "x": 22, "y": 42, "w": 28, "h": 24, "hue": "accent" },
    { "label": "Seitenbereich", "note": "Agenten, die Bürogestaltung oder das Innere des Objekts, das Sie betreten haben", "x": 69, "y": 8, "w": 27, "h": 72, "hue": "idea" },
    { "label": "Bauen · Hinzufügen · Systeme · Karte · Verbinden · Werkzeuge", "x": 4, "y": 86, "w": 62, "h": 9, "hue": "make" }
  ],
  "caption": "Eine Zeichnung der Idee, kein Screenshot. Wo Sie die Arbeit ansehen, dort ändern Sie sie auch."
}
```

## In eine Kampagne hineingehen

Wählen Sie die Kampagne aus und drücken Sie **Betreten**. Ihre Teile stehen nun als Räume um Sie herum: Zielgruppe, E-Mail, Absender, Marke, Angebot, Landingpage und Ergebnisse. Sie können sie auf drei Arten lesen.

- **Teile** zeigt, was in jedem Raum steckt. Ändern Sie dort ein Feld, oder öffnen Sie das Objekt, zu dem es gehört.
- **Ablauf** zeigt, was von einem Teil zum nächsten gelangt. Starten Sie die Wiedergabe, um ihm Schritt für Schritt zu folgen.
- **Prüfungen** listet die Regeln auf, die für die Kampagne gelten, zum Beispiel, dass es einen Absender gibt. Schlägt eine fehl, bringt **Beheben** Sie zu dem Teil, an dem etwas zu tun ist.

```bf-figure
{
  "kind": "flow",
  "title": "Der Ablauf in einer E-Mail-Kampagne",
  "steps": [
    { "label": "Zielgruppe zu E-Mail", "note": "Wie viele Nachrichten versendet wurden.", "hue": "run", "tag": "gezählt" },
    { "label": "E-Mail zu Klick", "note": "Wie viele Personen geklickt haben.", "hue": "run", "tag": "gezählt" },
    { "label": "Klick zu Landingpage", "note": "Heute verknüpft nichts einen Klick mit einem Seitenbesuch, deshalb steht hier keine Zahl.", "hue": "muted", "tag": "nicht gemessen" },
    { "label": "Landingpage zu Lead zu Umsatz", "note": "Ebenfalls nicht gemessen und auch so dargestellt.", "hue": "muted", "tag": "nicht gemessen" }
  ],
  "caption": "Ein Schritt, den niemand zählt, erscheint nie als Null. Sie sehen, wo Ihre Zahlen aufhören."
}
```

Zehn Arten von Objekten haben eigene Teile, Abläufe und Prüfungen. Dazu gehören Kampagnen, Workflows, Websites, Datensätze, Vertriebspipelines, Kurse und Testpläne. Auch die übrigen können Sie betreten und ihre Felder und Verbindungen sehen.

## Einem Agenten eine Aufgabe geben und prüfen, ob sie erledigt ist

Öffnen Sie **Agenten** und wählen Sie, wer die Arbeit machen soll. Der Bereich führt Sie durch fünf Schritte, und die große Schaltfläche zeigt den nächsten.

```bf-figure
{
  "kind": "flow",
  "title": "Von einem Satz zu einem geprüften Ergebnis",
  "steps": [
    { "label": "Beschreiben", "note": "Was der Agent hier tut, welche Objekte er lesen oder bearbeiten darf, wann er Sie zuerst fragen muss und wann die Arbeit fertig ist.", "hue": "idea" },
    { "label": "Speichern", "note": "Die Aufgabe bleibt bei der Sitzung, damit Sie sie erneut ausführen können.", "hue": "make" },
    { "label": "Ausführen", "note": "Der Agent arbeitet in der App der Sitzung. Läuft die App nicht, startet sie zuerst.", "hue": "run" },
    { "label": "Zusehen", "note": "Sehen Sie, an welchem Objekt er arbeitet und welche Schritte er macht. Lenken Sie ihn mit einer Nachricht, oder stoppen Sie ihn.", "hue": "run" },
    { "label": "Prüfen", "note": "Jeder Ihrer Punkte unter „Fertig, wenn“ wird als bestanden, nicht bestanden oder nicht geprüft markiert.", "hue": "measure" }
  ],
  "caption": "Geprüft wird von einem anderen Modell als dem, das die Arbeit gemacht hat, und es muss Belege zeigen. Ohne Belege lautet die Antwort „nicht geprüft“."
}
```

Die Grenzen, die Sie setzen, werden durchgesetzt. Ein Agent, der ein Objekt nur lesen darf, kann es nicht ändern.

Zwei Dinge sollten Sie vorher wissen. Die Sitzung muss in Ihrem Workspace gespeichert sein, und sie braucht eine App, in der die Agenten arbeiten können. Bei einem Lauf, den Sie selbst starten, muss das Fenster geöffnet bleiben. Sollen Agenten in Ihrer Abwesenheit arbeiten, [führen Sie die Sitzung nach Zeitplan aus](/blog/your-board-works-while-you-sleep). Dafür brauchen Sie einen kostenpflichtigen Tarif.

## Das Büro gestalten, in dem es geschieht

Ihre World hat ein Büro, und Sie können es so gestalten, dass es wie Ihres aussieht. Legen Sie fest, wie hoch ein Stück über seinem Boden steht. Fügen Sie Etagen über und unter dem Erdgeschoss hinzu. Legen Sie Stücke auf Ebenen, die Sie gemeinsam ausblenden oder sperren können. Stellen Sie ein Stück in ein anderes, und betreten Sie es dann.

Wenn Sie ein 3D-Modell haben, bringen Sie es mit. Die Raumgestaltung liest Dateien in GLB, glTF, OBJ, STL und STEP bis 50 MB und zeigt Ihnen die tatsächliche Größe, bevor Sie etwas platzieren. Sie können Ihr Büro auch als **GLB**-Datei mitnehmen, ein Standardformat, das andere 3D-Programme öffnen können. Öffnen Sie diese Datei später hier, wird sie wieder zum Büro. Vor dem Speichern sehen Sie, was ausgelassen wird, weil es privat ist.

Geben Sie dann die Schreibtische an Personen. Ein Stück kann einer Person, einem Agenten, einem Meeting oder einer Sitzung gehören, und dort stehen sie, wenn sie sonst nirgends sein müssen.

Jetzt können Sie zurückblicken. Wählen Sie heute, gestern, diese Woche oder einen einzelnen Tag, und die World spielt ab, was aufgezeichnet wurde: Agenten bei der Arbeit, verschobene Aufgaben, Bearbeitungen, Meetings und Commits. Sie sehen nur, worauf Sie ohnehin Zugriff haben. Einzelne Tool-Aufrufe eines Agenten werden 30 Tage lang aufbewahrt, danach als Tagessummen.

## Was sich für Sie ändert

```bf-figure
{
  "kind": "compare",
  "title": "„Ist die Kampagne fertig?“",
  "columns": [
    { "title": "Vorher", "hue": "muted", "items": ["Die Karte öffnen", "Zielgruppe, Absender und Seite an verschiedenen Stellen suchen", "Einen Agenten bitten, sie fertigzustellen", "Alles lesen, was er getan hat, um zu sehen, ob es stimmt"] },
    { "title": "In der World", "hue": "make", "items": ["Die Kampagne betreten", "Ihre Prüfungen lesen", "Auf Beheben drücken oder die Aufgabe einem Agenten geben", "Sehen, welche Punkte bestanden sind, mit den Belegen"] }
  ],
  "caption": "Die Frage ist dieselbe. Die Antwort steht jetzt an einem Ort."
}
```

## Wo das in der Methode steht

Builderforce folgt einem Bogen: Idea → Make → Run → Measure → Reach. Darin liegt eine Schleife, die Sie von Idea zu Make bringt: [Read → Prove → Build](/blog/read-prove-build-the-inner-loop). Read und Prove kosten nichts, damit die Entscheidung zu bauen eine echte Entscheidung ist.

In ein Objekt hineinzugehen ist dieselbe Gewohnheit, angewendet auf Arbeit, die es schon gibt. Sie lesen seine Teile und seinen Ablauf, und seine Prüfungen zeigen, was fehlt, bevor Sie für etwas bezahlen.

Die Liste „Fertig, wenn“ leistet für eine Aufgabe, was Prove für eine Idee leistet. Sie schreiben auf, was als Erfolg zählt, bevor die Arbeit beginnt, damit das Ergebnis auch durchfallen kann. **Run** ist der Ort, an dem der Agent arbeitet, und in **Measure** trifft sein Ergebnis auf Ihre Liste. Auch ein nicht gemessener Schritt in einem Ablauf hilft dort: Er zeigt Ihnen, was Sie künftig zählen sollten.

## Heute ausprobieren

- **Betreten Sie etwas, das Sie schon gemacht haben.** Beginnen Sie mit einer Kampagne oder einer Website, und lesen Sie ihre Prüfungen.
- **Schreiben Sie einen Punkt unter „Fertig, wenn“**, und geben Sie einem Agenten die Aufgabe.
- **Stellen Sie Ihren eigenen Schreibtisch ins Büro**, und machen Sie ihn zu Ihrem.
- **Spielen Sie den gestrigen Tag ab.**

Sie ordnen an, bearbeiten und exportieren in derselben World: im Web, in BuilderForce Desktop und in unserer Editor-Erweiterung. Eine Sitzung, die in Ihrem Arbeitsbereich gespeichert ist, öffnet sich in allen dreien. Was Sie an einer Stelle ändern, ist also auch an den anderen da. In BuilderForce Desktop und in der Erweiterung öffnet ein Symbol die World und den Chat zusammen.

---

**Weiterlesen:** [Den Raum gestalten, in dem Sie sich treffen](/blog/design-the-room-you-meet-in) · [Einen Agenten pausieren und dort weitermachen, wo er aufgehört hat](/blog/pause-an-agent-and-pick-up-where-it-left-off) · [Die App ausführen, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas)

[Öffnen Sie einen Canvas](/create), stellen Sie etwas auf den Boden, und treten Sie ein.
