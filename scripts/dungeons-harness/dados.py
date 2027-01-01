"""Dados da página de teste das Dungeons (dados.js, fora do Git): textos, prêmios, itens e monstros lidos do código; vitórias do ranking inventadas. Ver entry.js."""
import re,json,os
from pathlib import Path
H=Path(__file__).resolve().parent; A=H.parents[1].as_posix()+'/'
h=open(A+'third-party/midgard/files/src/map/midgard/dungeon_premio_dados.hpp',encoding='utf-8').read()
def arr(t): return json.loads(re.sub(r',\s*\]',']',t.replace('{','[').replace('}',']')))
B=[]
for m in re.finditer(r'^\t(\{ 90\d+, .*\}),$',h,re.M):
    id,mat,carta,dias,eq,ca,vis,raro=arr(m[1]); B.append([id,dias,{'mat':mat,'carta':carta,'eq':eq[0],'ca':ca[0],'vis':vis,'raro':raro}])
PR=[]
for m in re.finditer(r'^\t(\{ 91\d+, .*\}),$',h,re.M): PR.append(arr(m[1]))
def um(n): return arr(re.search(n+r'\[\] = (\{.*?\});',h,re.S)[1])
UT=um('UTEIS'); VI=um('VITRINE'); US=um('USOS')
c=open(A+'third-party/midgard/files/src/map/midgard/dungeon_premio.cpp',encoding='utf-8').read()
C={m[1]:json.loads('['+m[2]+']') for m in re.finditer(r'\{ "(\w+)", \{ ([\d, ]+) \}, \d+, \d+ \}',c)}
L={m[1]:[int(m[2]),int(m[3])] for m in re.finditer(r'\{ "(\w+)", \{ [\d, ]+ \}, (\d+), (\d+) \}',c)}
rec=[[321000,402000,655000],[321000,410000,0],[290000,0,0],[0,0,0]]
P={"hoje":1,"vira":3000,"seg":500000,"gm":1,"c":C,"seals":146,"passes":1,"coracao":[0,2],
 "d":[[b[0],b[1],[i%3,2],[i%4,4],rec[min(i%5,3)],0,b[2]] for i,b in enumerate(B)],"uso":US,
 "p":[[p[0],p[1],p[2],[0,1],[0,4],2 if i==4 else 0,[95000,130000,0,0,0] if i==4 else [0]*5,[0]*5,int(i==4),0,p[3]] for i,p in enumerate(PR)],
 "sem":{"v":[90001,90002,90008],"n":4,"pego":0},"loja":{"eq":1,"mat":2},"vit":VI[:5],"of":[B[7][2]['eq'][2][0],B[1][2]['eq'][1][0],B[9][2]['eq'][0][0]],
 "ut":[[u[0],u[1],u[2],u[3],1 if i==0 else u[3] if i==4 else 0] for i,u in enumerate(UT)],"bar":{"f":[[[4495,1],[300571,2],[300358,4]],[[27002,1],[4059,1],[300193,2]]],"q":[[12,221],[3,86],[0,26],[1,5]]},"arm":B[0][2]['vis'][:3]+B[8][2]['vis'][:1]+VI[1:2],"tem":{"490466":1,"59871":12,"59700":7}}
pc={"c":C,"p":C,"v":[[p[0],p[1],100] for p in PR],"l":L,"d":[[b[0],b[1],2,4,b[1]] for b in B],"it":{str(b[0]):b[2] for b in B},"ip":{str(b[0]):b[2] for b in B}}
ids=set()
def anda(x):
    if isinstance(x,dict): [anda(v) for v in x.values()]
    elif isinstance(x,list): [anda(v) for v in x]
    elif isinstance(x,int) and x>4000: ids.add(x)
ach=[int(x) for x in re.findall(r'^\s*\[\d, (\d+),',open(A+'../docs/encantamentos/achados.json',encoding='utf-8').read(),re.M)]
hp=open(A+'third-party/midgard/files/src/map/midgard/dungeon_premio.hpp',encoding='utf-8').read()
arc=[int(x) for l in re.findall(r'ARCANOS(?:_INV)?\[\] = \{ (.*?) \}',hp) for x in l.split(',')]
anda([ach,arc,P["d"],P["p"],UT,VI,US,59878,59879,59778,59779,59780,4495,300571,300358,27002,4059,300193])
nome={}
import sys; sys.path.insert(0,A+'scripts')
from pathlib import Path
import item_catalog as IC
D=Path(os.environ.get('RAGNAROK_RAIZ', 'J:/Games/Ragnarok'))/'dados/state/assets/System'
for f in ('itemInfo_server.lua','itemInfo_client.lub','itemInfo.lua','itemInfo_fix.lua'):
    for i,e in IC.load_items(D/f).items():
        if i in ids:
            nome[i]=[e['name'],e['res'].encode('cp949','replace').decode('latin1'),int(e['cls'])]
for x in json.load(open(A+'patches/dungeons/itens.json',encoding='utf-8'))+json.load(open(A+'patches/cozinha/itens.json',encoding='utf-8')):
    i=x['id']; o=nome.get(i,['','',0]); arte=x.get('arte') or ''
    try: arte=arte.encode('cp949').decode('latin1')
    except Exception: pass
    nome[i]=[x['nome'],arte or o[1],x.get('view',o[2]) or 0]
print('sem nome',sorted(i for i in ids if i not in nome))
N=re.findall(r"\{ id: (9\d{4}), n: [\"'](.*?)[\"'], k: 'n',(?: prova: '(.*?)',)?.*?e: \['(\w+)'.*?vida: (\[.*?\]), reviver: (\[.*?\]), tempo: (\[.*?\])",open(A+'patches/dungeons/DungeonNossas.js',encoding='utf-8').read())
PV=[]
for id,n,pr,mapa,v,r,t in N:
    if pr: v=json.loads(v);t=json.loads(t); PV.append([int(id),n,mapa,250,pr,[round(x*1000) for x in v],json.loads(r),[x*60 for x in t],[round(x*500) for x in v],[x*90 for x in t]])
OFFL=[[int(id),n,json.loads(v),json.loads(r),json.loads(t)] for id,n,pr,mapa,v,r,t in N if not pr]
mobs=dict(re.findall(r"(30\d{3}): '(\w+)'",open(A+'scripts/mochila/dungeons.py',encoding='utf-8').read()))
import random; random.seed(3)
G=[['Dearlord',4332,273],['Emperor',4315,265],['TiffaCura',4316,257],['Feiticeira',4313,254],['Lamina',4306,251]]
def vit(id,d,k,prova,mao,gente,ms,at):
    g=[]
    for i,(n,cl,nv) in enumerate(G[:gente]):
        x=int(ms/1000*random.choice([3e6,9e6,2.2e7])); g.append([n,cl,nv,x,random.choice([0,0,1]),int(x/40),random.choice([0,0,2,5])])
    return [id,d,k,prova,mao,gente,ms,sum(x[3] for x in g),sum(x[4] for x in g),max(x[5] for x in g),sum(x[6] for x in g),at,g]
now=1798500000
LG=[vit(100+i,90001+i%9,i%3,0,0,2+i%4,260000+i*31000,now-i*40000) for i in range(16)]
LS=[vit(200+i,(91005 if i%2 else 90001),i%3,i%2,int(i%3==0),1,190000+i*21000,now-i*70000) for i in range(7)]
Q={}
for l,o in ((LG,2),(LS,5)):
    for v in l:
        q=Q.setdefault((v[1],v[2]),[v[1],v[2],0,0,'',0,0,'']); q[o]+=1
        if not q[o+1] or v[6]<q[o+1]: q[o+1]=v[6]; q[o+2]=', '.join(x[0] for x in v[12])
R={'quadro':{'q':list(Q.values()),'n':23},'g':{'l':LG},'s':{'l':LS},'pessoas':{'l':[[i+1,n,c,nv,20-i*3,5-i,9-i*2,int(9e11/(i+1)),int(2.1e7/(i+1)),int(4e8/(i+1)),i*2,18-i*4] for i,(n,c,nv) in enumerate(G)]}}
open(H/'dados.js','w',encoding='utf-8',newline='\n').write('export default '+json.dumps({'P':P,'PC':pc,'PV':PV,'L':OFFL,'mobs':mobs,'nome':nome,'R':R},ensure_ascii=False))
print(len(B),len(PR),len(PV),len(OFFL),len(mobs),len(nome))
