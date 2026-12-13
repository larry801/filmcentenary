# Imperial Elegy — Diplomatic Archive

The playing surface uses deep green felt (`#142F29`), ivory paper (`#F3EBD8`), ink (`#29271F`), brass ornament (`#B99A5C`) and vermilion decision seals (`#99392E`). Titles use a classical serif or Song face. Controls use the platform sans with tabular figures. Brass decoration uses `--ie-gilt`. The legacy `--ie-brass` action fill is dark green for contrast on paper.

Edit `src/imperialElegy/design/tokens.json`, run `yarn ie:tokens` and verify `yarn ie:tokens:check` and `yarn ie:contrast`. The Three.js palette reads the same custom properties. `70-archive.css` defines the shared board and desktop archive, followed by `90-phone.css` below 768 px.

The timeline is 56 px high, the seat row 48 px. The archive reserves `clamp(320px, 27vw, 420px)` until collapsed. `mobileTab` is the shared page state. Page changes leave the map mounted. Each page retains its own scroll container. Hidden hotseat clients continue driving bots without rendering private pages. See [UI acceptance](UI_CHECKLIST.md) for the release checks.
