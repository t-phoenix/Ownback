# Synthesised music bed + coin clinks (nothing downloaded or licensed). Usage: sound.py <voice.wav> <timing.json> <out.wav>
import sys,json,numpy as np,soundfile as sf
v,sr=sf.read(sys.argv[1]); T=json.load(open(sys.argv[2])); n=len(v); t=np.arange(n)/sr
chords=[[220.0,261.63,329.63],[174.61,220.0,261.63],[196.0,246.94,293.66],[164.81,207.65,246.94]]  # Am F G E
bed=np.zeros(n)
for i,ch in enumerate(chords*8):
    a,b=int(i*2.4*sr),int((i+1)*2.4*sr)
    if a>=n: break
    b=min(b,n); tt=t[a:b]-t[a]; env=np.minimum(1,tt/0.4)*np.minimum(1,(2.4-tt)/0.4)
    bed[a:b]+=sum(np.sin(2*np.pi*f*tt)+0.3*np.sin(2*np.pi*2*f*tt) for f in ch)*env
bed*=0.5+0.5*np.sin(2*np.pi*0.25*t)**2
# drop the music right before the key line, back after it
m=T['marks']; duck=np.ones(n); a,b=m['time']-0.6,m['time']+1.0
duck[(t>a)&(t<b)]=0.05; duck=np.convolve(duck,np.ones(2400)/2400,'same')
fade=np.minimum(1,t/1.0)*np.minimum(1,(t[-1]-t)/1.5)
bed=bed/np.max(np.abs(bed))*10**(-26/20)*duck*fade
clink=np.zeros(n)
for k in ['twice','dev','revealM','revealD','earn','time']:
    s=int(m[k]*sr); L=int(0.5*sr); tt=np.arange(L)/sr
    c=(np.sin(2*np.pi*2637*tt)+0.6*np.sin(2*np.pi*3951*tt)+0.3*np.sin(2*np.pi*5274*tt))*np.exp(-tt*9)
    clink[s:s+L]+=c[:max(0,min(L,n-s))]*10**(-20/20)
mix=v+bed+clink; mix/=max(1.0,np.max(np.abs(mix))/0.98)
sf.write(sys.argv[3],mix,sr)
