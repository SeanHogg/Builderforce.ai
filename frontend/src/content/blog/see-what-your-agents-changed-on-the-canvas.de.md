Sie haben einen Agenten gebeten, den Anmeldefehler zu beheben. Er sagt, er sei fertig. Was hat er tatsächlich getan?

Bisher blieb Ihnen ein Pull Request, auf den Sie warten mussten, oder ein lokaler Checkout, den Sie nicht hatten. Wenn Ihr Team ganz in der Cloud arbeitet – ein Board, ein paar Agenten, ein Browser –, gab es keinen Bildschirm, auf dem die Antwort auf „Was hat sich geändert?“ neben dem stand, was Sie verstehen wollten: dem Code selbst.

## Das Änderungen-Blatt

Öffnen Sie die **Wissens**-Ansicht Ihrer Leinwand. Es ist dasselbe lebendige Bild Ihrer Codebasis, mit dem Sie ein Projekt schon lesen: Module, die Dateien darin, ihre Verbindungen. Dazu kommt jetzt ein weiteres Element: ein **Änderungen**-Chip in der Kopfzeile, der die von Ihren Agenten berührten Dateien zählt, und ein Blatt dahinter.

```bf-figure
{
  "kind": "screen",
  "frame": "Das Codebild mit geöffnetem Änderungen-Blatt",
  "ratio": 1.62,
  "regions": [
    { "label": "Das Bild der Codebasis", "note": "Module und Dateien, wie Sie sie schon kennen", "x": 4, "y": 8, "w": 58, "h": 74, "hue": "idea" },
    { "label": "Änderungen", "note": "Jede berührte Datei: Status, Ticket, Agent, wie lange her", "x": 65, "y": 8, "w": 31, "h": 74, "hue": "make" },
    { "label": "Chip in der Kopfzeile", "note": "Die Anzahl und ob ein Agent läuft", "x": 4, "y": 88, "w": 30, "h": 8, "hue": "accent" },
    { "label": "Datei aufklappen", "note": "Zeilenzahlen und Diff, nur auf Anfrage geladen", "x": 38, "y": 88, "w": 58, "h": 8, "hue": "accent" }
  ],
  "caption": "Jede Zeile liest sich wie ein Changelog-Eintrag: die Datei, ob sie hinzugefügt, geändert oder gelöscht wurde, „Ticket #42 · coder“ und wann. Der Diff selbst wird nur für die Datei geladen, die Sie öffnen."
}
```

Jede Zeile verrät vier Dinge, ohne dass Sie etwas öffnen: **welche Datei**, **was mit ihr geschah**, **welches Ticket und welcher Agent** sie geschrieben hat und **wie lange das her ist**. Klappen Sie eine Zeile auf, sehen Sie die Zeilenzahlen und den Diff – die geänderten Zeilen mit je drei Zeilen Kontext, so wie ein Pull Request sie zeigt.

## Woher es kommt

Das ist der Teil, den man klar sagen sollte, denn deshalb funktioniert es ohne Checkout.

Die Agenten, die Ihren Code in der Cloud schreiben, committen auf einen Branch des Tickets, an dem sie arbeiten, und jeder Schreibvorgang wird diesem Ticket zugeordnet. Das Änderungen-Blatt liest diese Aufzeichnung für das ganze Projekt und zeigt die jeweils letzte Änderung jeder Datei. Wenn Sie eine aufklappen, liest die Plattform die Datei vom Ticket-Branch und vom Abzweigpunkt, und der Browser berechnet den Unterschied.

```bf-figure
{
  "kind": "flow",
  "title": "Vom Schreibvorgang des Agenten zum Blatt in Ihrem Browser",
  "steps": [
    { "label": "Schreiben", "note": "Ein Agent committet eine Änderung auf den Branch seines Tickets, und die Plattform verbucht sie bei diesem Ticket.", "hue": "make" },
    { "label": "Sammeln", "note": "Ein Lesevorgang holt die jeweils letzte Änderung jeder Datei über alle Tickets des Projekts, neueste zuerst.", "hue": "make" },
    { "label": "Anzeigen", "note": "Das Blatt listet sie auf. Schnellere Aktualisierung, während ein Agent läuft, langsamere, wenn nichts läuft.", "hue": "run", "tag": "in Ihrem Browser" }
  ],
  "caption": "Nichts davon braucht Ihren Rechner. Es ist die eigene Aufzeichnung der Cloud darüber, was ihre Agenten geschrieben haben, gezeigt auf dem Bild des Codes, in den sie geschrieben haben."
}
```

Ein paar ehrliche Grenzen. Das Blatt aktualisiert sich alle paar Sekunden, solange ein Lauf aktiv ist, und etwa alle zwanzig, wenn nichts läuft; steht der Tab im Hintergrund, pausiert es ganz, sodass Offenlassen nichts kostet. Es zeigt, was auf dem Ticket-Branch gelandet ist, nicht Tastenanschläge, die noch nicht committet sind. Und es ist eine Ansicht: Es führt nichts zusammen und ändert nichts für Sie.

## Von der Zeile zum Ticket

Jede Zeile kennt ihr Ticket. Wählen Sie eine, und das Ticket öffnet sich in einem neuen Tab – mit Verlauf, Läufen und eigenem Änderungen-Reiter. Der Weg von „Diese Datei sieht falsch aus“ zu „Sag es dem Agenten“ ist ein Klick statt einer Suche.

## Wo es in der Methode sitzt

Der Bogen läuft von Idee über Machen und Ausführen zu Messen, und die innere Schleife des Machens heißt Lesen, Beweisen, Bauen. Lesen und Beweisen sind kostenlos – darum geht es: Sie entscheiden, ob sich das Bauen lohnt. Bauen ist der teure Akt, und bisher kam der Beleg dafür spät, als fertiger Pull Request.

```bf-figure
{
  "kind": "compare",
  "title": "Die Distanz von einem Schreibvorgang zum Urteil",
  "columns": [
    { "title": "Bisher", "hue": "muted", "items": ["Den Agenten um eine Änderung bitten", "Auf sein Ende warten", "Einen Pull Request oder Checkout öffnen", "Die Dateien in einem Diff-Werkzeug suchen", "Herausfinden, zu welchem Ticket sie gehören"] },
    { "title": "Auf der Leinwand", "hue": "make", "items": ["Den Agenten um eine Änderung bitten", "Zusehen, wie die Dateien im Bild landen", "Eine aufklappen und den Diff lesen", "Das Ticket aus der Zeile öffnen"] }
  ],
  "caption": "Die Änderung wird dort gelesen, wo der Code verstanden wird, in dem Moment, in dem sie landet – dann ist eine Korrektur am billigsten."
}
```

So wird der Schritt Machen sichtbar, während er noch geschieht – und das macht die nächsten beiden Schritte, Ausführen und Messen, erst lohnend. Sie lesen, was gebaut wurde, bevor es läuft, statt nachdem es schon etwas ausgeliefert hat.

## Was Sie heute damit tun können

- **Die Arbeit eines Agenten landen sehen** im Bild Ihrer Codebasis, aus jedem Browser, ohne Installation.
- **Sehen, wer was geschrieben hat**: Jede geänderte Datei trägt Ticket und Agent, sodass ein Projekt mit mehreren Agenten lesbar bleibt.
- **Den Diff an Ort und Stelle prüfen** und das Ticket aus der Zeile öffnen, wenn ein Wort mit dem Agenten nötig ist.
- **Es auf einem zweiten Bildschirm offen lassen**: Bei einem langen Lauf aktualisiert es schneller, solange ein Agent arbeitet, und wird still, wenn Sie den Tab wechseln.

---

**Weiterlesen:** [Auf einen Ordner zeigen und sehen, was er weiß](/blog/point-it-at-a-folder-and-see-what-it-knows) · [Die App ausführen, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas) · [Die Creation Canvas ist kein Chatfenster](/blog/creation-canvas-beyond-chat)

[Leinwand öffnen](/create) und einen Agenten bitten, etwas zu ändern.
