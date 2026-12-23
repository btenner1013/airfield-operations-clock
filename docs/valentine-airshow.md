# Valentine airshow
The approved decorative animation recurs February 1 through February 14 in America/Chicago. It is independent of current-weather suppression, but does respect reduced motion and the clock's existing debug/trusted-time controls. It never changes the C-17, Santa, runway, weather, or data-refresh rules.

After an actual C-17 flyby it waits 950 ms; solo starts target 20 seconds apart (initial wait eight seconds). The 13.278-second animation fits inside the original minimum 15-second C-17 slot. If a C-17 starts unexpectedly, the overlay yields. It pauses when the document is hidden and does not catch up on background timers.

The approved visual sequence is stored in `app/valentineAnimation.json` and two compact transparent atlases under `public/assets/valentine`. Two synchronized mirrored jets produce white smoke only from the pointed base to the crease, then peel out through their respective half. A third rolls through in alternating directions and leaves a single diagonal white smoke trail (no drawn arrowhead). Frames were generated from an illustrated F-35 cutout, using screen-space curves and perspective transforms for appearance; this is decorative, not a real flight simulation. No wallpaper or instrument is embedded in the assets.

To regenerate (optional, requires Python Pillow and NumPy):
```
python tools/generate_valentine_assets.py tools/valentine-aircraft-source.png
```
Re-run `npm test` and the Pages build. If the sequence duration changes, update the matching constant in `app/valentineSeason.ts` and check it still fits the C-17 slot.
