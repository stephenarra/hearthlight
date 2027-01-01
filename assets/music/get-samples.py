"""Downloads the recorded instruments (VSCO 2 Community Edition, CC0, about 240 MB): python get-samples.py <samples dir>"""
import sys,json,re,os,urllib.parse,urllib.request
from concurrent.futures import ThreadPoolExecutor
t=json.load(urllib.request.urlopen('https://api.github.com/repos/sgossner/VSCO-2-CE/git/trees/HEAD?recursive=1'))['tree']
R={'harp':r'Strings/Harp/.*',
'clar':r'Woodwinds/Clarinet/susLong/.*_v2_.*',
'flute':r'Woodwinds/Flute/susvib/.*_1\.wav',
'violin':r'Strings/Violin Section/susVib/.*_v1\.wav',
'viola':r'Strings/Viola Section/susvib/.*_v1_1\.wav',
'cello':r'Strings/Cello Section/susvib/.*_v1_1\.wav',
'bass':r'Strings/Solo Contrabass/SusNV/.*_v1_rr1\.wav',
'pizz':r'Strings/Cello Section/pizzT/.*_v1_RR[12]\.wav',
'vtrem':r'Strings/Viola Section/trem/.*_v1.*',
'glock':r'Percussion/Glock/.*',
'drum':r'VSCO 1 Percussion/drums/bass/bdrum_(pp|p)_\d\.wav',
'roll':r'VSCO 1 Percussion/drums/bass/bdrum_roll(-quietest|_quieter)\.wav'}
jobs=[]
for k,r in R.items():
  for x in t:
    if x['type']=='blob' and re.fullmatch(r,x['path']) and x['path'].endswith('.wav'):
      jobs.append((k,x['path']))
def go(j):
  k,p=j; os.makedirs(f'{sys.argv[1]}/{k}',exist_ok=True); o=f'{sys.argv[1]}/{k}/'+p.split('/')[-1].replace('#','s')
  if not os.path.exists(o):
    d=urllib.request.urlopen('https://raw.githubusercontent.com/sgossner/VSCO-2-CE/master/'+urllib.parse.quote(p),timeout=90).read()
    open(o,'wb').write(d)
with ThreadPoolExecutor(12) as e:list(e.map(go,jobs))
print(len(jobs))
