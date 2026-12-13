const fs=require('fs');const vm=require('vm');
const msgs=[];const self={postMessage:m=>msgs.push(m)};
const ctx={self,performance:{now:()=>Number(process.hrtime.bigint())/1e6},setTimeout,clearTimeout,console,Date,Math,Uint8Array,Uint16Array,Int8Array,JSON,Object,Array,String,Number,Error,Set,Map,btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary')};
vm.createContext(ctx);
for(const f of ['charset.js','nut.js','programs.js','worker-main.js']) vm.runInContext(fs.readFileSync(require('path').join(__dirname,'..','src')+'/'+f,'utf8'),ctx);
const CH=require(require('path').join(__dirname,'..','src','charset.js'));
const HPc=ctx.self.HP41; const op=HPc.prototype.press, orl=HPc.prototype.release; const log=[];
HPc.prototype.press=function(c){const r=op.call(this,c); log.push('P'+c.toString(16)+(r?'':'!')+'@'+this.cycle+(this.awake?'a':'s')); return r;};
HPc.prototype.release=function(f){const r=orl.call(this,f); log.push('R'+(f?'f':'')+(this.releasePending?'pend':'')+'@'+this.cycle); return r;};
const rom=fs.readFileSync((process.env.HP41_ROM||require('path').join(__dirname,'..','roms','41cx.mod')));
const send=d=>self.onmessage({data:d}); const wait=ms=>new Promise(r=>setTimeout(r,ms));
const lcd=()=>{const l=[...msgs].reverse().find(m=>m.type==='lcd');return l?CH.text(l.lcd.chars,l.lcd.punct):''};
(async()=>{ if (process.argv[2]==='combined') {
 send({cmd:'init',roms:[{name:'m',bytes:rom.buffer.slice(rom.byteOffset,rom.byteOffset+rom.length)}],settings:{speed:1}});
 await wait(4000); send({cmd:'tap',codes:[0xc3]}); await wait(500);
 send({cmd:'import',text:fs.readFileSync('/tmp/stress/all1.txt','utf8')});
 for(let i=0;i<60 && !msgs.find(m=>m.type==='importDone');i++) await wait(500);
 send({cmd:'programs'}); await wait(300); console.log('combined:', JSON.stringify([...msgs].reverse().find(m=>m.type==='programs').list.map(p=>p.name+':'+p.lines)));
 process.exit(0); }
 send({cmd:'init',roms:[{name:'m',bytes:rom.buffer.slice(rom.byteOffset,rom.byteOffset+rom.length)}],settings:{speed:1}});
 await wait(4000); send({cmd:'tap',codes:[0xc3]}); await wait(500);
 send({cmd:'import',text:'LBL "AVG"\n+\n2\n/\nEND\nLBL "FACT"\nFACT\nEND\n'}); await wait(5000);
 const seqs=[[0xc3],[0x36],[0x37],[0x13],[0x76],[0x37],[0x32],[0xc4],[0x10],[0x35],[0x31],[0xc4]];
 log.length=0; for(const s of seqs) send({cmd:'tap',codes:s}); await wait(2500); console.log('AVG ->',JSON.stringify(lcd()));
 log.length=0; for(const gap of [1,3,8,15,30]){ for(const s of [[0xc3],[0x36],[0x37],[0x32],[0xc4],[0x11],[0x10],[0x70],[0x84],[0xc4]]) { send({cmd:'tap',codes:s}); await wait(gap);} await wait(2500); console.log('gap',gap,'FACT ->',JSON.stringify(lcd())); log.length=0; }
 
 process.exit(0);
})();
