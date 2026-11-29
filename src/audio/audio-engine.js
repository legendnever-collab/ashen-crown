import {SCORE} from './score.js';
// Soft, layered Web Audio synthesis (v0.4): detuned pads through low-pass filters, harp/pluck
// voices, breathy flute with vibrato, FM celesta, gentle percussion, a generated stereo reverb
// and a bus compressor. Everything is synthesized at runtime — no samples or external files.
const hz=p=>440*2**((p-69)/12);
const MUSIC=.5,SFX=.6,WET=.32/(.45*MUSIC); // output levels; WET keeps the v0.4 reverb mix at the default BGM .45
const TRIADS={M:[0,4,7],m:[0,3,7],'7':[0,4,7,10],sus:[0,5,7]};
// v2.6.1 (the user's request 2026-11-22 22:33: 「BGM에도 조금 더 신경을 쓰자 … 몰입감」): instruments sit apart in the stereo field;
// every pass of a piece is a little different (a harmony voice under the tune on alternate passes, a quiet pass now and then,
// a walking bass, slight human timing); battle music follows the fight's intensity (setIntensity, 0–1).
const PAN={harp:-.35,pluck:.3,celesta:.25,strings:-.15,horn:.12,flute:-.05,lowpad:0,pad:0,softpad:0,bass:0};
let hum=20261122;const jitter=()=>{hum=(hum*1664525+1013904223)>>>0;return hum/4294967296;};
export class AudioEngine{
 constructor(storage){this.storage=storage;this.intensity=.5;this.prefs={music:.45,sfx:.45,muted:false,paused:false};try{Object.assign(this.prefs,JSON.parse(storage.getItem('ashen-crown:audio:v1')||'{}'));}catch{}for(const k of ['music','sfx'])this.prefs[k]=Number.isFinite(this.prefs[k])?Math.max(0,Math.min(1,this.prefs[k])):.45;if(typeof this.prefs.recording!=='boolean'){
   const phone=/Android|iPhone|iPad|iPod/i.test(globalThis.navigator?.userAgent||'');
   this.prefs.recording=phone&&typeof Audio!=='undefined'&&!!new Audio().canPlayType('audio/mpeg');
  }
  this.scene='title';this.tracks=new Map();this.notes=0;this.transitions=0;this.status='상호작용 후 활성화';this.nextAt=0;this.pos=new Map();}
 compatible(){return !!(this.prefs.recording||this.autoRecording);}
 playRecording(){
  if(!this.unlocked||!this.compatible()||typeof ASHEN_RECORDINGS==='undefined')return;
  if(!this.player){
   this.player=new Audio();
   this.player.loop=true;
   // v2.9.0 review: iOS keeps a media element's volume at 1 (the side buttons set it), so the BGM slider only stops it at 0
   this.player.volume=.5;this.fixedVolume=this.player.volume!==.5;
   this.player.addEventListener('playing',()=>{this.status='내장 연주 재생 중';});
   this.player.addEventListener('error',()=>{this.status='내장 연주를 열 수 없습니다';});
  }
  const player=this.player;
  if(this.recordedScene!==this.scene){
   this.recordedScene=this.scene;
   player.src=ASHEN_RECORDINGS[this.scene];
  }
  player.volume=this.prefs.music;
  if(this.prefs.muted||this.prefs.paused||!this.prefs.music){
   player.pause();
   this.status='음악 정지';
  }else if(this.hidden){
   player.pause(); // v2.9.0 review: the page went to the background — the music waits for the player to come back
  }else if(player.paused){
   player.play().catch(error=>{if(error.name!=='AbortError'&&player.paused)this.status='화면을 눌러 재생';});
  }
 }
 useRecording(){
  if(typeof Audio==='undefined'||typeof ASHEN_RECORDINGS==='undefined'){
   this.status='오디오 미지원';
   return;
  }
  this.autoRecording=true;
  if(this.prefs.recording===false)this.status='합성 연주를 열 수 없어 내장 연주로 재생합니다';
  this.updateGains();
  this.playRecording();
 }
 // v2.9.0 review: the page hidden (app switched, screen off) or shown again
 visibility(hidden){this.hidden=!!hidden;if(hidden)this.player?.pause();else if(this.unlocked)this.activate();}
 async activate(){
  this.unlocked=true;
  // iOS 17+: let the effects (Web Audio) sound with the ring switch on silent, as the native music does
  try{const session=globalThis.navigator?.audioSession;if(session&&session.type!=='playback')session.type='playback';}catch{}
  if(this.compatible())this.playRecording();
  try{
   if(!this.ctx||this.ctx.state==='closed'){
    const C=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!C)throw Error('Web Audio unavailable');
    this.tracks.clear();this.pos.clear();this.ctx=new C();
    try{this.build();}catch(error){
     this.ctx.close().catch(()=>{});
     this.ctx=null;this.master=null;this.sfxGain=null;this.wet=null;
     throw error;
    }
    this.updateGains();
    this.nextAt=this.ctx.currentTime+.08;
    clearInterval(this.timer);
    this.timer=setInterval(()=>this.schedule(),60);
   }
   if(this.ctx.state!=='running'){
    if(!this.compatible()&&!this.fallbackTimer)this.fallbackTimer=setTimeout(()=>{
     this.fallbackTimer=null;
     if(this.ctx?.state!=='running')this.useRecording();
    },900);
    await this.ctx.resume();
   }
   if(this.ctx.state!=='running')return false;
   if(!this.tracks.has(this.scene))this.select(this.scene,true);
   if(!this.compatible())this.status='합성 음악 재생 준비';
   return true;
  }catch{
   this.useRecording();
   return false;
  }
 }
 build(){const c=this.ctx;this.comp=c.createDynamicsCompressor();this.comp.threshold.value=-20;this.comp.knee.value=18;this.comp.ratio.value=3;this.comp.attack.value=.02;this.comp.release.value=.3;this.comp.connect(c.destination);
  this.master=c.createGain();this.tone_=c.createBiquadFilter();this.tone_.type='lowpass';this.tone_.frequency.value=7200;this.master.connect(this.tone_);this.tone_.connect(this.comp);
  this.reverb=c.createConvolver();this.reverb.buffer=this.impulse(2.6,2.4);this.wet=c.createGain();this.wet.gain.value=.32;this.reverb.connect(this.wet);this.wet.connect(this.comp);
  this.sfxGain=c.createGain();this.sfxGain.connect(this.comp);}
 impulse(seconds,decay){const c=this.ctx,len=Math.floor(c.sampleRate*seconds),buf=c.createBuffer(2,len,c.sampleRate);let seed=1234567;const rnd=()=>{seed=(seed*1103515245+12345)>>>0;return seed/4294967296*2-1;};for(let ch=0;ch<2;ch++){const d=buf.getChannelData(ch);for(let i=0;i<len;i++)d[i]=rnd()*Math.pow(1-i/len,decay)*(i<c.sampleRate*.012?i/(c.sampleRate*.012):1);}return buf;}
 // v0.7.1 fix: every music track also feeds the reverb, and the reverb return went straight to the compressor at a fixed
 // level, so Mute, Music Pause and BGM 0 still let a faint reverb of the music through. The return now follows the BGM
 // level (identical mix at every volume: wet = dry level × WET, which is the old .32 at the default .45), and a level of
 // 0 ends at an exact 0 instead of an asymptotic glide.
 levels(){const music=this.prefs.muted||this.prefs.paused?0:this.prefs.music*MUSIC;return {music,wet:music*WET,sfx:this.prefs.muted?0:this.prefs.sfx*SFX};}
 updateGains(){if(!this.master||!this.wet||!this.sfxGain)return;const now=this.ctx.currentTime,l=this.levels();if(this.compatible()){l.music=0;l.wet=0;}for(const [param,v,tc] of [[this.master.gain,l.music,.08],[this.wet.gain,l.wet,.08],[this.sfxGain.gain,l.sfx,.03]]){param.cancelScheduledValues(now);param.setValueAtTime(param.value,now);param.setTargetAtTime(v,now,tc);if(v===0)param.setValueAtTime(0,now+tc*12);}}
 settings(values){Object.assign(this.prefs,values);
  if('recording' in values){this.autoRecording=false;if(!values.recording)this.player?.pause();}
  this.updateGains();
  if(this.compatible())this.playRecording();try{this.storage.setItem('ashen-crown:audio:v1',JSON.stringify(this.prefs));}catch{} }
 select(scene,force=false){if(!SCORE[scene])return;const changed=scene!==this.scene;this.scene=scene;if(changed&&this.compatible())this.playRecording();if(!this.ctx||!changed&&!force)return;const now=this.ctx.currentTime;if(!this.tracks.has(scene)){const g=this.ctx.createGain();g.gain.value=0;g.connect(this.master);const send=this.ctx.createGain();send.gain.value=.55;g.connect(send);send.connect(this.reverb);this.tracks.set(scene,g);this.pos.set(scene,{eighth:0,mi:0,left:0});}for(const [id,g]of this.tracks){g.gain.cancelScheduledValues(now);g.gain.setTargetAtTime(id===scene?SCORE[id].gain:0,now,id===scene?.6:.45);}if(changed)this.transitions++;}
 // ---- voices -------------------------------------------------------------------------
 env(g,at,a,peak,hold,release){g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(peak,at+a);g.gain.setTargetAtTime(peak*.7,at+a,hold*.4+.01);g.gain.setTargetAtTime(0,at+a+hold,release/3);}
 osc(type,freq,at,end,dest,detune=0){const o=this.ctx.createOscillator();o.type=type;o.frequency.value=freq;o.detune.value=detune;o.connect(dest);o.start(at);o.stop(end);o.onended=()=>o.disconnect();return o;}
 voice(kind,pitch,at,dur,vel,dest){if(!pitch||!this.ctx)return;const c=this.ctx,f=hz(pitch),g=c.createGain(),lp=c.createBiquadFilter();lp.type='lowpass';lp.connect(g);const pan=PAN[kind]&&c.createStereoPanner?c.createStereoPanner():null;if(pan){pan.pan.value=PAN[kind];g.connect(pan);pan.connect(dest);}else g.connect(dest);this.notes++; /* v2.6.1: each instrument has its place in the stereo field */
  const end=at+dur+2;const done=()=>{try{g.disconnect();lp.disconnect();pan?.disconnect();}catch{}};setTimeout(done,(end-c.currentTime+.5)*1000);
  if(kind==='flute'){lp.frequency.value=2600;this.env(g,at,.08,.16*vel,dur,.35);const o=this.osc('sine',f,at,end,lp);this.osc('triangle',f*2,at,end,lp).detune.value=4;const lfo=c.createOscillator(),lg=c.createGain();lfo.frequency.value=5.2;lg.gain.value=f*.006;lfo.connect(lg);lg.connect(o.frequency);lfo.start(at+.25);lfo.stop(end);}
  else if(kind==='horn'){lp.frequency.setValueAtTime(700,at);lp.frequency.linearRampToValueAtTime(1700,at+.12);lp.frequency.setTargetAtTime(1100,at+.2,.3);this.env(g,at,.07,.12*vel,dur,.3);this.osc('sawtooth',f,at,end,lp,-5);this.osc('triangle',f,at,end,lp,5);}
  else if(kind==='strings'||kind==='lowpad'){lp.frequency.value=kind==='lowpad'?700:1500;this.env(g,at,kind==='lowpad'?.35:.16,.055*vel,dur,.6);for(const d of [-9,0,8])this.osc('sawtooth',f,at,end,lp,d);}
  else if(kind==='pad'||kind==='softpad'){lp.frequency.value=kind==='softpad'?800:1100;lp.Q.value=.6;this.env(g,at,.5,.045*vel,dur,1.1);for(const d of [-12,0,11])this.osc(kind==='softpad'?'triangle':'sawtooth',f,at,end,lp,d);}
  else if(kind==='harp'||kind==='pluck'){lp.frequency.setValueAtTime(kind==='harp'?3200:2200,at);lp.frequency.exponentialRampToValueAtTime(500,at+.6);g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(.13*vel,at+.004);g.gain.exponentialRampToValueAtTime(.0008,at+(kind==='harp'?1.6:.9));this.osc('triangle',f,at,at+1.8,lp);this.osc('sine',f*2,at,at+1.8,lp,3);}
  else if(kind==='celesta'){g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(.11*vel,at+.005);g.gain.exponentialRampToValueAtTime(.0008,at+1.4);lp.frequency.value=6000;const car=this.osc('sine',f,at,at+1.5,lp),mod=c.createOscillator(),mg=c.createGain();mod.frequency.value=f*3.5;mg.gain.setValueAtTime(f*1.2,at);mg.gain.exponentialRampToValueAtTime(1,at+.6);mod.connect(mg);mg.connect(car.frequency);mod.start(at);mod.stop(at+1.5);}
  else if(kind==='bass'){lp.frequency.value=420;this.env(g,at,.03,.16*vel,dur,.2);this.osc('sine',f,at,end,lp);this.osc('triangle',f,at,end,lp,2);}
 }
 drum(kind,at,dest,vel=1){const c=this.ctx;this.notes++;if(kind==='kick'||kind==='timp'){const o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.setValueAtTime(kind==='timp'?110:95,at);o.frequency.exponentialRampToValueAtTime(kind==='timp'?62:42,at+.25);g.gain.setValueAtTime(0,at);g.gain.linearRampToValueAtTime(.32*vel,at+.005);g.gain.exponentialRampToValueAtTime(.001,at+(kind==='timp'?.7:.35));o.connect(g);g.connect(dest);o.start(at);o.stop(at+.8);o.onended=()=>{o.disconnect();g.disconnect();};return;}
  const len=Math.floor(c.sampleRate*.2),b=c.createBuffer(1,len,c.sampleRate),d=b.getChannelData(0);let seed=99;for(let i=0;i<len;i++){seed=(seed*1664525+1013904223)>>>0;d[i]=(seed/4294967296*2-1)*(1-i/len);}const src=c.createBufferSource(),bp=c.createBiquadFilter(),g=c.createGain();src.buffer=b;bp.type=kind==='snare'?'bandpass':'highpass';bp.frequency.value=kind==='snare'?1800:6500;g.gain.setValueAtTime((kind==='snare'?.13:.05)*vel,at);g.gain.exponentialRampToValueAtTime(.001,at+(kind==='snare'?.18:.06));src.connect(bp);bp.connect(g);g.connect(dest);src.start(at);src.stop(at+.2);src.onended=()=>{src.disconnect();bp.disconnect();g.disconnect();};}
 // ---- sequencer ----------------------------------------------------------------------
 tick(id,t,eighth,dest){const sc=SCORE[id],p=this.pos.get(id),bar=Math.floor(p.eighth/8)%sc.chords.length,step=p.eighth%8,ch=sc.chords[bar],tones=TRIADS[ch.q].map(i=>i+ch.root);
  const pass=Math.floor(p.mi/sc.melody.length),battle=!!sc.drums&&['battle','heavy'].includes(sc.drums),hot=battle?this.intensity:.5,breathe=!battle&&pass%4===3; /* v2.6.1 */
  if(p.left<=0){const [n,d]=sc.melody[p.mi%sc.melody.length];const tt=t+(jitter()-.5)*.014,vel=.88+jitter()*.16;
   if(n&&!breathe){this.voice(sc.lead,n,tt,d*eighth*.92,vel,dest);
    if(pass%2===1&&d>=2){const below=[...tones,...tones.map(x=>x+12),...tones.map(x=>x-12)].map(x=>x+Math.floor(n/12)*12).filter(x=>x<n-2&&x>=n-9).sort((a,b)=>b-a)[0];if(below)this.voice(sc.lead==='horn'||sc.lead==='strings'?'strings':'softpad',below,tt+.01,d*eighth*.9,.5,dest);}}
   p.left=d;p.mi++;}p.left--;
  if(step===0&&sc.pad)for(const [k,i]of tones.slice(0,3).entries())this.voice(sc.pad,48+i+(k?12:0)+(i<5?12:0),t,eighth*7.6,1,dest);
  if(step%4===0)this.voice('bass',36+ch.root+(step&&pass%2?7:0),t,eighth*3.6,step?0.7:1,dest); /* v2.6.1: the fifth on the off half-bar every other pass */
  if(battle&&hot>.7&&step%4===2)this.voice('bass',48+ch.root,t,eighth*1.6,.55,dest);
  if(sc.arp==='harp'&&step%2===0)this.voice('harp',60+tones[(step/2)%3]+(step>=4?12:0),t,eighth*2,.8,dest);
  if(sc.arp==='pluck'&&step%2===1)this.voice('pluck',60+tones[(step>>1)%3],t,eighth,.7,dest);
  if(sc.arp==='ostinato')this.voice('pluck',48+ch.root+(step%2?12:0),t,eighth*.9,.65,dest);
  const dr=sc.drums;if(battle&&hot<.3&&step%4!==0){p.eighth++;return;} /* v2.6.1: a quiet field thins the drums to the downbeats */
  if(battle&&hot>.75&&step===7)this.drum('timp',t,dest,.55);
  if(dr==='battle'){if(step===0||step===4)this.drum('timp',t,dest,step?0.7:1);if(step===2||step===6)this.drum('snare',t,dest,.7);if(step%2)this.drum('hat',t,dest,.6);}
  else if(dr==='heavy'){if(step%4===0)this.drum('timp',t,dest,1);if(step===3||step===7)this.drum('kick',t,dest,.7);if(step===4)this.drum('snare',t,dest,.8);}
  else if(dr==='march'){if(step===0)this.drum('kick',t,dest,.8);if(step===4)this.drum('snare',t,dest,.5);if(step===6||step===7)this.drum('snare',t,dest,.25);}
  else if(dr==='heart'){if(step===0||step===1)this.drum('kick',t,dest,step?0.4:.65);}
  else if(dr==='light'){if(step%4===0)this.drum('hat',t,dest,.7);}
  p.eighth++;}
 schedule(){if(this.compatible()||!this.ctx||this.ctx.state!=='running')return;const now=this.ctx.currentTime;if(this.nextAt<now-.3)this.nextAt=now+.03;
  while(this.nextAt<now+.25){const t=this.nextAt,eighth=60/SCORE[this.scene].tempo/2;for(const [id,dest]of this.tracks){if(id!==this.scene&&dest.gain.value<.01)continue;this.tick(id,t,60/SCORE[id].tempo/2,dest);}this.nextAt+=eighth;}}
 effect(kind){if(!this.ctx||this.ctx.state!=='running')return;const now=this.ctx.currentTime;if(kind==='heal'){[72,76,79].forEach((p,i)=>this.voice('celesta',p,now+i*.06,.3,.9,this.sfxGain));return;}if(kind==='attack'){this.drum('snare',now,this.sfxGain,.8);this.voice('pluck',52,now,.12,.8,this.sfxGain);return;}if(kind==='hit'){this.drum('kick',now,this.sfxGain,.6);return;}if(kind==='death'){this.voice('lowpad',38,now,.5,1.2,this.sfxGain);return;}if(kind==='move'||kind==='miss'){this.drum('hat',now,this.sfxGain,kind==='move'?.5:.9);return;}if(kind==='ignite'){this.drum('snare',now,this.sfxGain,.5);this.voice('pluck',45,now,.2,.6,this.sfxGain);return;}if(kind==='guard'){this.voice('horn',55,now,.25,.8,this.sfxGain);return;}if(kind==='spawn'){this.drum('timp',now,this.sfxGain,.9);return;}if(kind==='rescue'){[67,72,76].forEach((p,i)=>this.voice('harp',p,now+i*.05,.3,.8,this.sfxGain));return;}this.voice('celesta',79,now,.2,.8,this.sfxGain);}
 stinger(outcome){if(!this.ctx)return;const t=this.ctx.currentTime+.05,notes=outcome==='victory'?[62,66,69,74]:[62,60,57,50];notes.forEach((p,i)=>{this.voice('horn',p,t+i*.16,i===3?.9:.2,1,this.sfxGain);this.voice('harp',p+12,t+i*.16,.4,.7,this.sfxGain);});}
 setIntensity(v){this.intensity=Math.max(0,Math.min(1,Number.isFinite(v)?v:.5));}
 diagnostics(){return {recording:this.compatible(),mediaTime:this.player?.currentTime||0,intensity:this.intensity??.5,status:this.status,scene:this.scene,track:SCORE[this.scene].name,context:this.ctx?.state||'uninitialized',notes:this.notes,transitions:this.transitions,prefs:{...this.prefs},levels:this.levels(),original:true};}
}
