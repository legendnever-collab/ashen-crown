// v2.9.0 review fixes for the phone music, in a mobile browser (Android user agent, user-activation autoplay policy):
// the native music stops while the page is hidden and comes back when shown; switching 호환 재생 never plays both at once;
// a phone whose Web Audio never starts gets the native music back after 호환 재생 is turned off, and the box says so;
// a phone that keeps media volume at 1 (iOS) is told that the side buttons set the music level.
import assert from 'node:assert/strict';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {launchTestBrowser} from './browser-helper.mjs';import {drainStory} from './story-helper.mjs';
const url=pathToFileURL(path.resolve(process.env.AUDIO_TEST_HTML||'build/Ashen_Crown.html')).href;
const UA='Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const b=await launchTestBrowser({headless:true,args:['--no-sandbox','--autoplay-policy=document-user-activation-required']});let n=0;const check=(name,ok)=>{assert.ok(ok,name);n++;console.log('PASS',name);};
const open=async(init)=>{const ctx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:UA});await ctx.setOffline(true);const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{const play=HTMLMediaElement.prototype.play;window.__media=new Set();HTMLMediaElement.prototype.play=function(){window.__media.add(this);return play.call(this);};});
 if(init)await p.addInitScript(init);await p.goto(url);await p.waitForFunction(()=>!!window.AshenCrown);return {ctx,p,errors};};
const state=p=>p.evaluate(()=>{const a=AshenCrown.audio(),m=[...window.__media];return {notes:a.notes,status:a.status,recording:a.recording,t:a.mediaTime,playing:m.filter(x=>!x.paused).length,elements:m.length};});
const setHidden=(p,hidden)=>p.evaluate(h=>{for(const [k,v] of [['hidden',h],['visibilityState',h?'hidden':'visible']])Object.defineProperty(document,k,{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));},hidden);
try{
 {const {ctx,p,errors}=await open();
  await p.locator('[data-do="new"]').first().tap();await p.waitForTimeout(1200);let s=await state(p);check(`first tap plays the native music (${s.status})`,s.playing===1&&s.recording);
  await drainStory(p);await p.waitForTimeout(600);
  await setHidden(p,true);await p.waitForTimeout(300);const h0=(await state(p)).t;await p.waitForTimeout(1200);s=await state(p);check(`hidden: the music stops (${h0.toFixed(2)} → ${s.t.toFixed(2)} s)`,s.playing===0&&Math.abs(s.t-h0)<.05);
  await setHidden(p,false);await p.waitForTimeout(900);s=await state(p);check('shown again: the music comes back',s.playing===1);
  await p.locator('[data-do="menu"]').first().tap();await p.locator('[data-do="audio"]').first().tap();
  await p.locator('#audio-recording').tap();await p.waitForTimeout(1500);const off=await state(p);await p.waitForTimeout(1000);const off2=await state(p);
  check(`호환 재생 off: the synth plays (${off2.notes-off.notes} notes in 1 s) and no native music`,off2.playing===0&&off2.notes>off.notes&&!off2.recording);
  await p.locator('#audio-recording').tap();await p.waitForTimeout(600);const on=await state(p);await p.waitForTimeout(1000);const on2=await state(p);
  check('호환 재생 on: only the native music (no synth notes)',on2.playing===1&&on2.notes===on.notes&&on2.elements===1);
  check('no runtime errors',errors.length===0);await ctx.close();}
 // Web Audio that never starts (a stub that stays suspended), the player turns 호환 재생 off
 {const {ctx,p,errors}=await open(()=>{const N=window.AudioContext;window.AudioContext=class extends N{constructor(...a){super(...a);super.suspend();}get state(){return 'suspended';}resume(){return Promise.resolve();}};});
  await p.locator('[data-do="new"]').first().tap();await p.waitForTimeout(800);await drainStory(p);
  await p.locator('[data-do="menu"]').first().tap();await p.locator('[data-do="audio"]').first().tap();
  await p.locator('#audio-recording').tap();await p.waitForTimeout(2200);const s=await state(p);const box=await p.locator('#audio-recording').isChecked(),line=await p.locator('#audio-status').innerText();
  check(`synth cannot start: the native music returns and the box shows it (${line})`,s.playing===1&&box&&/내장 연주/.test(line));
  check('no runtime errors (stubbed Web Audio)',errors.length===0);await ctx.close();}
 // a media element whose volume stays at 1 (as on iOS)
 {const {ctx,p,errors}=await open(()=>{const d=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,'volume');Object.defineProperty(HTMLMediaElement.prototype,'volume',{configurable:true,get(){return 1;},set(v){d.set.call(this,1);}});});
  await p.locator('[data-do="new"]').first().tap();await p.waitForTimeout(800);await drainStory(p);
  await p.locator('[data-do="menu"]').first().tap();await p.locator('[data-do="audio"]').first().tap();
  const note=await p.locator('.audio-note').count()?await p.locator('.audio-note').innerText():'';check(`fixed media volume: the side-button note is shown (${note})`,/음량 단추/.test(note));
  await p.locator('#music-volume').fill('0');await p.waitForTimeout(300);check('…and BGM 0 still stops it',(await state(p)).playing===0);
  check('no runtime errors (fixed volume)',errors.length===0);await ctx.close();}
 console.log(`v2.9.0 audio review: ${n} checks passed`);
}finally{await b.close();}
