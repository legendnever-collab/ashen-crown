// v2.9.0 review fix: the v2.8.0 RC2 phone fix (M01's ground and scenery shipped as images, because the user's phone dropped
// the pixel upload of painted canvases) now covers every battlefield. With every putImageData dropped, as on that phone,
// sampled empty tiles of later missions and a side battle must show painted ground, not the page background.
// TERRAIN_TEST_HTML can point at an older build to see the check fail there.
import assert from 'node:assert/strict';import path from 'node:path';import fs from 'node:fs';import {pathToFileURL} from 'node:url';
import {launchTestBrowser} from './browser-helper.mjs';import {drainStory} from './story-helper.mjs';import {arenaSave,restoreText,fitMap} from './arena-helper.mjs';
const url=pathToFileURL(path.resolve(process.env.TERRAIN_TEST_HTML||'build/Ashen_Crown.html')).href;
const campaign=id=>({heroes:null,results:[],clears:Math.min(29,id-1),completed:Array.from({length:Math.min(29,id-1)},(_,i)=>i+1),flags:{act1_completed:id>6,act2_completed:id>14,act3_completed:id>22},choices:{m04_records_choice:'kept'},roster:[]});
const b=await launchTestBrowser({headless:true,args:['--no-sandbox']});const results={};
try{
 const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});await ctx.setOffline(true);
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{CanvasRenderingContext2D.prototype.putImageData=function(){};});
 await p.goto(url);await p.waitForFunction(()=>!!window.AshenCrown);
 await p.locator('[data-do="new"]').first().tap();await drainStory(p);
 for(const id of [2,6,15,21,27,30,101]){
  await restoreText(p,arenaSave({},{mission:id,campaign:campaign(id),seed:4000+id}),true);await fitMap(p,true);await p.waitForTimeout(900);
  const r=await p.evaluate(()=>{const s=AshenCrown.snapshot(),canvas=document.querySelector('#battle-map'),c=canvas.getContext('2d'),box=canvas.getBoundingClientRect(),k=canvas.width/box.width;
   const taken=new Set(s.units.map(u=>u.x+','+u.y));let n=0,bare=0;
   const w=s.mapWidth||AshenCrown.view().camera.mapWidth,h=AshenCrown.view().camera.mapHeight;
   for(let y=1;y<h-1;y+=2)for(let x=1;x<w-1;x+=2){if(taken.has(x+','+y))continue;const p=AshenCrown.tileCenter(x,y);if(p.x<0||p.y<0||p.x>box.width||p.y>box.height)continue;
    const d=c.getImageData(Math.round(p.x*k),Math.round(p.y*k),1,1).data;n++;if(d[3]===0||d[0]===23&&d[1]===43&&d[2]===43)bare++;}
   return {mission:s.missionId,screen:s.screen,sampled:n,bare};});
  if(id===27)await p.screenshot({path:'test-output/v290-terrain-m27-390.png'});results['M'+id]=r;console.log(JSON.stringify(r));
  assert.equal(r.screen,'battle',`M${id} opens in battle`);assert.ok(r.sampled>=10,`M${id} sampled ${r.sampled}`);
  assert.ok(r.bare/r.sampled<.05,`M${id}: ${r.bare} of ${r.sampled} empty tiles show no ground`);
 }
 assert.deepEqual(errors,[]);await ctx.close();
 fs.mkdirSync('test-output',{recursive:true});fs.writeFileSync('test-output/v290-terrain-e2e.json',JSON.stringify(results,null,1));
 console.log('v2.9.0 terrain with pixel uploads dropped: every sampled battlefield painted');
}finally{await b.close();}
