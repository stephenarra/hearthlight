"""Puts the rendered layers and the page in one file: python build-page.py"""
import base64, json, pathlib
here = pathlib.Path(__file__).parent
b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
audio = {p.stem: b64(p) for p in sorted((here / '../../public/music').glob('*.mp3'))}
html = (here / 'page.html').read_text()
html = html.replace('%%PICTURE%%', 'data:image/jpeg;base64,' + b64(here / '../../public/art/tiles/acorn_house.jpg'))
html = html.replace('%%LOOP%%', repr(round(32 * 3 * 60 / 78 * 44100) / 44100)).replace('%%AUDIO%%', json.dumps(audio))
(here / 'listen.html').write_text(html)
print(len(html) // 1024, 'KB')
