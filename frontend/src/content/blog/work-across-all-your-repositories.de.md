Echte Produkte leben selten in nur einem Repository. Hier liegt eine API, dort eine Web-App, daneben eine gemeinsame Bibliothek, und die interessanten Fehler sind die, die über diese Grenzen hinweg entstehen.

Ein Agent sah das nicht so. Auf einem Repository geöffnet, wusste er nichts von den anderen: weder von ihren Regeln noch von ihrer Architektur noch davon, wie alles zusammenpassen soll. Auf dem übergeordneten Ordner geöffnet, sah er keines davon, denn dieser Ordner ist kein Repository und hat nichts zu lesen. Und die Notizen, die Sie dafür geschrieben hatten, die Teamregeln und die Architekturbeschreibung, lagen in einem versteckten Ordner auf einem einzigen Laptop.

```bf-figure
{
  "kind": "compare",
  "title": "Was der Agent beim Start weiß",
  "columns": [
    { "title": "Vorher", "hue": "muted", "items": ["Auf dem API-Repo geöffnet: kennt die Regeln der API, nichts von der Web-App", "Auf dem übergeordneten Ordner geöffnet: kennt die Regeln keines Repos", "Hooks laufen nur für das eine geöffnete Repo", "Teamregeln und Architekturnotizen liegen auf einem Laptop"] },
    { "title": "Jetzt", "hue": "make", "items": ["Den Ordner öffnen, der Ihre Repos enthält", "Die Regeln jedes Repos erreichen den Agenten, mit dem Namen des Repos beschriftet", "Die Hooks jedes Repos laufen in diesem Repo", "Die Notizen wandern mit git clone"] }
  ],
  "caption": "Die Änderung ist kein klügerer Agent. Es ist ein Agent, der endlich mit dem ganzen Produkt vor Augen startet."
}
```

## Ein Ordner, jedes Repository

Öffnen Sie den Ordner, der Ihre Repositories enthält, etwa einen `code/`-Ordner mit einer API, einer Web-App und einer Bibliothek. Die BuilderForce-Erweiterung findet jedes Repository darin, bis zu drei Ebenen tief, und behandelt jedes für sich.

```bf-figure
{
  "kind": "flow",
  "title": "Vom Ordner voller Repos zu einem Agenten",
  "steps": [
    { "label": "Ihr Ordner", "note": "Selbst kein Repository. Er enthält nur mehrere.", "hue": "idea" },
    { "label": "Jedes Repo", "note": "Bis zu drei Ebenen tief gefunden, jedes mit seinem eigenen .builderforce-Ordner.", "hue": "read" },
    { "label": "Eigene Regeln, Hooks und Architektur", "note": "Dauerhafte Regeln, Lebenszyklus-Hooks sowie Kontext, Architekturnotizen und Projektkarte des Repos.", "hue": "make" },
    { "label": "Ein Agent", "note": "Gestützt auf ein gemeinsames Bild aller Repos, wobei jede Regel an das Repo gebunden bleibt, aus dem sie stammt.", "hue": "run", "tag": "ein Bild" }
  ],
  "caption": "Nichts wird zu einem einzigen Klumpen verschmolzen. Jedes Repository behält sein eigenes Mitspracherecht, und der Agent sieht sie nebeneinander."
}
```

## Was Sie jetzt tun können

- **Eine Änderung über Repositories hinweg anfragen**, und der Agent arbeitet in einem Gespräch mit allen: ein Feld in der API ergänzen, es in der Web-App nutzen, die Bibliothek aktualisieren, von der beide abhängen.
- **Die Regeln jedes Repos in diesem Repo belassen.** Dauerhafte Regeln erreichen den Agenten unter einer Überschrift mit dem Namen des Repos. So werden die Konventionen der API nicht versehentlich auf die Web-App angewendet, und niemand muss sie in einen übergeordneten Ordner kopieren.
- **Darauf vertrauen, dass Hooks dort laufen, wo sie hingehören.** Die Lebenszyklus-Hooks eines Repos laufen in diesem Repo, und die Freigabeabfrage zeigt, aus welchem Repo jeder Befehl stammt, bevor Sie zustimmen.
- **Alles mit einem Scan auffrischen.** Der Workspace-Scan aktualisiert Kontext, Architekturnotizen und Projektkarte jedes Repos, und der Agent stützt sich auf das gemeinsame Bild.
- **Ihr Setup ans Team weitergeben.** Der `.builderforce`-Ordner ist jetzt dafür gedacht, eingecheckt zu werden. Nur maschinenlokale Ausgaben bleiben außerhalb von git: Caches, Indizes, Logs, Traces und Sitzungsnotizen. Ihre Regeln, Hooks, Entwürfe sowie Architektur, Kontext und Projektkarte wandern mit einem `git clone` auf den Rechner jedes Entwicklers, sodass ein neues Teammitglied mit dem startet, was der Rest des Teams dem Agenten schon beigebracht hat.

Öffnen Sie ein einzelnes Repository, ändert sich nichts. Neu ist nur der Fall, der bisher keine Antwort hatte.

## Wo es in der Methode steht

Der Bogen lautet Idee, Make, Run, Measure, und innerhalb von Make läuft die Schleife [Lesen, Beweisen, Bauen](/blog/read-prove-build-the-inner-loop). Dies schaltet **Lesen** frei, den ersten Schritt. Lesen ist nur etwas wert, wenn der Agent das echte System liest, und ein echtes System besteht aus mehreren Repositories. Ein Agent, der nur eines gelesen hat, baut in der Lücke zwischen ihnen selbstsicher das Falsche.

Sobald Lesen das ganze Produkt abdeckt, werden auch Beweisen und Bauen besser: Der Plan nennt die betroffenen Repos, und eine Änderung wird an den Regeln des Repos geprüft, in dem sie landet. Weil die Notizen eingecheckt sind, wird dieses Lesen geteilt: Wer als Nächstes den Ordner öffnet, auf welchem Rechner auch immer, startet auf demselben Boden.

---

**Weiterlesen:** [Ihr Code als 3D-Bild, mit dem Code daneben](/blog/see-your-code-as-a-3d-picture) · [Lesen, beweisen, bauen: die innere Schleife](/blog/read-prove-build-the-inner-loop)

[Öffnen Sie ein Canvas](/create) und starten Sie mit dem ganzen Produkt.
