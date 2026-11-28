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
  const leader=findUnit(loaded,'leonora');leader.hp-=6;const hp=leader.hp;
  loaded.turn=2;M14.onTurnStart(loaded);M14.onTurnStart(loaded);
  assert.equal(leader.hp-hp,route==='held'?4:0);
  assert.equal(loaded.missionState.waves.includes(2),route!=='broken');
  loaded.turn=3;M14.onTurnStart(loaded);assert.equal(loaded.missionState.waves.filter(t=>t===2).length,1);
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
