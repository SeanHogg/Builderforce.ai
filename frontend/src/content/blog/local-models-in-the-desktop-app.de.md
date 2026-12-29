Ein KI-Modell auf dem eigenen Rechner auszuführen, war immer mit Hausaufgaben verbunden. Eine Laufzeitumgebung finden. Sie installieren. Herausfinden, ob ein Modell in den Speicher passt, bevor man zwanzig Minuten mit dem Download verbringt. Dann alles mit dem verbinden, was man eigentlich bauen wollte, und hoffen, dass sich beide auf ein Format einigen.

Die meisten kommen nie über den ersten Schritt hinaus, und so bleibt „lokale KI“ etwas, das andere machen.

Diese Lücke ist jetzt geschlossen. BuilderForce Desktop führt Modelle auf bfi aus, unserer eigenen Engine, und die Engine ist in die KI-Projekttypen der App eingebaut. Sie laden eine App herunter, wählen, was Sie bauen möchten, und ein Modell, das zu Ihrem Rechner passt, läuft bereits.

## Vom Download zu einem Modell, das offline läuft

```bf-figure
{
  "kind": "flow",
  "title": "Was nach dem Download von BuilderForce Desktop passiert",
  "steps": [
    { "label": "BuilderForce Desktop herunterladen", "note": "Ein Installationsprogramm für Windows, macOS oder Linux. bfi, die Engine, ist dabei.", "hue": "idea" },
    { "label": "Einen KI-Projekttyp wählen", "note": "Ein Modell von Grund auf bauen, ein vorhandenes anpassen oder ein Wissenspaket erstellen.", "hue": "make" },
    { "label": "Ein Modell passend zu Ihrem Rechner", "note": "BuilderForce Desktop prüft, was Ihr Rechner verkraftet, und lädt ein passendes Modell.", "hue": "make" },
    { "label": "Es läuft offline, ohne Verbrauchsabrechnung", "note": "Lokale Durchläufe laufen auf Ihrem Rechner und zählen nicht gegen Ihren Tarif.", "hue": "run", "tag": "auf Ihrem Rechner" }
  ],
  "caption": "Keine separate Laufzeitumgebung zu installieren und kein Raten, ob ein Modell passt, bevor Sie es herunterladen."
}
```

Die Modellfamilien sind Qwen3 und Bonsai 1-Bit. Auf einem kleineren Rechner lädt BuilderForce Desktop eines der kleinen Bonsai-1-Bit-Modelle mit 248 MB, 572 MB oder 1,16 GB, je nachdem, was Ihr Gerät verkraftet. Sie wählen keine Quantisierung und lesen keine Speichertabelle. Die App rechnet, bevor sie irgendetwas herunterlädt.

Mit einem Modell auf dem Gerät können Sie ohne Konto chatten. Für ein Projekt brauchen Sie ein kostenloses Konto.

## Es ist schneller geworden, und wir haben es gemessen

Ein lokales Modell ist nur nützlich, wenn es auf einem gewöhnlichen Laptop in Lesegeschwindigkeit antwortet. Deshalb hat diese Version den CPU-Pfad angepackt, auf dem die meisten Modelle laufen.

```bf-figure
{
  "kind": "bars",
  "title": "Generierungsgeschwindigkeit vor und nach dieser Arbeit, Tokens pro Sekunde (höher ist besser)",
  "max": 20,
  "rows": [
    { "label": "Qwen3-0.6B Q4_K_M, vorher", "value": 12.6, "note": "12,6", "hue": "muted" },
    { "label": "Qwen3-0.6B Q4_K_M, nachher", "value": 18.5, "note": "18,5 (1,47×)", "hue": "run" },
    { "label": "Qwen3-0.6B Q8_0, vorher", "value": 7.2, "note": "7,2", "hue": "muted" },
    { "label": "Qwen3-0.6B Q8_0, nachher", "value": 12.2, "note": "12,2 (1,71×)", "hue": "run" },
    { "label": "Bonsai-1.7B 1-Bit, vorher", "value": 6.3, "note": "6,3", "hue": "muted" },
    { "label": "Bonsai-1.7B 1-Bit, nachher", "value": 11.1, "note": "11,1 (1,76×)", "hue": "run" }
  ],
  "caption": "Ryzen 7 7735HS, 8 Threads, nur CPU. Mediane aus verschachtelten Durchgängen."
}
```

Auch das Lesen Ihres Prompts ist schneller geworden: Bei Qwen3-0.6B Q4_K_M stieg die Prompt-Verarbeitung über 512 Tokens von 53,7 auf 86,9 Tokens pro Sekunde, 1,62-mal so schnell. Das ist die Wartezeit, bevor das erste Wort erscheint, und sie zählt am meisten, wenn Sie ein langes Dokument einfügen.

Für größere Modelle gibt es einen weiteren Hebel. Beim spekulativen Decodieren schlägt ein kleines Entwurfsmodell die nächsten Tokens vor, und das größere Modell prüft sie. Qwen3-4B mit einem 0,6B-Entwurfsmodell ist 1,41-mal so schnell wie normales Decodieren, und die Ausgabe ist identisch: Der Entwurf ändert, wie schnell Sie die Antwort bekommen, nie, wie sie lautet.

**Wie wir gemessen haben.** Jede Zahl oben stammt aus unseren eigenen Benchmark-Notizen im Repository builderforce-inference, aufgenommen am 23. Dezember 2026 auf einem Laptop mit Ryzen 7 7735HS und 8 Threads. Der Rechner war mit anderer Arbeit beschäftigt, daher haben wir die Versionen vorher und nachher in verschachtelten Durchgängen laufen lassen und geben jeweils den Median an, damit Hintergrundlast beide gleich trifft. In denselben Durchgängen liefen auch llama.cpp und ik_llama.cpp. Wir behaupten nicht, dass bfi schneller ist als eines davon: Ein beschäftigter Rechner taugt für einen Vorher-nachher-Vergleich derselben Engine, aber nicht für eine Rangfolge zwischen Engines. Ein sauberer Vergleich auf einem ruhigen Rechner kommt als Nächstes.

## Zwei Wege dorthin

Die meisten möchten die Desktop-App. Entwickler, die schon eigene Werkzeuge haben, möchten vielleicht nur die Engine. Beides ist dasselbe bfi, und beides gibt es auf einer Download-Seite.

```bf-figure
{
  "kind": "compare",
  "title": "In der Desktop-App oder auf der Befehlszeile",
  "columns": [
    { "title": "BuilderForce Desktop", "hue": "make", "items": ["Ein Installationsprogramm, sonst nichts einzurichten", "Wählt und lädt ein Modell passend zu Ihrem Rechner", "KI-Projekttypen und Wissenspakete", "Funktioniert offline; lokale Durchläufe ohne Verbrauchsabrechnung"] },
    { "title": "Die bfi-Befehlszeile", "hue": "build", "items": ["Eine Release-Binärdatei oder cargo install aus dem Quellcode", "bfi fit prüft vor dem Download, ob ein Modell passt", "bfi serve beantwortet OpenAI-, Anthropic- und Ollama-Clients", "Open Source unter MIT"] }
  ],
  "caption": "Die Installationsprogramme für BuilderForce Desktop enthalten auch die Befehlszeile, wer die App wählt, verzichtet also nicht auf die CLI."
}
```

Auf der Befehlszeile sind es drei Schritte: prüfen, ob ein Modell passt, es laden, es bereitstellen.

```sh
bfi fit Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi pull Qwen/Qwen3-0.6B-GGUF:Q4_K_M
bfi serve
```

Richten Sie dann die Werkzeuge, die Sie schon nutzen, darauf aus. Clients im OpenAI- und Anthropic-Stil nutzen `http://127.0.0.1:11434/v1`; Clients im Ollama-Stil nutzen `http://127.0.0.1:11434`. Das ist der Standardport, und der Port, auf dem bfi tatsächlich lauscht, steht in `~/.builderforce/bfi.json`.

## Wo es in der Methode steht

Builderforce folgt einem Bogen, Idee → Bauen → Betreiben → Messen → Reichweite, und einer Schleife, um von der Idee in die Phase Bauen zu kommen: Lesen → Beweisen → Bauen. Lesen und Beweisen kosten absichtlich nichts, damit die Entscheidung zu bauen eine echte Entscheidung ist.

Ein lokales Modell verlegt den günstigen Teil dieser Schleife auf Ihren eigenen Rechner. Wenn Sie eine Idee mit einem Modell auf dem Gerät lesen oder eine Richtung beweisen, kostet das in keinem Tarif etwas und funktioniert auch im Zug. In der Phase Bauen sind die KI-Projekttypen dann der Ort, an dem Sie bauen: ein eigenes Modell, ein angepasstes Modell oder ein Wissenspaket, aus dem Ihr Modell antwortet. In der Phase Betreiben läuft es auf demselben Rechner weiter, ohne Verbindung und ohne Zähler.

## Was Sie heute damit tun können

- **BuilderForce Desktop herunterladen und am selben Nachmittag ein Modell ausführen**, ohne separate Laufzeitumgebung und ohne Speichertabelle.
- **Einen KI-Projekttyp starten**, der ein Modell von Grund auf baut, ein vorhandenes anpasst oder Ihr eigenes Material in ein Wissenspaket verwandelt.
- **Offline arbeiten.** Durchläufe auf dem Gerät laufen auf Ihrem Rechner und zählen nie gegen Ihren Tarif, ob Free, Pro oder Teams.
- **Ein eigenes Modell trainieren** mit Pro und Teams.
- **Die Engine für sich nutzen.** Installieren Sie die bfi-Befehlszeile, prüfen Sie, ob ein Modell passt, und stellen Sie es den Clients und Skripten bereit, die Sie schon haben.
- **Den Quellcode lesen.** bfi steht unter der MIT-Lizenz, im Repository builderforce-inference.

```bf-figure
{
  "kind": "launch",
  "title": "Holen Sie es sich",
  "links": [
    { "label": "BuilderForce Desktop herunterladen", "href": "/download", "note": "Das Installationsprogramm für Ihren Rechner, dazu die bfi-Befehlszeile für Entwickler", "hue": "make" },
    { "label": "Mehr über die Engine", "href": "/open-source/builderforce-inference", "note": "Was bfi ist, was es unterstützt und wie es lizenziert ist", "hue": "build" }
  ]
}
```

Ein ehrlicher Hinweis, bevor Sie klicken: Die Installationsprogramme sind noch nicht signiert, daher zeigt Ihr Betriebssystem beim ersten Start eine Warnung. Die Download-Seite sagt, welche Option Sie wählen.

---

**Weiterlesen:** [BuilderForce Desktop führt Modelle jetzt selbst aus](/blog/synapse-runs-models-itself) · [Ihr privates Modell, auf Ihrem Rechner](/blog/your-private-evermind-on-your-machine)

[Laden Sie BuilderForce Desktop herunter](/download) und führen Sie Ihr erstes Modell auf Ihrem eigenen Rechner aus.
