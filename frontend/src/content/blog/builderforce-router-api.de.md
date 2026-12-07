# Schluss mit Spitzenpreisen für Aufrufe, die sie nicht brauchen: die Builderforce-Router-API

Schauen Sie sich an, was Ihre App an einem normalen Tag tatsächlich an ein Sprachmodell schickt. Ein Titel, der gekürzt werden soll. Eine Support-Mail, die einsortiert wird. Ein Feld, das aus einem Formular gelesen wird. Ein Absatz, der übersetzt wird. Alles davon geht an dasselbe Spitzenmodell, weil es der einzige Name in der Konfigurationsdatei ist, und alles wird zu Spitzenpreisen abgerechnet.

Das hat niemand entschieden. So kommt es, wenn die Modellwahl eine Entscheidung ist, die man einmal im Voraus für den gesamten Datenverkehr trifft.

## Der Router als öffentlicher Endpunkt

Builderforce routet Modellaufrufe schon lange: Es liest die Aufgabe, prüft, wie viel Kontext sie braucht, erinnert sich, welche Modelle bei ähnlicher Arbeit gut abgeschnitten haben, und wägt den Preis ab. Jetzt können Sie ihn aus Ihrer eigenen App aufrufen, mit demselben `bfk_`-Schlüssel und jedem OpenAI-Client.

```bf-figure
{
  "kind": "flow",
  "title": "Was mit einer Anfrage an builderforce/auto passiert",
  "steps": [
    { "label": "Einordnen", "note": "Eine schnelle, regelbasierte Einschätzung der Aufgabe und des nötigen Kontexts. Kein zusätzlicher Modellaufruf.", "hue": "idea" },
    { "label": "Wählen", "note": "Das günstigste Modell, das bei dieser Art von Arbeit gut abgeschnitten hat, wobei der kostenlose Pool zuerst versucht wird, wenn er passt.", "hue": "make" },
    { "label": "Antworten", "note": "Das gewählte Modell antwortet. Header zeigen, welches Modell es war und was es gegenüber Ihrer Baseline gespart hat.", "hue": "run" },
    { "label": "Abrechnen", "note": "Ihrem vorausbezahlten Guthaben werden die vom Anbieter berechneten Kosten plus die Gebührenzeilen belastet, in einem Schritt mit dem Nutzungseintrag.", "hue": "measure", "tag": "bei der Baseline gedeckelt" }
  ],
  "caption": "Sie nennen eine Baseline, das Modell, das Sie sowieso genutzt hätten. Die Summe übersteigt nie, was diese Baseline gekostet hätte, daher kann Routing Ihnen nur Geld sparen."
}
```

Sie können den Router auch umgehen. Nennen Sie ein Modell und schalten Sie `strict` ein, dann antwortet genau dieses Modell, abgerechnet zu den Kosten des Anbieters plus Gebühren. Bringen Sie Ihre eigenen Anbieter-Schlüssel mit, kosten die Tokens hier gar nichts.

## Bezahlen nach Verbrauch, ohne versteckte Posten

Es gibt keinen Tarif zu kaufen. Sie laden in der Abrechnung ein Guthaben im Voraus auf, jeder Aufruf belastet es in dem Moment, in dem er erfasst wird, und ein Aufruf wird abgelehnt, wenn das Guthaben aufgebraucht ist. Die automatische Aufladung gibt es, sie ist aus, bis Sie sie einschalten, und sie endet an einer monatlichen Obergrenze, die Sie festlegen.

```bf-figure
{
  "kind": "compare",
  "title": "Zwei Arten, denselben Datenverkehr zu bezahlen",
  "columns": [
    { "title": "Ein Modell für alles", "hue": "muted", "items": ["Das stärkste Modell beantwortet jede Anfrage", "Kurze, einfache Aufrufe kosten so viel wie schwierige", "Eine Rechnung, die Sie erst zum Monatsende verstehen", "Ein geleakter Schlüssel kann unbegrenzt Geld ausgeben"] },
    { "title": "Der Router mit einer Baseline", "hue": "make", "items": ["Ein passendes Modell beantwortet jede Anfrage", "Einfache Aufrufe gehen an günstigere Modelle, schwierige behalten das starke", "Jeder Aufruf zeigt seine Anbieterkosten, seine Gebühren und was er gespart hat", "Jeder Schlüssel hat sein eigenes Monatsbudget und sein eigenes Ratenlimit"] }
  ],
  "caption": "Die aktuellen Preise stehen auf der Preisseite unter dem Tab API, gelesen aus denselben Daten, die Ihr Guthaben belasten."
}
```

Jeder berechnete Aufruf erscheint auf Ihrer Nutzungsseite mit Modell, Tokens, dem, was der Anbieter berechnet hat, und jeder Gebührenzeile. Dieselben Zahlen kommen als Antwort-Header an, sodass auch Ihre eigenen Logs sie tragen können.

## Wo es in der Methode sitzt

Eine App zu bauen ist der teure Akt, und sie zu betreiben der lange. Ein Produkt, das bei jeder Nutzeraktion ein Modell aufruft, macht seine Rechnung zu einer Funktion des Datenverkehrs, und die Lücke zwischen dem, was ein Aufruf braucht, und dem, was er kostet, wird zu einer Last, die Sie für immer tragen. Routing schließt diese Lücke dort, wo sie entsteht: pro Anfrage, mit der Baseline als Obergrenze und sichtbaren Einsparungen.

Es hält auch den Kreislauf ehrlich. Ein Budget und ein Ratenlimit pro Schlüssel machen einen Fehler oder ein Leck zu einem begrenzten Ereignis statt zu einer Überraschung.

---

**Weiterlesen:** [Führen Sie die App aus, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas) · [Holen Sie den Coding-Agenten, dem Sie vertrauen, in den Chat](/blog/bring-your-own-coding-agent)

[Lesen Sie die API-Dokumentation](/docs/llm-api/quickstart) und machen Sie Ihren ersten Aufruf.
