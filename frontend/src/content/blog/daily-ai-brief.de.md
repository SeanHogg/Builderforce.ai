Um bei KI auf dem Laufenden zu bleiben, liest du arXiv, eine Handvoll Modell-Blogs, ein paar Newsletter, ein Leaderboard, die Trendseite von GitHub und alles, was dir deine Timeline über Nacht serviert hat. Dutzende Quellen, die meisten verkünden etwas Aufregendes.

Dann musst du entscheiden, was das für dich bedeutet.

Ein Paper behauptet, einen schnelleren Weg gefunden zu haben, ein Modell lokal auszuführen. Ist das ein Benchmark, den jemand reproduziert hat, oder ein Versprechen in einer Zusammenfassung? Ein neues Repository hat am Dienstag zweitausend Sterne. Tut es, was du baust, oder klingt es nur so? Nichts von dem, was du liest, hängt mit dem Produkt auf deinem eigenen Board zusammen, also wird aus dem Lesen nie eine Entscheidung. Es wird eine Tab-Zahl.

## Ein Brief, jeden Morgen

Der tägliche KI-Brief erscheint unter [/blog/brief](/blog/brief). Jeden Tag sammelt er neue Forschungsarbeiten, Modellveröffentlichungen, Agenten-Tools und Arbeiten zur lokalen Inferenz, sortiert aus, was er schon gesehen hat, bewertet den Rest und veröffentlicht das Nützlichste.

```bf-figure
{
  "kind": "flow",
  "title": "Von der Informationsflut in dein Postfach",
  "steps": [
    { "label": "Quellen", "note": "Forschungsarbeiten, Modell- und Labor-Blogs, neue Open-Source-Repositories, neu gelistete Modelle. Eine Quelle ist eine Zeile in einem Register, eine neue hinzuzufügen ist also günstig.", "hue": "read" },
    { "label": "Bewerten", "note": "Regelbasierte Bewertung und klassisches maschinelles Lernen (Schlagwortgewichte, TF-IDF-artige Seltenheit der Begriffe, Titelähnlichkeit) kategorisieren jeden neuen Fund, fassen ihn aus dem Originaltext der Quelle zusammen und bewerten Evidenz, Reifegrad, Neuheit und Relevanz. Kein KI-Modell schreibt oder bewertet etwas, und nichts wird erfunden: Ein fehlendes Repository, eine fehlende Lizenz oder ein fehlender Benchmark bleibt leer.", "hue": "prove" },
    { "label": "Brief", "note": "Die stärksten Einträge des letzten Tages, über Kategorien hinweg ausgewogen, mit Schlagzeile und empfohlenen Experimenten.", "hue": "idea", "tag": "täglich veröffentlicht" },
    { "label": "E-Mail und Bibliothek", "note": "Jeden Morgen in dein Postfach geliefert und dauerhaft in einer durchsuchbaren Forschungsbibliothek aufbewahrt.", "hue": "reach" }
  ],
  "caption": "Jeder bewertete Fund bleibt erhalten, nicht nur die, die es in die Ausgabe schaffen. Die Bibliothek ist das lange Gedächtnis hinter der Tagesseite."
}
```

## Verifiziert ist nicht dasselbe wie behauptet

Die wichtigste Zeile in jeder KI-Meldung ist die, die die Schlagzeile verbirgt: Hat jemand gezeigt, dass es funktioniert, oder es nur gesagt?

Jeder Eintrag im Brief trägt dafür ein Label. **Verifiziert** heißt, die Quelle zeigt ein reproduzierbares Ergebnis oder einen Benchmark. **Behauptung** heißt, eine ungetestete Forschungsbehauptung. **Unbekannt** heißt, die Quelle sagt es nicht. Das Label ist Text und nicht nur Farbe, du musst also nie ein Farbfeld entschlüsseln.

```bf-figure
{
  "kind": "compare",
  "title": "Zwei Einträge, zwei sehr verschiedene Wetten",
  "columns": [
    { "title": "Verifiziert", "hue": "good", "items": ["Die Quelle zeigt ein reproduzierbares Ergebnis oder einen Benchmark", "Ein kurzes zitiertes Ergebnis steht auf der Karte", "Ein echtes Experiment einzuplanen lohnt sich", "Der Reifegrad sagt dir, ob es ein Prototyp ist oder etwas, auf das du dich verlassen kannst"] },
    { "title": "Behauptung", "hue": "muted", "items": ["In einem Paper oder Beitrag berichtet, noch von niemandem getestet, auf den du zeigen könntest", "Es wird kein Benchmark erfunden, um die Lücke zu füllen", "Beobachten lohnt sich, oder ein günstiger Beweis, wenn das Potenzial groß ist", "Der Reifegrad lautet meist Forschung"] }
  ],
  "caption": "Der Brief entscheidet nicht für dich. Er macht den Unterschied auf jeder Karte sichtbar, neben Kategorie und Reifegrad, damit du deine Aufmerksamkeit dort einsetzt, wo die Evidenz liegt."
}
```

```bf-figure
{
  "kind": "screen",
  "frame": "Eine Ausgabe des Briefs",
  "ratio": 1.7,
  "regions": [
    { "label": "Schlagzeile und Zusammenfassung", "note": "Was am letzten Tag zählte, in drei Sätzen", "x": 4, "y": 6, "w": 92, "h": 16, "hue": "idea" },
    { "label": "Fund-Karten", "note": "Kategorie, Evidenz, Reifegrad, Quelle und, falls vorhanden, Repository, Lizenz und Benchmark", "x": 4, "y": 26, "w": 58, "h": 66, "hue": "read" },
    { "label": "Empfohlene Experimente", "note": "Konkrete Dinge zum Ausprobieren, jedes mit den Funden verknüpft, auf denen es beruht", "x": 66, "y": 26, "w": 30, "h": 40, "hue": "prove" },
    { "label": "E-Mail und Archiv", "note": "Per E-Mail erhalten, frühere Ausgaben durchblättern, die Bibliothek durchsuchen", "x": 66, "y": 70, "w": 30, "h": 22, "hue": "accent" }
  ],
  "caption": "Jede Ausgabe ist dafür gebaut, in wenigen Minuten gelesen und umgesetzt zu werden, nicht für später aufgehoben."
}
```

## Der Brief endet mit etwas zum Tun

Eine Liste von Funden ist immer noch Hausaufgabe. Darum schließt jede Ausgabe mit empfohlenen Experimenten: einer kleinen Zahl konkreter Dinge, die sich auszuprobieren lohnen, Architekturverbesserungen, die man erwägen könnte, oder Roadmap-Chancen, jeweils mit Verweis auf die Funde, auf denen sie beruhen. Wenn ein Eintrag sagt, eine Technik senke die Inferenzkosten auf einem Laptop, sagt das Experiment, was zu testen ist und warum es für dein Produkt zählen würde.

## Wo er in der Methode sitzt

Die Methode hinter BuilderForce hat drei Akte: [Lesen, Beweisen und Bauen](/blog/read-prove-build-the-inner-loop). Die ersten beiden sind kostenlos, und das ist der Punkt: Eine Idee zu lesen ist billig, sie zu bauen nicht, also sollte die Entscheidung zu bauen aus Evidenz kommen.

Der tägliche KI-Brief ist der **Lesen**-Schritt für das, was du allein nicht lesen kannst: das ganze Feld. Er speist die **Idee**-Phase des Bogens, den Teil von Idee, Machen, Betreiben, Messen und Reichweite, in dem das Nächste ausgewählt wird, das man probiert.

Seine Evidenz-Labels sind die Eingangstür zu **Beweisen**. Ein verifiziertes Ergebnis mit zitiertem Benchmark verdient einen echten Beweis. Eine ungetestete Behauptung verdient den günstigsten, den du hast: ein Demo-Video, einen klickbaren Prototyp, einen Smoke-Test, einen Wizard-of-Oz-Lauf, bevor du dich auf einen Proof of Concept, einen Piloten oder ein Live-System festlegst. Der Brief sagt dir, was sich zu beweisen lohnt. Messen sagt dir dann, ob es gehalten hat, und diese Antwort fließt in die nächste Idee zurück.

```bf-figure
{
  "kind": "stack",
  "title": "Das Feld lesen, innerhalb des Bogens",
  "bands": [
    { "label": "Lesen", "note": "Der Brief ist die Eingabe: was sich heute in der KI geändert hat und was es für das bedeuten könnte, was du baust", "hue": "read", "tag": "Idee" },
    { "label": "Beweisen", "note": "Evidenz-Labels wählen den Beweis: verifiziert verdient ein echtes Experiment, eine Behauptung die günstigste Prüfung", "hue": "prove", "tag": "Idee" },
    { "label": "Bauen", "note": "Nur was den Beweis überstanden hat, ist es wert, gebaut zu werden", "hue": "build", "tag": "Machen" },
    { "label": "Betreiben", "note": "Bring es dorthin, wo Menschen es nutzen können", "hue": "run" },
    { "label": "Messen", "note": "Bewerte das Ergebnis und lass es die nächste Idee prägen", "hue": "measure" }
  ],
  "caption": "Lesen und Beweisen kosten nichts. Deshalb gehört ein täglicher Brief an den Anfang des Bogens und nicht auf eine Leseliste."
}
```

## Was du heute damit tun kannst

- **Die KI des Tages in wenigen Minuten lesen** unter [/blog/brief](/blog/brief), priorisiert und nach Kategorie, Evidenz und Reifegrad markiert.
- **Ein Ergebnis von einer Behauptung unterscheiden**, auf jeder Karte, bevor du einen Nachmittag darauf verwendest.
- **Ein Experiment** direkt aus den Empfehlungen nehmen und auf deinem Board ausführen.
- **Die Forschungsbibliothek durchsuchen** und nach Kategorie filtern, wenn du brauchst, was letzten Monat veröffentlicht wurde, nicht heute.
- **Ihn jeden Morgen per E-Mail erhalten.** Wenn du das lieber nicht möchtest, schalte ihn in den Einstellungen unter E-Mail aus oder nutze den Abmeldelink in der E-Mail selbst. Beides wirkt sofort.

Der Inhalt des Briefs ist auf Englisch verfasst, die Seiten drumherum folgen deiner Sprache.

---

**Weiterlesen:** [Lesen, Beweisen, Bauen: die innere Schleife](/blog/read-prove-build-the-inner-loop) · [Führe die App aus, die dein Board gerade gebaut hat](/blog/run-your-app-on-the-canvas)

[Lies den heutigen Brief](/blog/brief) und such dir eine Sache zum Beweisen aus.
