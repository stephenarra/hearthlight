# Music and sounds

One tune, recorded as matching layers that the game fades in and out. The game's files are in `public/music`. When each layer plays is decided by `musicMix` in `src/game/music.ts`.

- `render.py`: the tune, and how the notes become audio. The tune is our own: an old woodland-abbey tune on recorder, lute, fiddle and quiet organ by day, and the same notes slow, low and minor at night. The game passes the tune between instruments every 8 bars and lets it rest (`nextLead` in `music.ts`), so a layer that carries the tune must carry all of it.
- `sounds.py`: every sound effect, made from the same instruments in the same key. Wood is the player's hands; lute, recorder and organ are light and home; wet brush, low drum and horn are ink, raiders and fighting, which has no notes in it. New sounds join one of these three.
- `page.html`: a page for trying the layers outside the game. It runs the game's own player.

To change the music (needs Python with `numpy scipy soundfile`):

    python get-samples.py <samples>
    python render.py <samples> ../../public/music     # add layer names to render only those
    python sounds.py <samples>                         # also rewrites src/game/sounds.json
    python build-page.py                               # optional: makes listen.html

To use recordings from a composer instead, replace the files in `public/music`. Looped layers must all be the same length, with half a second of the loop repeated at both ends; the length is set at the top of `src/game/music.ts`.

Instruments: [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE), CC0.
