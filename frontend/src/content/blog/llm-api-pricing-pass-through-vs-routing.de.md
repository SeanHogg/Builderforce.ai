# LLM-API-Preise im Vergleich — Pass-through-Gateways gegen einen Router mit Obergrenze

Zwei Produkte können beide „LLM-Gateway" heißen und sich gegensätzlich verhalten. Das eine leitet das Modell weiter, das Sie genannt haben. Das andere entscheidet, welches Modell antworten soll. Sie stehen an verschiedenen Stellen der Rechnung, und ein Vergleich über eine einzige Zahl pro Token verdeckt den Unterschied.

## Zwei Produkte unter einem Namen

Ein **Pass-through-Gateway** gibt Ihnen einen Schlüssel und einen Endpunkt für viele Anbieter. Sie nennen das Modell, es leitet den Aufruf weiter und verdient mit einer Gebühr: einem Aufschlag, einer Gebühr auf Aufladungen, einem Abonnement oder einer Mischung. Es ist bequem, nahezu eine Massenware, und die Kosten Ihres Datenverkehrs bestimmt weiterhin das fest eingetragene Modell.

Ein **Router** nimmt die Entscheidung aus der Konfigurationsdatei heraus. Er liest jede Anfrage und wählt das Modell, kann also verändern, was der Datenverkehr kostet, und nicht nur, wie er bezahlt wird.

```bf-figure
{
  "kind": "compare",
  "title": "Pass-through oder Routing",
  "columns": [
    { "title": "Pass-through-Gateway", "hue": "muted", "items": ["Sie wählen das Modell einmal für den gesamten Datenverkehr", "Das Gateway leitet den Aufruf wie genannt weiter", "Der Umsatz kommt aus einer Gebühr auf den Preis des Anbieters", "Einsparungen hängen davon ab, dass Sie das Modell selbst ändern"] },
    { "title": "Aufgaben-Router", "hue": "make", "items": ["Der Router wählt pro Anfrage ein Modell", "Einfache Aufrufe gehen an günstigere Modelle, schwere behalten das starke", "Der Umsatz kommt aus einer Gebühr plus einem Anteil der Ersparnis", "Einsparungen werden an einer von Ihnen benannten Basislinie gemessen"] }
  ],
  "caption": "Beides kann richtig sein. Die Frage ist, ob die Entscheidung, welches Modell antwortet, einmal von Ihnen oder Anfrage für Anfrage getroffen werden soll."
}
```

## Die Builderforce-API kann beides

Sie rufen die Builderforce-API mit einem `bfk_`-Schlüssel und jedem OpenAI-Client auf. Der Modellname entscheidet über das Produkt.

Nennen Sie ein Anbietermodell und aktivieren Sie `strict`, verhält es sich als Pass-through: Genau dieses Modell antwortet, abgerechnet zum Betrag des Anbieters plus den veröffentlichten Gebühren. Rufen Sie `builderforce/auto` auf, wählt der Router das Modell pro Anfrage, optional gegen eine von Ihnen benannte Basislinie. Bringen Sie eigene Anbieterschlüssel mit, kosten die Tokens hier gar nichts.

Lesen Sie [den Router im Detail](/blog/builderforce-router-api), um zu sehen, wie eine Anfrage klassifiziert und abgerechnet wird. Dieser Artikel behandelt, wie man ihn mit den Alternativen vergleicht.

## Die Garantie: nie mehr als Ihre Basislinie

Die Basislinie ist das Modell, das Sie ohnehin benutzt hätten. Der Router berechnet die abgerechneten Kosten des gewählten Modells, die Gebühren und einen Anteil an der Ersparnis gegenüber dieser Basislinie, und die Summe ist auf das begrenzt, was die Basislinie gekostet hätte.

```bf-figure
{
  "kind": "flow",
  "title": "Warum Routing Ihnen nur Geld sparen kann",
  "steps": [
    { "label": "Basislinie benennen", "note": "Das Modell, das Sie ohne Router aufgerufen hätten. Jeder Schlüssel hat einen Standard.", "hue": "idea" },
    { "label": "Anfrage routen", "note": "Eine regelbasierte Lesart der Aufgabe wählt das günstigste Modell, das bei ähnlicher Arbeit gut abgeschnitten hat.", "hue": "make" },
    { "label": "Kosten vergleichen", "note": "Der Aufruf wird mit dem verglichen, was die Basislinie für dieselben Tokens berechnet hätte.", "hue": "run" },
    { "label": "Summe begrenzen", "note": "Was Sie zahlen, übersteigt nie die Kosten der Basislinie, und die Ersparnis wird bei jedem Aufruf angezeigt.", "hue": "measure", "tag": "Obergrenze" }
  ],
  "caption": "Eine Gateway-Gebühr kommt auf einen Preis, den Sie nicht kontrollieren. Die Gebühr eines Routers wird von einer Ersparnis genommen, unter einer Obergrenze, die Sie setzen."
}
```

Das ist die Eigenschaft, die Sie bei jedem Router prüfen sollten. Fragen Sie, wie hoch die Obergrenze ist, wer die Basislinie festlegt und ob die Ersparnis bei jedem Aufruf erscheint, damit Sie sie selbst nachprüfen können.

## Preis

Gebühren und Aufschläge unterscheiden sich je nach Anbieter und ändern sich oft, deshalb wird diese Tabelle aus einer Datendatei gelesen, in der jede Zahl ihre Quelle und das Prüfdatum trägt. Nichts in diesem Artikel ist von Hand eingetippt.

```bf-price-table
{"arena":"gateway"}
```

Lesen Sie die Spalten als Ganzes. Vergleichen Sie Token-Aufschlag, Aufladegebühr, Gebühr für eigene Schlüssel und eine etwaige Routing-Gebühr zusammen, denn ein Gateway, das bei einer Position kostenlos wirkt, kann bei einer anderen berechnen.

## Wo es in der Methode steht

Eine App zu bauen ist der teure Schritt, sie zu betreiben der lange. Ein Produkt, das bei jeder Nutzeraktion ein Modell aufruft, macht seine Rechnung zu einer Funktion des Datenverkehrs. In der Schleife von der Idee zum gemessenen Ergebnis gehört das Gateway zum Betreiben: Es bestimmt, was jede Nutzeraktion kostet, solange das Produkt live ist.

Ein Pass-through lässt diese Kosten, wo sie sind, und fügt eine Gebühr hinzu. Ein Router mit Basislinie schließt die Lücke zwischen dem, was ein Aufruf braucht, und dem, was ihm berechnet wird, und zeigt die Ersparnis, die das Messen braucht, um an die Idee zurückzugeben. Lesen Sie die [Betriebsmethodik](/blog/idea-to-real-the-operating-methodology) für den ganzen Bogen.

---

**Weiterlesen:** [Schluss mit Spitzenpreisen für jeden Aufruf: die Builderforce-Router-API](/blog/builderforce-router-api) · [Von der Idee zur Realität: die Betriebsmethodik](/blog/idea-to-real-the-operating-methodology)

[API-Dokumentation lesen](/docs/llm-api/quickstart) · [Vergleichskriterien öffnen](/compare) · [Aktuelle Preise ansehen](/pricing)
