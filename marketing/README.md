# Marketing — kit de pré-lançamento

- `kit/` — peças prontas (abra `kit/index.html`; leia `kit/LEIA-ME.md` antes de divulgar).
- `src/` — gerador: as peças são desenhadas em HTML com as cores e fontes da marca e renderizadas pelo Playwright.

```bash
python3 marketing/src/jingle.py marketing/build/audio   # trilha e vinheta originais (numpy)
node marketing/src/build-static.cjs                     # posts, stories, cartões, capas e PDFs
node marketing/src/build-videos.cjs                     # vídeos MP4 (ffmpeg) — --stills para prévia rápida
python3 marketing/src/build-gallery.py                  # kit/index.html
```

Mudou o nome, a cor ou um texto? Edite `src/static.cjs` / `src/videos.cjs` e rode de novo.
