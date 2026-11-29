// v0.4 mission hooks. M01–03 never reach this module, so their rules stay byte-for-byte the same.
import {missionOf} from '../data/missions.js';
import {movement,terrainCost,alive,at,distance,findUnit,terrainAt,strikeStats,isolated} from './rules.js';
import {enqueueStory,setStoryFlag,remember} from './narrative.js';
import {ACT2_RULES} from './mission-rules-v06.js';
import {ACT2B_RULES} from './mission-rules-v061.js';
import {ACT2C_RULES} from './mission-rules-v070.js';
import {ACT2D_RULES} from './mission-rules-v071.js';
import {ACT3A_RULES} from './mission-rules-v090.js';
import {ACT3B_RULES} from './mission-rules-v091.js';
import {ACT3C_RULES} from './mission-rules-v092.js';
import {ACT3D_RULES} from './mission-rules-v093.js';
import {ACT4A_RULES} from './mission-rules-v0100.js';
import {ACT4B_RULES} from './mission-rules-v0101.js';
import {ACT4C_RULES} from './mission-rules-v0102.js';
import {ACT4D_RULES} from './mission-rules-v100.js';

export const objectUnit=o=>({...structuredClone(o),team:'object',hp:1,maxHP:1,mp:0,maxMP:0,atk:0,def:0,mag:0,res:0,spd:0,mov:0,range:[0,0],rescued:false});
export const enemyUnit=(e,spawnTurn=0)=>({...structuredClone(e),team:'enemy',maxHP:e.hp,mp:0,maxMP:0,mag:0,moved:false,acted:false,spawnTurn});
const searched=(s,type)=>s.units.some(u=>u.team==='object'&&u.evidence===type&&u.rescued);

import {scaleTroop,DIFFICULTY,difficultyOf} from './stats8.js';
import {ACT1_V200_RULES,inSafe2000} from './mission-rules-v200.js';
export function spawnWave(s,list){
 const m=missionOf(s);
 // v2.0.0 (§6.2): on 어려움 a wave brings a quarter more (copies of its first soldiers, never its commanders).
 const extra=Math.ceil(list.length*(DIFFICULTY[difficultyOf(s)].waves-1));if(extra>0){const pool=list.filter(e=>e.id!=='boss'&&!['captain','lion'].includes(e.kind)&&!e.leader&&!e.commander);list=[...list,...pool.slice(0,extra).map((e,i)=>({...e,id:`${e.id}h${i}`,name:e.name}))];}
 for(const e of list){let pos={x:e.x,y:e.y};if(at(s,pos.x,pos.y)){const free=[];for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++)if(!at(s,x,y)&&Number.isFinite(terrainAt(x,y,s)?.cost))free.push({x,y});free.sort((a,b)=>distance(a,e)-distance(b,e)||a.y-b.y||a.x-b.x);pos=free[0];}
  const nu={...enemyUnit(e,s.turn),...pos};s.units.push(nu);scaleTroop(s,nu,m);
  // v2.6.0 (D-152): a rider never arrives in a forest — the nearest free tile it can stand on instead
  if(!Number.isFinite(terrainCost(s,nu,nu.x,nu.y))){const free=[];for(let y=0;y<m.height;y++)for(let x=0;x<m.width;x++)if(!at(s,x,y)&&Number.isFinite(terrainCost(s,nu,x,y)))free.push({x,y});free.sort((a,b)=>distance(a,e)-distance(b,e)||a.y-b.y||a.x-b.x);if(free[0])Object.assign(nu,free[0]);}
  s.feedback.push({type:'spawn',id:e.id,text:'REINFORCEMENT'});}
}

const M4={
 init(s){s.missionState={alerted:false,burned:[],waves:[]};},
 clearLabel:'성채 조사 완수',
 validState(m){return !!m&&typeof m==='object'&&typeof m.alerted==='boolean'&&Array.isArray(m.burned)&&m.burned.every(v=>['seal','orders'].includes(v))&&new Set(m.burned).size===m.burned.length&&Array.isArray(m.waves)&&m.waves.every(n=>Number.isInteger(n)&&n>0);},
 status(s){const found=['ledger','seal','orders'].filter(t=>searched(s,t)).length,left=Math.max(0,missionOf(s).burnTurn-s.turn);return `증거 ${found}/3${s.missionState?.burned.length?` · 소각 ${s.missionState.burned.length}`:left&&s.turn<missionOf(s).burnTurn?` · 소각까지 ${left}턴`:''} · ${Math.max(0,missionOf(s).turnLimit+1-s.turn)}턴 남음`;},
 optional(s){const f=s.campaign.flags;return `증거 ${['mission_04_ledger_recovered','mission_04_seal_notes','mission_04_transfer_orders'].filter(k=>f[k]).length}/3 확보${f.mission_04_evidence_burned?` · 소각 ${f.mission_04_evidence_burned}`:''}`;},
 alert(s){const boss=findUnit(s,'boss');if(s.missionState.alerted||!alive(boss))return;if(s.turn>=6||s.units.some(u=>u.team==='ally'&&alive(u)&&distance(u,boss)<=4)){s.missionState.alerted=true;boss.mov=boss.alertMov;enqueueStory(s,'4:alert');s.log.push('성채 병참관이 보관실을 떠나 직접 움직입니다.');}},
 beforeEnemyPhase(s){M4.alert(s);},
 onTurnStart(s){
  const m=missionOf(s);
  for(const w of m.waves)if(s.turn===w.turn&&!s.missionState.waves.includes(w.turn)){s.missionState.waves.push(w.turn);spawnWave(s,w.units);if(w.story)enqueueStory(s,w.story);s.log.push(`적 증원 ${w.units.length}명 출현.`);}
  if(s.turn===m.burnTurn-1){const torches=s.units.filter(u=>u.burns&&alive(u)&&!searched(s,u.burns));if(torches.length){enqueueStory(s,'4:burn-warn');s.log.push('횃불 병참병이 기록고에 불을 붙일 준비를 합니다. 이번 TURN이 마지막 기회입니다.');}}
  if(s.turn===m.burnTurn){for(const t of s.units.filter(u=>u.burns&&alive(u))){const o=s.units.find(u=>u.team==='object'&&u.evidence===t.burns);if(o&&alive(o)){o.hp=0;o.burned=true;s.missionState.burned.push(o.evidence);s.feedback.push({type:'death',id:o.id,text:'BURNED'});s.log.push(`${o.name}이(가) 불타 사라졌습니다.`);}}if(s.missionState.burned.length)enqueueStory(s,'4:burn');}
  M4.alert(s);
 },
 checkOutcome(s,finish){
  if(s.turn>missionOf(s).turnLimit)return finish(s,'defeat',`제한 ${missionOf(s).turnLimit}턴 안에 장부 확보와 병참관 격파를 마치지 못했습니다.`);
  if(searched(s,'ledger')&&findUnit(s,'boss').hp<=0)finish(s,'victory',`보급 장부 확보 · 성채 병참관 격파 · 증거 ${['ledger','seal','orders'].filter(t=>searched(s,t)).length}/3.`);
 },
 beforeCommit(s){
  setStoryFlag(s,'mission_04_ledger_recovered');
  if(searched(s,'seal'))setStoryFlag(s,'mission_04_seal_notes');
  if(searched(s,'orders'))setStoryFlag(s,'mission_04_transfer_orders');
  setStoryFlag(s,'mission_04_evidence_burned',s.missionState.burned.length);
 },
 afterVictory(s){
  if(s.practice)return;const m=s.campaign.tacticalMemory,prior=s.stageStart?.campaign.tacticalMemory||{},did=k=>(m[k]||0)>(prior[k]||0);
  if(did('lia_search')&&did('kai_search')){s.campaign.bonds.lia_kai=true;setStoryFlag(s,'bond_lia_kai');enqueueStory(s,'4:bond');}
 },
 rewardContext(s){return {seal:!!s.campaign.flags.mission_04_seal_notes,orders:!!s.campaign.flags.mission_04_transfer_orders};}
};

// ---------- M05 The Lion of the Frontier ----------
const wagonsOf=s=>s.units.filter(u=>u.kind==='wagon');
const bearersOf=s=>missionOf(s).formation.bearers.map(id=>findUnit(s,id)).filter(Boolean);
const formationIntact=s=>bearersOf(s).some(alive);
const lionFloor=b=>Math.ceil(b.maxHP/2);
function runWaves(s){for(const w of missionOf(s).waves)if(s.turn===w.turn&&!s.missionState.waves.includes(w.turn)){s.missionState.waves.push(w.turn);spawnWave(s,w.units);if(w.story)enqueueStory(s,w.story);s.log.push(`적 증원 ${w.units.length}명 출현.`);}}
function lionCells(s,u,reachable){
 const form=missionOf(s).formation,boss=findUnit(s,'boss'),live=bearersOf(s).filter(alive);
 let cells=[...reachable].map(([p,c])=>{const [x,y]=p.split(',').map(Number);return {x,y,c};});
 if(u.id==='boss'&&live.length)cells=cells.filter(p=>live.some(b=>distance(p,b)<=form.leash));
 if(form.bearers.includes(u.id)&&boss&&alive(boss))cells=cells.filter(p=>distance(p,boss)<=form.leash);
 return cells.length?cells:[{x:u.x,y:u.y,c:0}];
}
const M5={
 init(s){s.missionState={waves:[],broken:false,withdrew:null};},
 clearLabel:'국경 이동로 사수',
 validState(m){return !!m&&typeof m==='object'&&Array.isArray(m.waves)&&m.waves.every(n=>Number.isInteger(n)&&n>0)&&typeof m.broken==='boolean'&&[null,'broken','held'].includes(m.withdrew);},
 status(s){const b=findUnit(s,'boss'),bearers=bearersOf(s).filter(u=>!alive(u)).length,w=wagonsOf(s).filter(alive).length;return `기수 격파 ${bearers}/2 · 발드릭 HP ${Math.round(100*b.hp/b.maxHP)}% · 마차 ${w}/2 · ${Math.max(0,missionOf(s).turnLimit+1-s.turn)}턴 남음`;},
 optional(s){const f=s.campaign.flags;return `${f.mission_05_baldrick_withdrew==='broken'?'대형 붕괴':'이동로 사수'} · 마차 ${f.mission_05_wagons_saved??wagonsOf(s).filter(alive).length}/2`;},
 checkFormation(s){if(!s.missionState.broken&&!formationIntact(s)){s.missionState.broken=true;enqueueStory(s,'5:formation-broken');s.log.push('사자 기수가 모두 쓰러졌습니다. 오라가 사라지고 발드릭이 대형을 버리고 전진합니다.');}},
 afterDamage(s,v){
  if(v.id==='boss'&&v.hp<lionFloor(v)){v.hp=lionFloor(v);s.log.push('발드릭은 쓰러지지 않습니다. 더 이상의 피해는 막아 냅니다.');}
  if(missionOf(s).formation.bearers.includes(v.id)&&!alive(v))M5.checkFormation(s);
 },
 onAction(s,u,mode,t){
  if(s.practice||!t)return;
  if(u.id==='sain'&&mode==='skill'&&t.id==='elina')remember(s,'m5_sain_heals_elina');
  if(u.id==='elina'&&t.team==='enemy'&&!alive(t)&&s.units.some(a=>a.id==='sain'&&alive(a)&&distance(a,t)===1))remember(s,'m5_elina_guards_sain');
 },
 onTurnStart(s){runWaves(s);M5.checkFormation(s);},
 beforeEnemyPhase(){},
 // ally ids Baldrick can charge next enemy phase (isolated and within his reach)
 threats(s){const b=findUnit(s,'boss');if(!b||!alive(b)||s.outcome)return [];const reach=movementCells(s,b);return s.units.filter(t=>t.team==='ally'&&alive(t)&&isolated(s,t)&&reach.some(p=>distance(p,t)===1)).map(t=>t.id);},
 auraCells(s){const out=[];for(const b of bearersOf(s).filter(alive))for(const [dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]])out.push({x:b.x+dx,y:b.y+dy});return out;},
 planEnemy(s,u,reachable){
  const form=missionOf(s).formation,lion=u.id==='boss'||form.bearers.includes(u.id),rider=u.kind==='cavalry';
  if(!lion&&!rider)return null;
  const cells=lion?lionCells(s,u,reachable):[...reachable].map(([p,c])=>{const [x,y]=p.split(',').map(Number);return {x,y,c};});
  const wagons=wagonsOf(s).filter(alive),targets=[...s.units.filter(t=>t.team==='ally'&&alive(t)),...(rider?wagons:[])];let best=null;
  for(const p of cells)for(const t of targets){if(at(s,p.x,p.y)&&!(p.x===u.x&&p.y===u.y))continue;const d=distance(p,t);if(d<u.range[0]||d>u.range[1])continue;
   const f=strikeStats(s,{...u,x:p.x,y:p.y},t);const score=f.damage+(t.hp<=f.damage?30:0)+(u.id==='boss'&&isolated(s,t)?20:0)+(rider&&t.kind==='wagon'?40:0)+(t.id==='sain'?8:0)-p.c*.3;
   if(!best||score>best.score)best={x:p.x,y:p.y,target:t.id,score,reason:u.id==='boss'&&isolated(s,t)?`사자의 돌격 · 고립된 ${t.name}`:rider&&t.kind==='wagon'?'보급 마차 습격':`공격 가능 · 거리 ${d}`};}
  if(best)return best;
  const goals=rider&&wagons.length?wagons:s.units.filter(t=>t.team==='ally'&&alive(t));if(!goals.length)return {x:u.x,y:u.y,target:null,reason:'대상 없음'};
  let dest=null;for(const p of cells){if(at(s,p.x,p.y)&&!(p.x===u.x&&p.y===u.y))continue;const d=Math.min(...goals.map(g=>distance(p,g)))+p.c*.01;if(!dest||d<dest.d)dest={...p,d};}
  return {x:dest.x,y:dest.y,target:null,reason:lion&&formationIntact(s)?'사자 대형 유지':rider?'보급 마차로 돌진':'전진'};
 },
 // v2.2.0 (D-124): beaten in the duel, Baldrick withdraws as if the formation had broken.
 duelFall(s,h,f){return f.id==='boss'?'withdrawn':null;},
 checkOutcome(s,finish){
  const wagons=wagonsOf(s),saved=wagons.filter(alive).length,boss=findUnit(s,'boss'),m=missionOf(s);
  if(!saved)return finish(s,'defeat','보급 마차를 모두 잃었습니다.');
  const answer=s.campaign.choices?.m05_erik_answer;
  const withdraw=mode=>{s.missionState.withdrew=mode;boss.withdrawn=true;enqueueStory(s,`5:withdraw:${mode}`);if(answer)enqueueStory(s,`5:farewell:${answer}`);};
  if(!formationIntact(s)&&boss.hp<=lionFloor(boss)||s.duel?.key==='duel:5:baldrick'&&s.duel.result==='hero'){withdraw('broken');return finish(s,'victory',`사자 대형 붕괴 · 발드릭 퇴각 · 마차 ${saved}/2.`);}
  if(s.turn>m.turnLimit){withdraw('held');return finish(s,'victory',`TURN ${m.turnLimit}까지 이동로 사수 · 마차 ${saved}/2 · 발드릭이 시한 초과로 퇴각.`);}
 },
 beforeCommit(s){setStoryFlag(s,'mission_05_baldrick_withdrew',s.missionState.withdrew);setStoryFlag(s,'mission_05_wagons_saved',wagonsOf(s).filter(alive).length);},
 afterVictory(s){
  if(s.practice)return;const m=s.campaign.tacticalMemory,prior=s.stageStart?.campaign.tacticalMemory||{},did=k=>(m[k]||0)>(prior[k]||0);
  if(did('m5_sain_heals_elina')&&did('m5_elina_guards_sain')){s.campaign.bonds.elina_sain=true;setStoryFlag(s,'bond_elina_sain');enqueueStory(s,'5:bond');}
 }
};
function movementCells(s,u){const out=[];const mov=u.mov,seen=new Map([[`${u.x},${u.y}`,0]]),q=[{x:u.x,y:u.y,c:0}];while(q.length){const p=q.shift();out.push(p);for(const [dx,dy]of[[1,0],[-1,0],[0,1],[0,-1]]){const x=p.x+dx,y=p.y+dy,t=terrainAt(x,y,s);if(!t||!Number.isFinite(t.cost))continue;const o=at(s,x,y);if(o&&o.team!==u.team)continue;const c=p.c+t.cost;if(c>mov||c>=(seen.get(`${x},${y}`)??Infinity))continue;seen.set(`${x},${y}`,c);q.push({x,y,c});}}const live=bearersOf(s).filter(alive);return u.id==='boss'&&live.length?out.filter(p=>live.some(b=>distance(p,b)<=missionOf(s).formation.leash)):out;}

// ---------- M06 The Ashen Oath (ACT I finale) ----------
const SAFE_Y=2;
// v2.0.0 (D-115): M06's safe ground is mission.safe (beyond the south-west gate); the old map kept y ≤ 2.
const safe6=(s,p)=>missionOf(s).safe?inSafe2000(s,p):p.y<=SAFE_Y;
const refugeesOf=s=>s.units.filter(u=>u.team==='civilian');
const passedOf=s=>refugeesOf(s).filter(u=>u.rescued).length;
const stonesOf=s=>s.units.filter(u=>u.kind==='sealstone');
const GUARD_STONE={k1:'seal1',k2:'seal1',k3:'seal2',k4:'seal2'};
function triggerWaves(s,trigger){const m=missionOf(s),st=s.missionState;m.waves.forEach((w,i)=>{if(w.trigger!==trigger||st.waves.includes(i+1))return;
 if(w.when==='reported'&&s.campaign.choices?.m04_records_choice!=='reported')return;st.waves.push(i+1);
 if(w.unlessBeacon&&!alive(findUnit(s,'beacon'))){s.log.push('봉화가 꺼져 관문 수비대 증원이 오지 않습니다.');return;}
 spawnWave(s,w.units);if(w.story)enqueueStory(s,w.story);s.log.push(`적 증원 ${w.units.length}명 출현.`);});}
// refugees walk the shortest open route to the safe ground; v2.7.0 (D-158): they pass through heroes and the other refugees
// (never stopping on anyone); an enemy is a wall, and when enemies close every way they walk the way they would take if the
// road were clear, as far as it is free (state 'blocked').
function refugeeRoute(s,c,ignoreFoes=false){const start=`${c.x},${c.y}`,prev=new Map([[start,null]]),q=[{x:c.x,y:c.y}];let goal=null;
 while(q.length){const p=q.shift();if(safe6(s,p)&&`${p.x},${p.y}`!==start){goal=p;break;}
  for(const [dx,dy]of[[0,-1],[-1,0],[1,0],[0,1]]){const x=p.x+dx,y=p.y+dy,k=`${x},${y}`;if(prev.has(k))continue;const t=terrainAt(x,y,s);if(!t||!Number.isFinite(t.cost))continue;const o=at(s,x,y);if(o&&o.team!=='ally'&&o.team!=='civilian'&&!(ignoreFoes&&o.team==='enemy'))continue;prev.set(k,`${p.x},${p.y}`);q.push({x,y});}}
 if(!goal)return [];const path=[];let k=`${goal.x},${goal.y}`;while(k&&k!==start){const [x,y]=k.split(',').map(Number);path.unshift({x,y});k=prev.get(k);}return path;}
// v2.7.0 (D-158): what a refugee will do at the next turn start — drawn over its head and shown when it is pressed
export function refugeeSteps(s,c){const p=refugeeRoute(s,c);return p.length||refugeeRoute(s,c,true).length;}
export const REFUGEE_STATE_KO={follow:'따라옴',hurt:'치유 필요',alone:'혼자 걸음',wait:'장수 곁으로',blocked:'길 막힘'};
export function refugeeState(s,c){if(!c||c.team!=='civilian'||c.rescued||c.hp<=0||s.missionId!==6)return null;if(c.hp<=c.maxHP/2)return 'hurt';
 const escorted=s.units.some(u=>u.team==='ally'&&alive(u)&&distance(u,c)===1);if(!escorted&&!s.missionState?.lever)return 'wait';
 if(!refugeeRoute(s,c).length)return 'blocked';return escorted?'follow':'alone';}
function escortRefugees(s){const st=s.missionState,steps3=missionOf(s).escortSteps||2;
 for(const c of refugeesOf(s).filter(alive)){
  if(c.hp<=c.maxHP/2){s.log.push(`${c.name}: 부상이 심해 움직이지 못합니다. 세인의 치유가 필요합니다.`);continue;}
  const escorted=s.units.some(u=>u.team==='ally'&&alive(u)&&distance(u,c)===1),steps=escorted?steps3:st.lever?1:0;if(!steps)continue;
  let path=refugeeRoute(s,c);if(!path.length)path=refugeeRoute(s,c,true);
  let dest=-1;for(let i=0;i<Math.min(steps,path.length);i++){const o=at(s,path[i].x,path[i].y);if(o&&o.team==='enemy')break;if(!o)dest=i;}if(dest<0){s.log.push(`${c.name}: 길이 막혀 움직이지 못합니다.`);continue;}
  const from={x:c.x,y:c.y};c.x=path[dest].x;c.y=path[dest].y;s.feedback.push({type:'move',id:c.id,path:[from,...path.slice(0,dest+1)]});
  if(safe6(s,c)){c.rescued=true;s.feedback.push({type:'rescue',id:c.id,text:'SAFE'});s.log.push(`${c.name}이(가) 관문을 넘었습니다. (${passedOf(s)}/4)`);enqueueStory(s,'6:through');}
  else s.log.push(`${c.name} ${escorted?'호위 이동':'우회로 이동'}.`);}}
// civBias < 0: soldiers prefer heroes and only strike refugees when nothing better is in reach
function plan6(s,u,cells,{civBias=-20,goal=null,reason='전진'}={}){
 const targets=s.units.filter(t=>alive(t)&&(t.team==='ally'||t.team==='civilian'&&s.turn>=missionOf(s).threatTurn));let best=null;
 for(const p of cells)for(const t of targets){if(at(s,p.x,p.y)&&!(p.x===u.x&&p.y===u.y))continue;const d=distance(p,t);if(d<u.range[0]||d>u.range[1])continue;
  const f=strikeStats(s,{...u,x:p.x,y:p.y},t);const score=f.damage+(t.hp<=f.damage?30:0)+(t.team==='civilian'?civBias:0)+(t.id==='sain'?8:0)-p.c*.3;
  if(!best||score>best.score)best={x:p.x,y:p.y,target:t.id,score,reason:t.team==='civilian'?'피난민 위협':`공격 가능 · 거리 ${d}`};}
 if(best)return best;
 const goals=goal?[goal]:targets;if(!goals.length)return {x:u.x,y:u.y,target:null,reason:'대상 없음'};
 let dest=null;for(const p of cells){if(at(s,p.x,p.y)&&!(p.x===u.x&&p.y===u.y))continue;const d=Math.min(...goals.map(g=>distance(p,g)))+p.c*.01;if(!dest||d<dest.d)dest={...p,d};}
 return dest?{x:dest.x,y:dest.y,target:null,reason}:{x:u.x,y:u.y,target:null,reason:'대기'};}
// The preview and AI use the same legal end positions, including guard posts.
function m06Positions(s,u,reachable){
 const cells=Array.from(reachable,([key,c])=>{const [x,y]=key.split(',').map(Number);return {x,y,c};});
 if(u.id==='boss'){
  if(s.missionState.phase<3)return [{x:u.x,y:u.y,c:0}];
  const inside=cells.filter(p=>safe6(s,p));
  return inside.length?inside:cells;
 }
 const stone=findUnit(s,GUARD_STONE[u.id]);
 if(stone&&!stone.rescued){
  const near=cells.filter(p=>distance(p,stone)<=2);
  return near.length?near:[{x:u.x,y:u.y,c:0}];
 }
 return cells;
}
export function m06ThreatTiles(s,u){
 const tiles=new Set();
 if(!u||!alive(u)||u.team!=='enemy'||u.dazed===s.turn||!u.range?.[1])return tiles;
 const m=missionOf(s),[min,max]=u.range;
 const reachable=movement(s,u).costs;
 let positions=m06Positions(s,u,reachable);
 if(u.status?.confuse)positions=[{x:u.x,y:u.y}];
 else if(u.provokedBy?.turn===s.turn){
  const source=findUnit(s,u.provokedBy.id);
  if(source&&alive(source))positions=Array.from(reachable.keys(),key=>{const [x,y]=key.split(',').map(Number);return {x,y};});
 }
 for(const pos of positions){
  for(let y=Math.max(0,pos.y-max);y<=Math.min(m.height-1,pos.y+max);y++){
   for(let x=Math.max(0,pos.x-max);x<=Math.min(m.width-1,pos.x+max);x++){
    const d=distance(pos,{x,y});
    if(d>=min&&d<=max)tiles.add(x+','+y);
   }
  }
 }
 return tiles;
}
export function m06PursuitWave(s){
 return s.missionState.phase===1?missionOf(s).waves.find(w=>w.trigger==='phase2')?.units||[]:[];
}
const M6={
 init(s){s.missionState={phase:1,waves:[],lever:false,beacon:false,banner:false};triggerWaves(s,'start');},
 clearLabel:'재의 맹세 · 관문 돌파',
 validState(m){return !!m&&typeof m==='object'&&[1,2,3].includes(m.phase)&&Array.isArray(m.waves)&&m.waves.every(n=>Number.isInteger(n)&&n>0&&n<=3)&&new Set(m.waves).size===m.waves.length&&['lever','beacon','banner'].every(k=>typeof m[k]==='boolean');},
 status(s){const st=s.missionState,m=missionOf(s),open=stonesOf(s).filter(o=>o.rescued).length;return `${st.phase}단계 · 피난민 통과 ${passedOf(s)}/4 · 봉인석 ${open}/2${st.phase<3?` · 봉인까지 ${Math.max(0,m.sealTurn+1-s.turn)}턴`:' · 관문 돌파!'}`;},
 optional(s){const f=s.campaign.flags;return `피난민 ${f.mission_06_refugees_through??passedOf(s)}/4 통과${f.mission_06_beacon_destroyed||s.missionState?.beacon?' · 봉화 파괴':''}`;},
 phaseCheck(s){const st=s.missionState;if(s.outcome)return;
  if(st.phase===1&&(passedOf(s)>=2||s.turn>=5)){st.phase=2;for(const o of stonesOf(s))o.locked=false;enqueueStory(s,'6:phase2');s.log.push('2단계 · 봉인 해제: 봉인석에 인접해 해제하세요 (리아 1회, 다른 장수 2회 누적).');triggerWaves(s,'phase2');}
  if(st.phase===2&&stonesOf(s).every(o=>o.rescued)){st.phase=3;const boss=findUnit(s,'boss');if(alive(boss))boss.mov=boss.breakMov;enqueueStory(s,'6:phase3');s.log.push('3단계 · 탈출: 봉쇄 집행관 격파 또는 생존 장수 전원 관문 북쪽(y≤2) 철수.');
   const erik=findUnit(s,'eric');if(erik&&alive(erik)){st.banner=true;for(const a of s.units.filter(a=>a.team==='ally'&&alive(a)&&distance(a,erik)<=2))a.oathUntil=s.turn+1;enqueueStory(s,'6:banner');s.log.push('맹세의 깃발: 에릭 2칸 이내 동료는 이번과 다음 Player Phase에 MOV +1.');s.feedback.push({type:'guard',id:'eric',text:'OATH'});}
   triggerWaves(s,'phase3');}},
 search(s,u,t){
  if(t.kind==='sealstone'){t.progress=(t.progress||0)+(u.id==='lia'?2:1);remember(s,`m6_unseal_${u.id}`);
   if(t.progress>=2){t.rescued=true;s.feedback.push({type:'rescue',id:t.id,text:'UNSEALED'});s.log.push(`${u.name}: 봉인석 해제.`);enqueueStory(s,'6:unseal');}
   else{s.feedback.push({type:'rescue',id:t.id,text:'1/2'});s.log.push(`${u.name}: 봉인 해제 진행 1/2.`);}
   M6.phaseCheck(s);return true;}
  if(t.kind==='lever'){t.rescued=true;s.missionState.lever=true;const gate=findUnit(s,'sidegate');if(gate)gate.rescued=true;if(u.id==='kai')remember(s,'m6_kai_lever');s.feedback.push({type:'rescue',id:t.id,text:'OPEN'});s.log.push('측면 관문이 열렸습니다. 피난민은 호위가 없어도 매 턴 1칸씩 우회로로 이동합니다.');enqueueStory(s,'6:lever');return true;}
  return false;},
 afterDamage(s,v){if(v.id==='beacon'&&!alive(v)&&!s.missionState.beacon){s.missionState.beacon=true;enqueueStory(s,'6:beacon');
  // v2.9.0 review: after the seals are open (3단계) the garrison is already on the field — the log no longer says it was called off
  const late=missionOf(s).waves.some((w,i)=>w.unlessBeacon&&s.missionState.waves.includes(i+1));
  s.log.push(late?'감시탑 봉화가 꺼졌습니다. 관문 수비대는 이미 도착해 있어 이번 증원은 막지 못했습니다.':'감시탑 봉화가 꺼졌습니다. 3단계 관문 수비대 증원이 취소됩니다.');}},
 onAction(s,u,mode,t){if(s.practice)return;if(u.id==='sain'&&mode==='skill'&&t?.team==='civilian')remember(s,'m6_sain_refugee');if(u.id==='elina'&&t?.id==='beacon'&&!alive(t))remember(s,'m6_elina_beacon');M6.phaseCheck(s);},
 onTurnStart(s){escortRefugees(s);M6.phaseCheck(s);},
 beforeEnemyPhase(){},
 planEnemy(s,u,reachable){
  const cells=m06Positions(s,u,reachable);
  if(u.kind==='beacon')return {x:u.x,y:u.y,target:null,reason:'봉화 신호 대기'};
  if(u.id==='boss')return plan6(s,u,cells,{goal:missionOf(s).gateGoal,reason:'관문 사수'});
  const stone=findUnit(s,GUARD_STONE[u.id]);
  if(stone&&!stone.rescued)return plan6(s,u,cells,{goal:stone,reason:'봉인석 사수'});
  if(/^r\d/.test(u.id))return plan6(s,u,cells,{civBias:40,goal:refugeesOf(s).filter(alive).sort((a,b)=>distance(u,a)-distance(u,b))[0]||null,reason:'피난민 추격'});
  return plan6(s,u,cells,{reason:'공격 대상으로 이동'});},
 checkOutcome(s,finish){
  const st=s.missionState,m=missionOf(s),passed=passedOf(s),boss=findUnit(s,'boss');
  if(!passed&&refugeesOf(s).every(c=>!alive(c)))return finish(s,'defeat','피난민을 모두 잃었습니다.');
  if(st.phase<3&&s.turn>m.sealTurn)return finish(s,'defeat',`TURN ${m.sealTurn}이 끝나 관문이 봉인되었습니다.`);
  if(s.turn>m.turnLimit)return finish(s,'defeat',`제한 ${m.turnLimit}턴 안에 관문을 넘지 못했습니다.`);
  if(st.phase===3&&passed>=1){const heroes=s.units.filter(u=>u.team==='ally'&&alive(u));
   if(!alive(boss))return finish(s,'victory',`봉쇄 집행관 격파 · 피난민 ${passed}/4 통과.`);
   if(heroes.length&&heroes.every(u=>safe6(s,u)))return finish(s,'victory',`관문 돌파 · 생존 장수 전원 철수 · 피난민 ${passed}/4 통과.`);}
 },
 beforeCommit(s){setStoryFlag(s,'mission_06_refugees_through',passedOf(s));setStoryFlag(s,'mission_06_beacon_destroyed',!!s.missionState.beacon);setStoryFlag(s,'act1_completed');setStoryFlag(s,'legion_independent');},
 afterVictory(){},
 rewardContext(s){return {refugees:passedOf(s),beacon:!!s.missionState.beacon};}
};
// v0.5.0 skirmish rules (promotion trials 101–105, Legion Drill 110); goals live in the mission data.
const SK_GOAL={gather:g=>`TURN ${g.turn} 종료 시 동료 집결`,survive:g=>`TURN ${g.turn} 종료까지 생존`,rout:g=>g.targets?'목표 격파':'전원 격파',reach:()=>'탈출 지점 도달',rescue:g=>`${g.rescue.length}명 구출`,standing:g=>`TURN ${g.turn} 종료 시 모두 서 있기`};
const SK={
 init(s){s.missionState={skirmish:true};},
 validState(m){return !!m&&typeof m==='object'&&m.skirmish===true;},
 clearLabel:'시련·훈련 완수',
 status(s){const m=missionOf(s),g=m.goal,left=s.units.filter(u=>u.team==='enemy'&&alive(u)&&(!g.targets||g.targets.includes(u.id))).length;return `${SK_GOAL[g.type](g)} · 남은 적 ${left} · 제한 ${m.turnLimit}턴`;},
 optional(s){const n=s.units.filter(u=>u.team==='civilian'&&u.rescued).length,c=s.units.filter(u=>u.team==='civilian').length;return c&&!missionOf(s).escortOnly?`보급병 구출 ${n}/${c}`:'시련 완수';},
 checkOutcome(s,finish){
  const m=missionOf(s),g=m.goal;
  const down=(m.must||[]).filter(id=>!(g.revive||[]).includes(id)).map(id=>findUnit(s,id)).find(u=>u&&!u.benched&&u.hp<=0);if(down)return finish(s,'defeat',`${down.name} 전투불능.`);
  for(const id of g.protect||[]){const c=findUnit(s,id);if(c&&c.hp<=0)return finish(s,'defeat',`${c.name}을(를) 지키지 못했습니다.`);}
  // v2.5.1 「도망친 군마」: everyone listed brought back (구출 beside them) wins
  if(g.type==='rescue'&&g.rescue.every(id=>findUnit(s,id)?.rescued))return finish(s,'victory',`${g.rescue.length}명을 모두 데려왔습니다.`);
  if(g.type==='reach'){const h=findUnit(s,g.hero);if(h&&alive(h)&&h.y<=g.row)return finish(s,'victory',`${h.name} 탈출 지점 도달.`);}
  const foes=s.units.filter(u=>u.team==='enemy'&&(!g.targets||g.targets.includes(u.id)));
  if(g.type!=='reach'&&g.type!=='gather'&&g.type!=='standing'&&g.type!=='rescue'&&foes.every(u=>!alive(u)))return finish(s,'victory',g.targets?'목표를 모두 격파했습니다.':'상대를 모두 물리쳤습니다.');
  if(g.type==='survive'&&s.turn>g.turn)return finish(s,'victory',`TURN ${g.turn}까지 버텼습니다.`);
  // v0.9.1 Trial of the Dawn: the heroes must all be standing when the turn ends (a fallen one raised again counts).
  if(g.type==='standing'&&(s.turn>g.turn||foes.every(u=>!alive(u)))){const down2=(m.must||[]).map(id=>findUnit(s,id)).filter(u=>u&&u.hp<=0);if(!foes.every(u=>!alive(u))||!down2.length)return down2.length?finish(s,'defeat',`${down2.map(u=>u.name).join(', ')}이(가) 일어서지 못했습니다.`):finish(s,'victory','세 장수 모두 서 있습니다.');}
  if(g.type==='gather'&&s.turn>g.turn){const h=findUnit(s,m.skirmish.hero),far=(m.must||[]).map(id=>findUnit(s,id)).filter(u=>u&&u!==h&&distance(u,h)>g.radius);return far.length?finish(s,'defeat',`${far.map(u=>u.name).join(', ')}이(가) 아직 멀리 있습니다.`):finish(s,'victory','부상한 동료를 모두 곁으로 데려왔습니다.');}
  if(s.turn>m.turnLimit)return finish(s,'defeat',`TURN ${m.turnLimit} 안에 목표를 달성하지 못했습니다.`);
 }
};
export const MISSION_RULES={...ACT1_V200_RULES,4:M4,5:M5,6:M6,...ACT2_RULES,...ACT2B_RULES,...ACT2C_RULES,...ACT2D_RULES,...ACT3A_RULES,...ACT3B_RULES,...ACT3C_RULES,...ACT3D_RULES,...ACT4A_RULES,...ACT4B_RULES,...ACT4C_RULES,...ACT4D_RULES,101:SK,102:SK,103:SK,104:SK,105:SK,106:SK,107:SK,108:SK,109:SK,110:SK,111:SK,112:SK,113:SK,114:SK,115:SK,116:SK,117:SK,120:SK,121:SK,122:SK,123:SK,124:SK,125:SK,126:SK,127:SK,128:SK,129:SK,130:SK,131:SK,132:SK,133:SK,134:SK,135:SK,136:SK,137:SK,138:SK,139:SK,140:SK,141:SK,142:SK}; /* v2.1: 120–124 의뢰; v2.3.1: 125–130; v2.4.1: 131–136 */
export const rulesOf=s=>MISSION_RULES[s?.missionId]||null;

export function searchEvidence(s,u,t){
 t.rescued=true;t.searchedBy=u.id;remember(s,`${u.id}_search`);
 s.feedback.push({type:'rescue',id:t.id,text:'SEARCHED'});s.log.push(`${u.name}: ${t.name} 조사 완료.`);
 enqueueStory(s,`${s.missionId}:search:${t.evidence}`);
 if(t.evidence==='seal'&&u.id==='lia')enqueueStory(s,`${s.missionId}:search:seal:lia`);
 if(t.evidence==='orders'&&u.id==='kai')enqueueStory(s,`${s.missionId}:search:orders:kai`);
}
export const missionUnitIds=m=>[...m.enemies,...m.reinforcements,...m.civilians,...(m.objects||[]),...(m.waves||[]).flatMap(w=>w.units)].map(u=>u.id);
// v0.6: room for ACT II recruits (up to eight heroes from v0.7, nine with Baldrick from v0.10.1) and allied troops.
// v2.0.0 (D-116): the soldiers 어려움 adds to a wave are copies named `<id>h<n>` (n below the wave's size); saves know them.
export const hardWaveIds=m=>(m.waves||[]).flatMap(w=>w.units.flatMap(u=>w.units.map((_,n)=>`${u.id}h${n}`)));
export const maxUnits=m=>13+missionUnitIds(m).length+Math.ceil(missionUnitIds(m).length*.25)+(m.allies||[]).length; /* v2.0.0: nine heroes + four officers; 어려움 adds a quarter to the waves */
