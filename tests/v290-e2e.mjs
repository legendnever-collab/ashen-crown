import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {launchTestBrowser} from './browser-helper.mjs';
import {drainStory} from './story-helper.mjs';
import {newGame} from '../src/core/game.js';
import {serialize} from '../src/persistence/save-manager.js';
import {restoreText,legacyArena,fitMap} from './arena-helper.mjs';

const url=pathToFileURL(path.resolve(process.env.AUDIO_TEST_HTML||'build/Ashen_Crown.html')).href;
const b=await launchTestBrowser({headless:true,args:['--no-sandbox','--autoplay-policy=user-gesture-required']});
try{
 const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,
  userAgent:'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'});
 await ctx.setOffline(true);
 const p=await ctx.newPage(),errors=[];
 p.on('pageerror',err=>errors.push(err.message));
 await p.addInitScript(()=>{
  // Observe actual speaker-bound PCM without allowing the game to use Web Audio for BGM.
  const Native=window.AudioContext,play=HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play=function(){
   if(!window.probe){
    const ctx=new Native(),an=ctx.createAnalyser();
    an.fftSize=2048;
    ctx.createMediaElementSource(this).connect(an);an.connect(ctx.destination);
    window.probe={ctx,an,el:this};
   }
   window.probe.ctx.resume();
   return play.call(this);
  };
  window.AudioContext=undefined;window.webkitAudioContext=undefined;
 });
 p.__askDifficulty=true;
 await p.goto(url);
 const tap=async(action,id)=>{await p.locator('[data-do="'+action+'"]'+(id?'[data-id="'+id+'"]':'')).first().tap();};
 await tap('new');
 const peak=()=>p.evaluate(async()=>{
  let m=0;
  for(let i=0;i<10;i++){
   if(window.probe){const a=probe.an,x=new Float32Array(a.fftSize);a.getFloatTimeDomainData(x);for(const v of x)m=Math.max(m,Math.abs(v));}
   await new Promise(r=>setTimeout(r,60));
  }return m;
 });
 const opening=await peak();
 if(process.env.AUDIO_BASELINE){console.log('Web Audio disabled, baseline native music peak',opening);assert.equal(opening,0);await ctx.close();}
 else{
 assert.ok(opening>.001,'first tap PCM '+opening);
 await tap('difficulty-pick','normal');await drainStory(p);
 await tap('menu');await tap('audio');
 assert.equal(await p.locator('#audio-recording').isChecked(),true);
 const volume=p.locator('#music-volume');
 await volume.fill('0');await p.waitForTimeout(250);assert.equal(await peak(),0);
 await volume.fill('0.7');assert.ok(await peak()>.01);
 await p.locator('#audio-paused').tap();await p.waitForTimeout(250);assert.equal(await peak(),0);
 await p.locator('#audio-paused').tap();assert.ok(await peak()>.01);
 await p.locator('#audio-muted').tap();await p.waitForTimeout(250);assert.equal(await peak(),0);
 await p.locator('#audio-muted').tap();assert.ok(await peak()>.01);
 await tap('close-modal');await tap('menu');await p.locator('#modal-root [data-do="inventory"]').tap();
 await p.locator('[data-do="gear-compare"]').first().tap();
 assert.match(await p.locator('#modal-root').innerText(),/기본 공격 한 타 명중 시/);
 await tap('close-modal');await tap('warroom');await drainStory(p);await tap('deploy');await drainStory(p);
 assert.ok((await p.locator('.dock-context').innerText()).includes('출전 평균 Lv'));
 await p.evaluate(()=>{window.departureRecording=probe.el.currentSrc;});
 await tap('start-battle');await drainStory(p);
 const scene=await p.evaluate(()=>AshenCrown.audio().scene);
 assert.ok(await p.evaluate(()=>probe.el.currentSrc!==window.departureRecording));
 const battle=await peak();assert.ok(battle>.01);
 console.log('first tap peak',opening,'battle scene',scene,'peak',battle,'offline native music volume, mute and pause passed');
 const campaign={heroes:null,results:[],clears:13,completed:Array.from({length:13},(_,i)=>i+1),flags:{act1_completed:true,mission_13_baldrick:'broken'},choices:{},roster:[]};
 const s=newGame(47,campaign,14);s.screen='deployment';
 await restoreText(p,serialize(s),true);
 assert.ok((await p.locator('.dock-context').innerText()).includes('3턴으로 늦어진다'));
 await restoreText(p,legacyArena({boss:[7,8],lia:[4,9]}),true);
 await fitMap(p,true);
 async function tile(x,y){
  const pt=await p.evaluate(([x,y])=>{
   const c=AshenCrown.tileCenter(x,y),r=document.querySelector('#battle-map').getBoundingClientRect();
   return {x:r.x+c.x,y:r.y+c.y};
  },[x,y]);await p.touchscreen.tap(pt.x,pt.y);
 }
 await tile(5,8);await tap('mode','move');await tile(6,8);
 const warning=p.locator('#unit-popover .move-confirm');
 await warning.waitFor();assert.match(await warning.innerText(),/일기토 예고/);
 await tap('cancel-move');
 assert.equal(await p.evaluate(()=>!!AshenCrown.snapshot().duel),false);
 console.log('mobile gear comparison, M14 deployment, M01 duel warning and cancellation passed');
 assert.deepEqual(errors,[]);await ctx.close();
 }
}finally{await b.close();}
