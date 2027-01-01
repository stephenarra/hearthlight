"""Puts the music, the sounds and the game's own music player in one page: python build-page.py   (run npm install first)"""
import base64, json, pathlib, subprocess
here = pathlib.Path(__file__).parent
root = here / '../..'
b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
audio = {p.stem: b64(p) for p in sorted((root / 'public/music').glob('*.mp3'))}
bundle = r"""
import { rolldown } from 'rolldown';
const b = await rolldown({ input: 'src/game/music.ts', logLevel: 'silent', transform: { define: { 'import.meta.env.BASE_URL': '""' } } });
console.log((await b.generate({ format: 'iife', name: 'Music' })).output[0].code);
"""
player = subprocess.run(['node', '--input-type=module', '-e', bundle], cwd=root, check=True, capture_output=True, text=True).stdout
html = (here / 'page.html').read_text()
html = html.replace('%%PICTURE%%', 'data:image/jpeg;base64,' + b64(root / 'public/art/tiles/acorn_house.jpg'))
html = html.replace('%%PLACES%%', (root / 'src/game/sounds.json').read_text()).replace('%%PLAYER%%', player)
html = html.replace('%%AUDIO%%', json.dumps(audio))
(here / 'listen.html').write_text(html)
print(len(html) // 1024, 'KB')
