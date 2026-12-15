# Nose Blackhead Removal Game

A relaxing 3D ASMR pore-cleaning game that runs entirely in the browser (WebGL + Web Audio). No build step, no dependencies to install, no audio files.

## Gameplay

1. **Extract** – clear every blackhead with the extractor loop, fingers, tweezers, suction cup, pore strip or scraper.
2. **Fill** – rub serum over the open pores.
3. **Close** – press ice on the filled pores until they close.

Finish all three phases to clear the level. Each new level has more (and tougher) blackheads.

| Tool | How it works |
|------|--------------|
| Extractor | Press and wiggle the loop over a blackhead |
| Fingers | Press and hold to squeeze |
| Tweezers | Pinch and hold to pull |
| Suction | Hold over an area to draw out several at once |
| Pore strip | Hold ~1 second so it sticks, then release to peel |
| Scraper | Drag across the skin |
| Serum / Ice | Phase 2 and 3 tools |

**Controls:** mouse or touch to use tools · drag the dark background (or the Rotate button) to turn the nose · wheel / pinch to zoom · keys `1`-`6` select tools, `R` rotate, `M` mute.

## Run locally

Just open `index.html`, or serve the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Three.js r128 is loaded from cdnjs. For fully offline use, download `three.min.js` into `js/` and change the `<script>` path in `index.html`.

## Deploy with GitHub Pages

1. Create a new repository and push these files to the `main` branch.
2. Go to **Settings → Pages**.
3. Under *Build and deployment*, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
4. Your game will be live at `https://<username>.github.io/<repository>/`.

## Project structure

```
index.html        page + UI markup
css/style.css     styling
js/audio.js       synthesized ASMR sounds (Web Audio)
js/game.js        3D scene, skin height-field, pores, tools, game loop
```

## Tweaking

- Skin shape: `noseHeight()` in `js/game.js`.
- Number and size of blackheads: `generatePores()` and `startLevel()`.
- Tool strength and radius: the `TOOLS` table and `applyTool()`.
- Colors: CSS variables at the top of `css/style.css`.

## Notes

This is an independent, from-scratch implementation inspired by the idea of 3D blackhead-removal games. It is not affiliated with or copied from any other site.

---

## Ringkasan (Bahasa Indonesia)

Game 3D relaksasi ala ASMR untuk membersihkan komedo di hidung, berjalan langsung di browser. Cara upload ke GitHub: buat repository baru, upload semua file di folder ini, lalu aktifkan **Settings → Pages** (branch `main`, folder root). Game akan online di `https://username.github.io/nama-repo/`.

## License

MIT – see `LICENSE`.
