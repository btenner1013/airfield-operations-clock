# St. Patrick’s Day on the Airfield Operations Clock

March 1–17 inclusive each year in America/Chicago; March 17 runs every 20 s and March 1–16 every 25 s when the C-17 is not active. The C-17 schedule is unchanged and retains priority; its departure can trigger a handoff after 950 ms. Holiday animation is decorative only, works day/night and through weather, respects reduced motion and stops outside its seasonal date window.

The 13-second pass alternates left-to-right/right-to-left; source art is the approved 160-frame transparent leprechaun animation (50 FPS timeline). It shuffles in, performs the original scoop/hop/coin toss toward the center, unveils the rainbow after the toss, and shuffles out the opposite side. No aircraft art is used. The original GIF/WebP is retained separately; only the optimized frame atlas is loaded by the clock, and only during the season. Regenerate with `python tools/generate_stpatrick_atlas.py <approved-transparent.webp>`.
