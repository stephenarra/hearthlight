"""Downloads the recorded instruments (VSCO 2 Community Edition, CC0, about 300 MB): python get-samples.py <samples dir>"""
import sys,json,re,os,urllib.parse,urllib.request
from concurrent.futures import ThreadPoolExecutor
t=json.load(urllib.request.urlopen('https://api.github.com/repos/sgossner/VSCO-2-CE/git/trees/HEAD?recursive=1'))['tree']
R={'harp':r'Strings/Harp/.*',
'whistle':r'Woodwinds/Flute/susNV/.*(_v3_|C5_v2_|E5_v2_|C6_v1_).*',
'flute':r'Woodwinds/Flute/susvib/.*_1\.wav',
'fiddle':r'Strings/Solo Violin/Arco Vib/.*_p\.wav',
'violin':r'Strings/Violin Section/susVib/.*_v1\.wav',
'viola':r'Strings/Viola Section/susvib/.*_v1_1\.wav',
'cello':r'Strings/Cello Section/susvib/.*_v1_1\.wav',
'bass':r'Strings/Solo Contrabass/SusNV/.*_v1_rr1\.wav',
'pizz':r'Strings/Cello Section/pizzT/.*_v1_RR[12]\.wav',
'spic':r'Strings/Cello Section/spic/.*_v1_RR[12]\.wav',
'vtrem':r'Strings/Viola Section/trem/.*_v1.*',
'ctrem':r'Strings/Cello Section/trem/.*_v1.*',
'horn':r'Brass/F Horn/sus/.*_v1_1\.wav',
'bassoon':r'Woodwinds/Bassoon/sus/.*_v1_1\.wav',
'organ':r'Keys/Organ/Quiet/NT5_Man3Quiet_.*\.wav',
'lute':r'Strings/Solo Violin/Pizz/.*_p_RR\d\.wav',
'glock':r'Percussion/Glock/.*',
'drum':r'VSCO 1 Percussion/drums/bass/bdrum_(pp|p)_\d\.wav',
'hand':r'VSCO 1 Percussion/drums/other/ethnic/giant/hand/EthnicLargeHand_hit_(p|mp)_\d\.wav',
'tap':r'VSCO 1 Percussion/drums/other/ethnic/congo/open/ethnicLowOpen_hit_pp_\d\.wav',
'war':r'VSCO 1 Percussion/drums/other/ethnic/giant/mallet/EthnicLargeMallet_hit_(mf|f)_1\.wav',
'roll':r'Percussion/Timpani/Rolls/Timpani1_Roll_v3_rr1_Sum\.wav',
'swell':r'VSCO 1 Percussion/varMetal/Cymbals/susp/susp_hit_softmall_roll2_cresc\.wav',
'click':r'VSCO 1 Percussion/varWood/wood_click_pp_\d\.wav',
'knock':r'VSCO 1 Percussion/varWood/log_drum/slitdrum\d_mp_\d\.wav',
'snap':r'VSCO 1 Percussion/varWood/slapstick_quiet\d\.wav',
'shake':r"VSCO 1 Percussion/varWood/Camo's Shaker/shake\d\.wav",
'gong':r'VSCO 1 Percussion/varMetal/Gong/gong_hit_p\.wav'}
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
