import json,sys,numpy as np,soundfile as sf
from kokoro_onnx import Kokoro
S,D=sys.argv[1],sys.argv[2]
k=Kokoro(f'{S}/models/kokoro-v1.0.onnx',f'{S}/models/voices-v1.0.bin')
june=0.5*k.get_voice_style('af_heart')+0.5*k.get_voice_style('bf_emma')
sc=json.load(open(f'{D}/script.json'))
sr=24000; out=[]; t=0.0; scenes={}; caps=[]; marks={}
for row in sc['lines']:
    scene,gap,text,cap=row[:4]; mk=row[4] if len(row)>4 else {}
    out.append(np.zeros(int(gap*sr),dtype=np.float32)); t+=gap
    a,_=k.create(text,voice=june,speed=1.0,lang='en-us'); a=a.astype(np.float32)
    # trim leading/trailing silence
    nz=np.where(np.abs(a)>0.01)[0]; a=a[max(0,nz[0]-240):nz[-1]+1200]
    dur=len(a)/sr
    if scene not in scenes: scenes[scene]=t-gap*0.5
    for name,f in mk.items(): marks[name]=round(t+f*dur,3)
    caps.append([round(t,3),round(t+dur+0.15,3),cap])
    out.append(a); t+=dur
out.append(np.zeros(int(1.2*sr),dtype=np.float32)); t+=1.2
sf.write(f'{S}/voice.wav',np.concatenate(out),sr)
names=list(scenes); win=[[n,round(scenes[n],3),round(scenes[names[i+1]] if i+1<len(names) else t,3)] for i,n in enumerate(names)]
win[0][1]=0.0
json.dump({'scenes':win,'caps':caps,'marks':marks,'duration':round(t,3)},open(f'{D}/timing.json','w'),indent=1)
print('duration',round(t,2)); print(win); print(marks)
