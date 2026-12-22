// Renders compose.html frame by frame (Playwright) using timing.json. Usage: node render.cjs <outdir> [fps]
const { chromium } = require('playwright'); const fs=require('fs'); const path=require('path');
(async()=>{const out=process.argv[2], fps=+(process.argv[3]||30);
const T=JSON.parse(fs.readFileSync(path.join(__dirname,'timing.json')));
fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1080,height:1920}});
await p.addInitScript(t=>{window.TIMING=t}, T);
await p.goto('file://'+path.join(__dirname,'compose.html')); await p.evaluate(()=>document.fonts.ready);
const n=Math.ceil(T.duration*fps);
for(let i=0;i<n;i++){await p.evaluate(t=>window.setT(t), i/fps); await p.screenshot({path:`${out}/${String(i).padStart(5,'0')}.jpg`,type:'jpeg',quality:92});}
await b.close(); console.log('frames',n);})();
