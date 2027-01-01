# Music

One tune, recorded as matching layers that the game fades in and out. The game's files are in `public/music`. When each layer plays is decided by `musicMix` in `src/game/music.ts`.

- `render.py`: the notes, and how they become audio.
- `page.html`: a page for trying the layers outside the game. Its `mix` is a simpler copy of the game's.

To change the music (needs Python with `numpy scipy soundfile`):

    python get-samples.py <samples>
    python render.py <samples> ../../public/music     # add layer names to render only those
    python build-page.py                               # optional: makes listen.html

To use recordings from a composer instead, replace the files in `public/music`. Looped layers must all be the same length, with half a second of the loop repeated at both ends; the length is set at the top of `src/game/music.ts`.

Instruments: [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE), CC0.
