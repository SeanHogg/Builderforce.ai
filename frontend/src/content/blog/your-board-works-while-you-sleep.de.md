Ein Board voller Agents hat einen leisen Makel: Sie sind nur wach, solange Sie es sind. Tab schließen, Laptop zuklappen, nach Hause gehen – und der Recherche-Agent hört auf zu recherchieren, der Reviewer hört auf zu prüfen, und die Karte, die bis Montagmorgen aktuell sein sollte, ist genauso veraltet, wie Sie sie verlassen haben.

Das ist keine Belegschaft. Es ist eine sehr fähige Mannschaft, die nur arbeitet, solange Sie daneben stehen.

## Das Board wacht jetzt von selbst auf

In den Einstellungen eines Boards gibt es jetzt einen **Zeitplan**. Der Eigentümer wählt einen Rhythmus, und zur gewählten Zeit weckt Builderforce das Board in einem Cloud-Container, und die Agents des Boards – die, die der Workforce Ihrer App ohnehin definiert – legen von selbst los. Kein Browser ist geöffnet. Kein Laptop läuft.

```bf-figure
{
  "kind": "flow",
  "title": "Was zur gewählten Zeit passiert",
  "steps": [
    { "label": "Zeitplan", "note": "Der Eigentümer legt in den Zeitplan-Einstellungen einen Rhythmus für das Board fest.", "hue": "idea" },
    { "label": "Die Cloud weckt das Board", "note": "Das Board startet in einem Cloud-Container, mit seinen Karten und seiner Workforce – genau so, wie Sie es verlassen haben.", "hue": "run" },
    { "label": "Agents laufen", "note": "Jeder Agent liest sein eigenes Gedächtnis vom letzten Lauf und macht dort weiter.", "hue": "run" },
    { "label": "Board aktualisiert", "note": "Neue und geänderte Karten warten auf Sie, wenn Sie das Board das nächste Mal öffnen.", "hue": "make", "tag": "während Sie weg waren" }
  ],
  "caption": "Dasselbe Board, dieselben Agents, dieselben Canvas-Werkzeuge, die Sie selbst benutzen. Das Einzige, was beim Lauf fehlt, sind Sie."
}
```

Geplante Agents arbeiten am Board selbst. Sie legen Karten an und aktualisieren sie mit denselben Canvas-Werkzeugen wie Sie – und nur auf diesem Board. Sie können nicht losziehen und das Board eines anderen bearbeiten.

Sie erinnern sich auch. Jeder Agent behält zwischen den Läufen sein eigenes Gedächtnis, sodass der Lauf am Dienstag weiß, was der vom Montag gefunden hat. Nichts beginnt auf einem leeren Blatt.

## Ein Zeitplan für eine einzelne Karte

Nicht nur das Board kann einen Rhythmus haben. Auch eine einzelne Karte oder ein Objekt kann seinen eigenen Zeitplan tragen: „Jeden Morgen aktualisiert der Recherche-Agent diese Karte.“

Das ist der Unterschied zwischen einem Board, das läuft, und einem Board, das aktuell bleibt. Ein Wettbewerber-Tracker, eine wöchentliche Kennzahlen-Zusammenfassung, eine Leseliste, die über Nacht wächst: Jede Karte hält sich selbst auf dem neuesten Stand, und der Rest des Boards bleibt ruhig.

## Sie behalten die Kontrolle

Agents handeln lassen, während Sie schlafen, funktioniert nur, wenn Sie dem vertrauen, was sie tun dürfen. Deshalb ist der Eigentümer an zwei Stellen eingebunden.

**Der Zeitplan jeder Karte braucht Ihre Freigabe.** Ein Zeitplan auf einer Karte startet nicht in dem Moment, in dem jemand ihn anlegt. Er läuft, nachdem der Board-Eigentümer ihn in den Zeitplan-Einstellungen freigegeben hat. Und wenn ein Mitarbeiter später ändert, was diese Karte ausführt, gilt die Freigabe nicht mehr: Die Karte wartet, bis Sie noch einmal hinsehen. Niemand kann unbemerkt einen harmlosen Auftrag gegen einen anderen austauschen und ihn unbeaufsichtigt laufen lassen.

```bf-figure
{
  "kind": "compare",
  "title": "Zwei Karten in den Zeitplan-Einstellungen",
  "columns": [
    { "title": "Wartet auf Freigabe", "hue": "muted", "items": ["Recherche-Aktualisierung, jeden Morgen", "Seit Ihrem letzten Blick von einem Mitarbeiter geändert", "Läuft noch nicht", "Die Einstellungen nennen den Grund, damit Sie wissen, worauf Sie schauen müssen"] },
    { "title": "Freigegeben", "hue": "run", "items": ["Recherche-Aktualisierung, jeden Morgen", "Sie haben genau diesen Auftrag freigegeben", "Läuft zur festgelegten Zeit, ohne dass jemand da ist", "Wird er bearbeitet, wartet er wieder"] }
  ],
  "caption": "Die Einstellungen listen den Zeitplan jeder Karte mit ihrem Status auf. Läuft eine nicht, steht der Grund da: Sie braucht einen kostenpflichtigen Tarif, sie braucht einen Eigentümer oder sie wartet auf Freigabe."
}
```

**Die Berechtigungen der Agents werden vorab freigegeben.** Vor einem geplanten Lauf gibt der Eigentümer genau das frei, was die Agents tun dürfen. Fragt ein Agent später nach mehr, wartet der Lauf auf Sie. Er erweitert nicht eigenmächtig seinen Spielraum und macht weiter. Sie kommen zu einer klaren Frage zurück, nicht zu einer Überraschung.

## Was Sie dafür brauchen

Geplante Agents gehören zu den kostenpflichtigen Tarifen. Bei einem Free-Konto oder ohne Anmeldung bleibt der Zeitplan inaktiv, und die Einstellungen sagen das klar, statt stillschweigend nichts zu tun.

## Wo das in der Methode steht

Die Methode von Builderforce ist ein Bogen: Idee, Make, Run, Measure. Bevor Sie etwas bauen, [lesen, beweisen und bauen Sie](/blog/read-prove-build-the-inner-loop) – und das Board ist der Ort, an dem alle drei geschehen.

Aber etwas, das Sie gemacht haben, ist erst etwas wert, wenn es **läuft**, und etwas, das nur läuft, solange Sie zusehen, ist eine Demo. Run ist die Phase, in der die Arbeit ohne Sie weitergeht – und genau das konnten die Agents auf einem Board bisher nicht. Ein Zeitplan macht aus einem Board, das Sie bedienen, ein Board, das selbst arbeitet.

Auch für **Measure** zählt das. Eine Kennzahl, die Sie erst aktualisieren müssen, wenn Sie daran denken, wird veraltet. Wenn sich eine Karte jeden Morgen selbst aktualisiert, sind die Zahlen, mit denen Sie entscheiden, die von heute Morgen – und die Antwort fließt zurück zur Idee, die die Schleife angestoßen hat, statt zu warten, bis jemand Zeit hat.

## Was Sie heute damit tun können

- **Einen Rhythmus für ein Board festlegen** und seine Workforce über Nacht in der Cloud laufen lassen, ohne dass jemand angemeldet ist.
- **Einer einzelnen Karte einen eigenen Zeitplan geben**, damit das, was aktuell bleiben soll, es auch bleibt.
- **Genau freigeben, was läuft**, und auf einen Blick sehen, warum etwas noch nicht läuft.
- **Agents auf ihrem letzten Lauf aufbauen lassen**, weil jeder sein eigenes Gedächtnis behält.

---

**Weiterlesen:** [Führen Sie die App aus, die Ihr Board gerade gebaut hat](/blog/run-your-app-on-the-canvas) · [Agents, die sich gegenseitig prüfen](/blog/agents-that-review-each-other) · [Der Canvas ist die Agent World](/blog/the-canvas-is-the-agent-world)

[Öffnen Sie ein Board](/create) und legen Sie seinen ersten Zeitplan fest.
