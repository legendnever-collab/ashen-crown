import test from 'node:test';
import assert from 'node:assert/strict';
import {newGame,startBattle,moveUnit} from '../src/core/game.js';
import {findUnit,strikeStats} from '../src/core/rules.js';
import {levelUpStats} from '../src/core/stats8.js';
import {M14,summitBrief} from '../src/core/mission-rules-v071.js';
import {menuHTML} from '../src/ui/action-menu.js';
import {deploymentBrief} from '../src/ui/dock.js';
import {serialize,deserialize} from '../src/persistence/save-manager.js';
import {drain} from './campaign-policy.mjs';

test('sortie and gear change separate outputs at the same seed and board positions',()=>{
 function encounter(level,gear){
  const s=newGame(20261014);s.screen='deployment';
  for(const hero of s.units.filter(u=>u.team==='ally'))while(hero.level<level){hero.level++;levelUpStats(hero);hero.hp=hero.maxHP;}
  if(gear){s.economy.gear.push({id:'measure',type:gear,star:1,exp:0});s.economy.equipped.eric[gear==='ironBlade'?'weapon':'armor']='measure';}
  const brief=deploymentBrief(s);
  startBattle(s);
  const hero=findUnit(s,'eric'),foe=findUnit(s,'r1');
  return {level,gear,foe:foe.level,edge:s.levelPlan.trainingEdge,brief,out:strikeStats(s,hero,foe).damage,incoming:strikeStats(s,foe,hero).damage,hp:hero.maxHP};
 }
 const base=encounter(1),trained=encounter(7),blade=encounter(7,'ironBlade'),shield=encounter(7,'heavyShield');
 assert.equal(trained.edge,2);
 assert.ok(trained.foe<base.foe+6);
 assert.equal(trained.foe,blade.foe);assert.equal(trained.foe,shield.foe);
 assert.ok(blade.out>trained.out);assert.ok(shield.incoming<=trained.incoming);
 assert.match(trained.brief,/훈련 우위 2단계/);
 console.log('M01 controlled comparison',JSON.stringify([base,trained,blade,shield]));
});
test('all three highland results survive reload and change the M14 opening once',()=>{
 for(const route of ['halted','held','broken',null]){
  const campaign={heroes:null,results:[],clears:13,completed:Array.from({length:13},(_,i)=>i+1),flags:{act1_completed:true,mission_13_baldrick:route},choices:{},roster:[]};
  const s=newGame(47,campaign,14);s.screen='deployment';
  const preview=summitBrief(s);
  startBattle(s);const loaded=deserialize(serialize(s));
  assert.equal(summitBrief(loaded),preview);
  const leader=findUnit(loaded,'leonora');leader.hp-=20;let hp=leader.hp;
  loaded.turn=2;M14.onTurnStart(loaded);M14.onTurnStart(loaded);
  assert.equal(leader.hp,hp,'review fix: no relief on TURN 2 (nobody is hurt yet)');
  assert.equal(loaded.missionState.waves.includes(2),route!=='broken');
  loaded.turn=3;M14.onTurnStart(loaded);assert.equal(loaded.missionState.waves.filter(t=>t===2).length,1);
  // the relief comes on the three turns after the betrayal (TURN 4), once per turn even if the turn opens twice
  for(const t of [5,5,6,7,8]){loaded.turn=t;M14.onTurnStart(loaded);}
  assert.equal(leader.hp-hp,route==='held'?12:0);
  if(route==='held'){assert.match(preview,/5–7턴/);const again=deserialize(serialize(loaded));again.turn=7;M14.onTurnStart(again);assert.equal(findUnit(again,'leonora').hp,leader.hp,'not again after reload');}
  if(route==='halted')assert.match(preview,/호위가 돌아선다/);
  if(route===null)assert.equal(preview,'');
 }
});
test('move confirmation predicts the duel without committing it or consuming RNG',()=>{
 const s=newGame();s.screen='deployment';startBattle(s);drain(s);
 const boss=findUnit(s,'boss'),hero=findUnit(s,'eric');boss.x=hero.x+2;boss.y=hero.y;
 const dest={x:hero.x+1,y:hero.y},ui={menu:'move-confirm',selected:'eric',pendingMove:dest};
 const prior=JSON.stringify(s);
 const markup=menuHTML(s,ui,String);assert.match(markup,/일기토 예고/);assert.ok(markup.includes(boss.name));
 assert.equal(JSON.stringify(s),prior);
 assert.doesNotMatch(menuHTML(s,{...ui,pendingMove:hero},String),/일기토 예고/);
 assert.ok(moveUnit(s,'eric',dest.x,dest.y));assert.equal(s.duel.foe,'boss');
});
// v2.9.0 review fixes (2026-11-29): M06's forecast leaves out the level-less beacon; the beacon broken after the garrison
// arrived no longer claims it was called off; the brief says the beacon must fall before 3단계.
import {rulesOf} from '../src/core/mission-rules.js';import {MISSIONS} from '../src/data/missions.js';
test('review: M06 forecast range equals the battle\'s first enemies (the beacon has no level)',()=>{
 const c={heroes:null,results:[],clears:5,completed:[1,2,3,4,5],flags:{},choices:{m04_records_choice:'kept'}};
 for(const lv of [7,11,13]){const s=newGame(783,c,6);s.screen='deployment';for(const u of s.units)if(u.team==='ally')u.level=lv;
  const [lo,hi]=deploymentBrief(s).match(/적 Lv (\d+)–(\d+)/).slice(1).map(Number);startBattle(s);
  const real=s.units.filter(u=>u.team==='enemy'&&u.hp>0&&u.level!=null).map(u=>u.level);assert.deepEqual([lo,hi],[Math.min(...real),Math.max(...real)],`sortie Lv ${lv}`);}
});
test('review: M06 beacon — called off before 3단계, too late after; the brief says when',()=>{
 const c={heroes:null,results:[],clears:5,completed:[1,2,3,4,5],flags:{},choices:{m04_records_choice:'kept'}};
 for(const late of [false,true]){const s=newGame(66,c,6);s.screen='deployment';startBattle(s);drain(s);
  const garrison=MISSIONS[6].waves.findIndex(w=>w.unlessBeacon)+1;if(late)s.missionState.waves.push(garrison);
  const b=findUnit(s,'beacon');b.hp=0;rulesOf(s).afterDamage(s,b);const line=s.log.at(-1);
  assert.match(line,late?/이미 도착해 있어/:/증원이 취소됩니다/);assert.equal(s.missionState.beacon,true);}
 assert.match(MISSIONS[6].brief,/봉인석 둘을 다 풀기\(3단계\) 전에 부수면/);
});
