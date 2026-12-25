# Not so scary

Ett litet 3D-spel i webbläsaren. Du vaknar i en mörk grotta med en lykta. Ögon öppnas i mörkret, något morrar, något skrapar.
Men det finns ett ljus i slutet av grottan, och de som väntar där ute är inte alls så läskiga.

## Styrning

| | |
|---|---|
| W A S D / piltangenter | gå |
| Mus | titta |
| Shift | spring |
| E / klick | klappa |
| M | ljud av/på |
| Esc | paus |

På mobil och surfplatta: dra till vänster för att gå, till höger för att titta.

## Utveckling

```
npm install
npm run dev      # startar spelet med live-uppdatering
npm run build    # bygger allt till en enda fil: dist/index.html
```

- `src/world.js` – grottan och ängen
- `src/animals.js` – djuren, deras repliker och ögonen i mörkret
- `src/audio.js` – all musik och alla ljud (syntetiserade, inga ljudfiler)
- `src/main.js` – spelaren, berättelsen och spelslingan

Byggt med [Three.js](https://threejs.org) (MIT).
