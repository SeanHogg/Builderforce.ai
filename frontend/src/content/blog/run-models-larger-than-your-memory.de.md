Bisher hat BuilderForce ein Modell abgelehnt, das nicht in den Arbeitsspeicher Ihres Rechners passte. Sie mussten ein kleineres nehmen oder ein Modell in der Cloud.

Das ist eine schlechte Wahl, wenn es um einen Vertrag geht, um unveröffentlichten Code oder um einen Plan, von dem noch niemand weiß. Gerade für solche Aufgaben möchten Sie ein größeres Modell, und gerade diese möchten Sie am wenigsten hochladen.

Jetzt führt BuilderForce Modelle, die größer sind als Ihr Arbeitsspeicher, auf Ihrem eigenen Rechner aus: in der BuilderForce-Erweiterung für VS Code, in BuilderForce Desktop (der Desktop-App) und mit der Befehlszeile `bfi`.

**Es ist langsam, nutzen Sie es also für Arbeit, die warten kann.** GLM 4.5 Air, ein Download von 73 GB, schreibt auf unserem Test-PC etwa ein Token pro Sekunde, und ein Token ist ein kurzes Wort oder ein Teil davon. Eine Antwort mit 1.000 Tokens dauert ungefähr 14 bis 19 Minuten. Das reicht für eine Durchsicht, einen Plan oder einen Entwurf, den Sie am nächsten Morgen abholen. Für einen Live-Chat ist es zu langsam.

## Wie ein 73-GB-Modell mit weniger Arbeitsspeicher läuft

Das funktioniert mit einer bestimmten Art von Modell, Mixture-of-Experts genannt. Ein solches Modell ist in viele „Experten“ aufgeteilt und nutzt für jedes Token, das es schreibt, nur wenige davon. Die übrigen müssen in diesem Moment nicht im Arbeitsspeicher sein.

```bf-figure
{
  "kind": "flow",
  "title": "Was bei jedem Token passiert",
  "steps": [
    { "label": "Das Modell bleibt in seiner Datei", "note": "bfi, unsere eigene Engine, lässt die Experten auf Ihrem Laufwerk, wenn nicht alle in den Arbeitsspeicher passen.", "hue": "make" },
    { "label": "Ein Token braucht einige Experten", "note": "bfi liest sie aus der Datei, sofern sie nicht schon im Arbeitsspeicher sind.", "hue": "run" },
    { "label": "Die meistgenutzten bleiben im Arbeitsspeicher", "note": "Das nächste Token, das sie braucht, muss nicht auf das Laufwerk warten.", "hue": "run" },
    { "label": "Sie bekommen dieselbe Antwort", "note": "Wie viel im Arbeitsspeicher liegt, ändert das Tempo, nicht den Text.", "hue": "good" }
  ],
  "caption": "Das Laufwerk übernimmt einen Teil dessen, was sonst der Arbeitsspeicher leistet. Deshalb läuft ein größeres Modell, und deshalb läuft es langsamer."
}
```

## Was wir gemessen haben

Zwei dieser Modelle haben wir in voller Größe ausgeführt, auf einem PC mit Ryzen 7 7735HS, 62,8 GiB Arbeitsspeicher und einem NVMe-Laufwerk.

```bf-figure
{
  "kind": "bars",
  "title": "Tokens pro Sekunde auf unserem Test-PC (höher ist besser)",
  "max": 6,
  "rows": [
    { "label": "GLM 4.5 Air, 73 GB, größer als der Arbeitsspeicher", "value": 0.9, "note": "0,9 bis 1,2", "hue": "accent" },
    { "label": "Qwen3 30B-A3B, 18,6 GB, ganz im Arbeitsspeicher", "value": 5.6, "note": "5,6 bis 5,9", "hue": "run" },
    { "label": "Qwen3 30B-A3B, Experten auf 8 GiB begrenzt, erste Antwort", "value": 3.4, "note": "3,4 bis 3,7", "hue": "make" },
    { "label": "Qwen3 30B-A3B, Experten auf 8 GiB begrenzt, zweite Antwort", "value": 3.1, "note": "3,1 bis 3,3", "hue": "make" }
  ],
  "caption": "Beide Modelle sind Q4_K_M-Dateien und liefen auf der CPU. Jeder Balken zeigt das untere Ende seines Bereichs."
}
```

Bei GLM 4.5 Air kam das erste Token eines kurzen Prompts 25 bis 28 Sekunden nach dem Laden. Ein langer Prompt braucht viel länger: Bei etwa 1.100 Token, rund zwei Seiten Text, dauerte es drei Minuten bis zum ersten Token.

Das Diagramm zeigt die Befehlszeile `bfi`. In der Engine der VS-Code-Erweiterung schrieb GLM 4.5 Air 0,9 bis 1,1 Token pro Sekunde und Qwen3 30B-A3B 4,4 bis 5,4, wenn alles im Arbeitsspeicher lag.

Die Zeilen zu Qwen3 zeigen einen zweiten Nutzen. Mit auf 8 GiB begrenzten Experten belegte dieses 18,6-GB-Modell insgesamt 9,3 GB Arbeitsspeicher. Auch wenn ein Modell hineinpasst, können Sie ihm also weniger geben und den Rest für Ihre anderen Programme behalten.

## Ihre anderen Programme gehen vor

Sie müssen keine Speichergröße ausrechnen. Die Engine nimmt, was frei ist, abzüglich 2 GiB. Solange das Modell geladen ist, gibt sie innerhalb weniger Sekunden Speicher zurück, wenn andere Programme ihn brauchen, und nimmt ihn später wieder. Zum Test haben wir mitten in einer Antwort ein Programm gestartet, das 6 GB belegte. Das Modell hielt sein Tempo.

Wenn Sie die Größe selbst wählen möchten, nutzen Sie in der Erweiterung die Einstellung `builderforce.localModels.expertMemory` oder auf der Befehlszeile, auch für `bfi serve`, die Umgebungsvariable `BFI_EXPERT_MEMORY`. Ein Wert sieht aus wie `24GiB`. Auf einem Mac meldet das System mehr freien Speicher, als wirklich da ist. Legen Sie dort eine Größe fest, wenn Ihr Mac anfängt, Speicher auszulagern.

## Was Sie ihm geben sollten und was nicht

```bf-figure
{
  "kind": "compare",
  "title": "GLM 4.5 Air bei etwa einem Token pro Sekunde",
  "columns": [
    { "title": "Arbeit, die warten kann", "hue": "good", "items": ["Die Durchsicht eines Dokuments, das Sie nicht hochladen dürfen", "Eine zweite Meinung zu einem Plan", "Ein erster Entwurf, abends gestartet", "Arbeit im Zug oder in einem geschlossenen Netz"] },
    { "title": "Hier ein kleineres oder ein Cloud-Modell nutzen", "hue": "muted", "items": ["Ein Live-Chat", "Schnelle Änderungen, während Sie zusehen", "Ein Agent, der viele Schritte macht", "Alles, was Sie in der nächsten Minute brauchen"] }
  ],
  "caption": "Starten Sie es, machen Sie etwas anderes und kommen Sie zur fertigen Antwort zurück."
}
```

**Privat und offline.** Ist das Modell heruntergeladen, braucht es keine Verbindung. Ihr Prompt und die Antwort werden auf Ihrem Rechner verarbeitet und gehen an keinen Modellanbieter. Wenn Sie in der Erweiterung angemeldet sind, können fertige Chats mit Ihrem BuilderForce-Konto synchronisiert werden. Wählen Sie den Modus **Nur lokal**, damit auch der Verlauf auf Ihrem Rechner bleibt.

**Zählt nicht gegen Ihren Tarif.** Durchläufe auf Ihrem Gerät laufen auf Ihrem Rechner und verbrauchen daher in keinem Tarif Ihr Kontingent.

## Wo es in der Methode steht

Builderforce folgt einem Bogen, Idee → Bauen → Betreiben → Messen → Reichweite. Darin liegt eine Schleife, um von der Idee in die Phase Bauen zu kommen: Lesen → Beweisen → Bauen. Lesen und Beweisen kosten nichts, damit die Entscheidung zu bauen eine echte Entscheidung ist.

Freigeschaltet wird hier **Beweisen**. In diesem Schritt ordnen Sie die Wege, eine Idee zu prüfen, vom günstigsten an und notieren die Zahl, bei der Sie aufhören würden. Das verdient eine sorgfältige zweite Meinung, und es geschieht, solange die Idee noch vertraulich ist. Bisher konnte BuilderForce Ihnen diese Meinung nur von einem Modell geben, das in Ihren Arbeitsspeicher passte, oder aus der Cloud.

Jetzt kann es dafür auch ein größeres Modell auf Ihrem eigenen Rechner ausführen. Beweisen verträgt auch die Wartezeit: Zwanzig Minuten sind wenig gegen Wochen, in denen das Falsche gebaut wird. Danach bauen Sie mit schnelleren Modellen, und in der Phase Messen prüfen Sie das Ergebnis an der Zahl, die Sie notiert haben.

## Ausprobieren

Sie brauchen ein Mixture-of-Experts-Modell, ein schnelles Laufwerk und genug freien Platz für den Download. Beginnen Sie mit Qwen3 30B-A3B: Mit 18,6 GB ist es das einfachere der beiden.

```sh
bfi fit Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-30B-A3B-GGUF:Q4_K_M
bfi serve
```

`bfi fit` sagt Ihnen vor dem Download, ob das Modell auf Ihrem Rechner laufen kann. Solange `bfi serve` läuft, finden die Erweiterung und BuilderForce Desktop es und führen seine Modelle unter **Auf diesem Gerät** auf. Für GLM 4.5 Air setzen Sie in den ersten beiden Befehlen `unsloth/GLM-4.5-Air-GGUF:Q4_K_M` ein. Sie brauchen bfi 2026.12.33 oder neuer.

Zwei Grenzen gibt es. Es läuft auf der CPU, nicht auf der Grafikkarte. Und es läuft nicht im Browser, wo eine Seite höchstens 4 GiB Arbeitsspeicher bekommt.

```bf-figure
{
  "kind": "launch",
  "title": "Holen Sie es sich",
  "links": [
    { "label": "BuilderForce Desktop oder bfi herunterladen", "href": "/download", "note": "Die Desktop-App für Ihren Rechner und die Befehlszeile für Entwickler", "hue": "make" },
    { "label": "Mehr über die Engine", "href": "/open-source/builderforce-inference", "note": "Was bfi ist, was es unterstützt und wie es lizenziert ist", "hue": "build" }
  ]
}
```

---

**Weiterlesen:** [Ihre eigenen KI-Modelle, auf Ihrem eigenen Rechner](/blog/local-models-in-the-desktop-app) · [Lesen, beweisen, bauen: warum das Lesen einer Idee nichts kosten sollte](/blog/read-prove-build-the-inner-loop)

[Laden Sie es herunter](/download), stellen Sie ihm eine Frage, die warten kann, und lesen Sie die Antwort am nächsten Morgen.
