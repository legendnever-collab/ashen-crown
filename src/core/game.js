import {applyTerrainRecovery,recoveryValue} from './terrain-recovery.js';
import {ensureEconomy,commitEconomyReward,effectiveStats,equipmentBonus} from './economy.js';
import {VERSION,SCHEMA,HEROES,ENEMIES,REINFORCEMENTS,CIVILIANS,DEPLOYMENTS,BALANCE,partyHeroes,partyIds} from '../data/game-data.js';
import {tallyKill,tallyRescue,tallyHeal,commitRecords} from './records.js';
import {skillOf,ensureStats,deriveUnit,planLevels,scaleTroop,DIFFICULTY,difficultyOf,classKeyOf,isBossRank,OFFICER_IDS} from './stats8.js';
import {TIER_ATTACK} from '../data/classes8.js';
import {doubleChance,DOUBLE_SCALE,lightSpellFire,fireMul,pathCost,flank,terrainCost,distance,healAmount,key,alive,at,findUnit,movement,pathTo,skillCost,validTarget,forecast,strikeStats,guardFor,roll,awardXP,discover,terrainAt,counterBlocked,hostile,chargeBreaks,riposteBonus,sideOf,weatherOf,inWard,blockadeHolds} from './rules.js';
import {MISSIONS,missionOf,LAST_MISSION} from '../data/missions.js';
import {checkDuelEvents} from './duel-events.js';
import {rulesOf,objectUnit,searchEvidence} from './mission-rules.js';
import {narrativeState,enqueueStory,remember,setStoryFlag,afterBattleEvents} from './narrative.js';
import {proficiencyBonus,commitSkirmish,autoPromoteOfficers} from './progression.js';
import {isClassMode,applyClassAction,overwatchStop,hazardAt,expireClassEffects} from './class-actions.js';
import {CLASS_ACTIONS} from '../data/classes.js';
import {isTacticMode,isToolMode,applyTactic,enemyStatusOnHit,expireTactics,caltropStop,fallenAllies,besideSpot} from './tactics.js';
import {poisonTick,statusAge,inflict,STATUS_KO} from './status.js';
import {gainGearExp,fx,checkFeat,markCarrier,dropSupply,cutIn,claimTreasure,dropChance} from './arms.js';
import {skillByMode} from '../data/skills.js';
import {setDuelFall,duelOpen,startDuel,setDuelWon} from './duel.js';
import {defaultCommand,togetherOpen,lastOrderOpen} from './command.js';
export function newGame(seed=20261014,campaign=null,missionId=1){
 const mission=MISSIONS[missionId];
 if(campaign){campaign=structuredClone(campaign);}else{campaign={heroes:null,results:[],clears:0,completed:[],roster:[]};} /* v2.1 (D-118): the five start alone; the officers are tavern hires */
 const spots=(mission.deployments||DEPLOYMENTS).recommended;
 const units=partyHeroes(campaign).map((h,i)=>{const old=campaign?.heroes?.find(a=>a.id===h.id);const u={...structuredClone(h),team:'ally',maxHP:h.hp,maxMP:h.mp,x:spots[i]?.[0]??-1,y:spots[i]?.[1]??-1,xp:0,earnedXP:0,growthHistory:[],clues:[],highlights:[],healTargets:[],moved:false,acted:false,hitThisTurn:false,shadowBonus:0,guardTarget:null};
  if(old){for(const k of ['level','xp','maxHP','maxMP','atk','def','mag','res','spd','growthHistory','clues','appearanceTier','classTier','storyTier','classMovementModifier','movementProfile','stats','cls'])if(old[k]!==undefined)u[k]=structuredClone(old[k]);}if(u.stats)deriveUnit(u);else{delete u.hp;ensureStats(u);}u.hp=u.maxHP;u.mp=u.maxMP;u.name=h.name;u.ko=h.ko;u.appearanceTier=u.appearanceTier|| (u.id==='eric'&&u.level>=5?2:1);return u;
 });
 units.push(...mission.enemies.map(e=>({...structuredClone(e),team:'enemy',maxHP:e.hp,mp:0,maxMP:0,mag:0,moved:false,acted:false,spawnTurn:0})),...mission.civilians.map(({startHP,...c})=>({...c,team:'civilian',kind:c.kind||'civilian',hp:startHP||c.hp||BALANCE.civilianHP,maxHP:c.hp||BALANCE.civilianHP,mp:0,maxMP:0,atk:0,def:c.def??1,res:c.res??1,mag:0,spd:0,mov:0,range:[0,0],rescued:false})),...(mission.objects||[]).map(objectUnit),...(mission.allies||[]).map(alliedUnit));
 campaign=structuredClone(campaign||{heroes:null,results:[],clears:0});campaign.completed=campaign.completed||[];campaign.flags=campaign.flags||{};campaign.bonds=campaign.bonds||{};campaign.tacticalMemory=campaign.tacticalMemory||{};campaign.choices=campaign.choices||{};campaign.promotions=campaign.promotions||{};campaign.roster=campaign.roster||[];
 const result={missionId,practice:campaign.completed.includes(missionId)&&!mission.skirmish,narrative:{...narrativeState(),seen:campaign.dialogueMemory?.seen||[],history:campaign.dialogueMemory?.history||[]},version:VERSION,schema:SCHEMA,screen:'title',phase:'player',turn:1,rng:seed>>>0,initialSeed:seed>>>0,units,log:[mission.objective,mission.brief],feedback:[],reinforced:false,enemyQueue:[],enemyIndex:0,undo:{},outcome:null,campaign,missionStart:units.filter(u=>u.team==='ally').map(u=>({id:u.id,level:u.level,stats:{maxHP:u.maxHP,atk:u.atk,def:u.def,mag:u.mag}})),potions:DIFFICULTY[difficultyOf({campaign})].potions};ensureEconomy(result);placeParty(result);rulesOf(result)?.init(result);planLevels(result,mission);markCarrier(result);if(!result.practice){const cmd=defaultCommand(result);if(cmd)result.command=cmd;}return result;
}
// v0.6 (Phase C): AI-led allied troops (team 'allied', D-055) — they fight beside the legion but take no orders and earn no EXP.
export const alliedUnit=a=>({...structuredClone(a),team:'allied',maxHP:a.hp,mp:0,maxMP:0,mag:a.mag||0,moved:false,acted:false});
// Sortie size per mission (D-055 Q2: six from M07; M01–M06 field the five). Recruits beyond the limit start in reserve,
// and any hero without an authored spot takes the first free tile of the deployment zone.
// v2.6.1 (the user's request 2026-11-22 22:33: 「출전은 맵에 따라 6~8명」): the sortie is 6–8 by the map's size — up to 450 tiles 6,
// up to 560 tiles 7, larger 8 — never fewer than the mission set before (ACT IV's eight stay eight)
export const sortieBySize=m=>{const a=(m.width||0)*(m.height||0);return a<=450?6:a<=560?7:8;};
export const deployLimit=s=>{const m=missionOf(s);return Math.min(8,Math.max(6,m.deployLimit??0,sortieBySize(m)));};
function placeParty(s){const heroes=s.units.filter(u=>u.team==='ally');let out=heroes.length;for(const u of [...heroes].reverse().sort((a,b)=>OFFICER_IDS.includes(b.id)-OFFICER_IDS.includes(a.id))){if(out<=deployLimit(s))break; /* v2.0.0: officers wait on the bench before any named hero */if(SORTIE_LOCKED.includes(u.id))continue;u.benched=true;out--;}
 // v2.6.0 (D-152): a rider set down in a forest (it cannot stand there) takes a free deployment tile instead
 for(const u of heroes)if(u.x>=0&&u.y>=0&&!u.benched&&!Number.isFinite(terrainCost(s,u,u.x,u.y))){u.x=-1;u.y=-1;}
 for(const u of heroes){if(u.x>=0&&u.y>=0)continue;const free=[...deployZoneOf(s)].map(k=>k.split(',').map(Number)).find(([x,y])=>!at(s,x,y)&&Number.isFinite(terrainCost(s,u,x,y))&&!s.units.some(o=>o!==u&&o.x===x&&o.y===y));if(free)[u.x,u.y]=free;else{u.benched=true;[u.x,u.y]=[0,0];}}}
export function setDeployment(s,id,x,y){const zone=missionOf(s).deployZone?.(s);if(s.screen!=='deployment'||(zone?!zone.has(`${x},${y}`):(y<7||y>9||x<1||x>10))||!Number.isFinite(terrainAt(x,y,s)?.cost))return false;const u=findUnit(s,id);if(!u||u.team!=='ally'||!Number.isFinite(terrainCost(s,u,x,y)))return false;const other=at(s,x,y);if(other&&other.team!=='ally')return false;if(other&&!Number.isFinite(terrainCost(s,other,u.x,u.y)))return false; /* v2.6.0: riders never stand in a forest */if(other){other.x=u.x;other.y=u.y;}u.x=x;u.y=y;return true;}
export function presetDeployment(s,name){if(s.screen!=='deployment')return;const spots=(missionOf(s).deployments||DEPLOYMENTS)[name];partyIds(s.campaign).forEach((id,i)=>{const u=findUnit(s,id);if(u&&spots[i])[u.x,u.y]=spots[i];});}
// Sortie (2026-10-18 feedback): heroes can be left in reserve before battle. Erik, the playable lead, always goes.
export const SORTIE_LOCKED=['eric'];
// deployable tiles: the mission's authored zone, or the legacy M01–M03 band (x 1–10, y 7–9)
export function deployZoneOf(s){const z=missionOf(s).deployZone?.(s);if(z)return z;const out=new Set();for(let y=7;y<=9;y++)for(let x=1;x<=10;x++)out.add(`${x},${y}`);return out;}
export function setSortie(s,id,on){const u=findUnit(s,id);if(!u||u.team!=='ally'||!['exploration','warroom','deployment'].includes(s.screen)||(!on&&SORTIE_LOCKED.includes(id)))return false;
 const out=s.units.filter(a=>a.team==='ally'&&!a.benched).length;if(!on&&out<=1||on&&u.benched&&out>=deployLimit(s))return false;if(on&&u.benched){const zone=deployZoneOf(s);if(at(s,u.x,u.y)||!zone.has(`${u.x},${u.y}`)||!Number.isFinite(terrainCost(s,u,u.x,u.y))){const free=[...zone].map(k=>k.split(',').map(Number)).find(([x,y])=>!at(s,x,y)&&Number.isFinite(terrainCost(s,u,x,y)));if(free)[u.x,u.y]=free;}}
 if(on)delete u.benched;else u.benched=true;return true;}
export function startBattle(s){if(s.screen!=='deployment'||s.units.filter(a=>a.team==='ally'&&!a.benched).length>deployLimit(s))return false;s.potions=DIFFICULTY[difficultyOf(s)].potions; /* the difficulty may have changed in camp */planLevels(s,missionOf(s));for(const u of s.units)if(u.team==='ally'&&!u.gearHP){const con=equipmentBonus(s.economy,u.id).con||0,n=Math.round(2.5*con);if(n){u.maxHP+=n;u.hp+=n;u.gearHP=n;}} /* v2.0.0: 강인 from treasures adds HP for the battle */s.screen='battle';s.battleFlags={};applyTerrainRecovery(s);s.log.push(missionOf(s).brief);rulesOf(s)?.onBattleStart?.(s);const {stageStart,...initial}=s;s.stageStart=structuredClone({...initial,feedback:[]});return true;}
export function canAct(s,u){return s.screen==='battle'&&s.phase==='player'&&!s.narrative?.active&&!duelOpen(s)&&u?.team==='ally'&&alive(u)&&!u.acted;}
// v0.5: a promoted Kai may still move after Quick Strike (strikeMove = this turn); otherwise moving needs an unspent action.
export function canMove(s,u){return s.screen==='battle'&&s.phase==='player'&&!s.narrative?.active&&!duelOpen(s)&&u?.team==='ally'&&alive(u)&&!u.moved&&(!u.acted||u.strikeMove===s.turn);}
export function moveUnit(s,id,x,y){const u=findUnit(s,id);if(!canMove(s,u)||(u.x===x&&u.y===y))return null;const path=pathTo(s,u,x,y);if(!path)return null;if(u.acted){delete u.strikeMove;delete u.moveLeft;delete s.undo[id];}else s.undo[id]={x:u.x,y:u.y};u.x=x;u.y=y;u.moved=true;if(skillOf(u)==='charge')u.chargeRun=path.length-1;s.feedback.push({type:'move',id,path});if(u.team==='ally')checkDuelEvents(s,id); /* v2.1 일기토 이벤트 */return path;}
export function undoMove(s,id){const u=findUnit(s,id),origin=s.undo[id];if(!canAct(s,u)||!origin||at(s,origin.x,origin.y))return false;u.x=origin.x;u.y=origin.y;u.moved=false;if(u.chargeRun)u.chargeRun=0;delete s.undo[id];return true;}
function consumeAction(s,u){u.acted=true;delete s.undo[u.id];}
// v0.9.3 「함께 정한다」: Aren lets one hero who has acted this player phase move and act again (once a battle).
export const canTogether=(s,u)=>togetherOpen(s)&&s.screen==='battle'&&s.phase==='player'&&!s.narrative?.active&&!duelOpen(s)&&u?.team==='ally'&&alive(u)&&!u.benched&&!!u.acted;
export function useTogether(s,id){const u=findUnit(s,id);if(!canTogether(s,u))return false;s.together={hero:u.id,turn:s.turn};u.acted=false;u.moved=false;delete u.strikeMove;delete u.moveLeft;delete s.undo[u.id];
 s.feedback.push({type:'guard',id:u.id,text:'함께 정한다'});s.log.push(`아렌의 군령 「함께 정한다」 · ${u.name}이(가) 다시 움직입니다.`);remember(s,`together_${u.id}`);return true;}
// v0.10.2 「끝까지 함께」 (from M28): given from any hero's menu while a hero of this battle lies fallen; that hero rises next turn.
export const lastOrderTarget=s=>fallenAllies(s).find(f=>f.id!==s.lastOrder?.hero)||null;
export const canLastOrder=(s,u)=>lastOrderOpen(s)&&s.screen==='battle'&&s.phase==='player'&&!s.narrative?.active&&!duelOpen(s)&&u?.team==='ally'&&alive(u)&&!u.benched&&!!lastOrderTarget(s);
export function useLastOrder(s,id){const u=findUnit(s,id);if(!canLastOrder(s,u))return false;const f=lastOrderTarget(s);s.lastOrder={hero:f.id,turn:s.turn,risen:false};
 s.feedback.push({type:'guard',id:u.id,text:'끝까지 함께'});s.log.push(`아렌의 군령 「끝까지 함께」 · 다음 아군 턴에 ${f.name}이(가) HP 1로 일어납니다.`);remember(s,`last_order_${f.id}`);return true;}
function riseLastOrder(s){const o=s.lastOrder;if(!o||o.risen)return;const f=findUnit(s,o.hero);o.risen=true;if(!f||f.hp>0||f.benched)return;
 let spot=at(s,f.x,f.y)?null:{x:f.x,y:f.y};if(!spot){const near=s.units.filter(a=>a.team==='ally'&&alive(a)).sort((a,b)=>distance(a,f)-distance(b,f));for(const a of near){spot=besideSpot(s,a);if(spot)break;}}if(!spot)return;
 f.x=spot.x;f.y=spot.y;f.hp=1;delete f.status;f.raised=true;s.feedback.push({type:'heal',id:f.id,text:'일어섬 HP 1',toHP:1});s.log.push(`아렌의 군령 「끝까지 함께」 · ${f.name}이(가) 일어섭니다 (HP 1).`);}
function damage(s,u,t,mode,counter=false,opts=null){
 let victim=guardFor(s,u,t,mode)||t;s.feedback.push({type:'attack',id:u.id,target:victim.id,mode,counter});const fromHP=victim.hp;const stats=strikeStats(s,u,victim,mode);if(counter)stats.damage=Math.max(1,Math.round(stats.damage*riposteBonus(u)));
 if(opts){if(opts.scale&&opts.scale!==1)stats.damage=Math.max(1,Math.round(stats.damage*opts.scale));if(opts.bonus)stats.damage+=opts.bonus;}const hit=roll(s)*100<stats.hit,critical=roll(s)*100<stats.crit;
 // v0.9.2 M20: a grey cloak in the shadows slips the first blow (strikeStats shows 0%), then stands in the open.
 if(victim.shade){delete victim.shade;s.feedback.push({type:'miss',id:victim.id,text:'그림자'});s.log.push(`${u.name} → ${victim.name}: 그림자 속으로 피했습니다. 이제 모습이 드러납니다.`);return {hit:false,damage:0,victim};}
 if(!hit){s.feedback.push({type:'miss',id:victim.id,text:'MISS'});s.log.push(`${counter?'반격 · ':''}${u.name} → ${victim.name}: MISS (${stats.hit}%).`);return {hit:false,damage:0,victim};}
 let dealt=stats.damage+(critical?Math.ceil(stats.damage*.5):0);if(critical&&!counter)cutIn(s,u,'crit');
 // v0.10.0 Gate of the Sanctum (Ines' ④): until the next player turn the legion, civilians and allies she covered take half.
 if(victim.gateGuard===s.turn&&sideOf(victim)!=='enemy'&&dealt>1)dealt=Math.ceil(dealt/2);
 // v0.10.1 Lion Banner (Baldrick's ③): until the next player turn those beside him take 4 less.
 if(victim.lionGuard===s.turn&&sideOf(victim)!=='enemy'&&dealt>1)dealt=Math.max(1,dealt-4);
 // v0.9.1 Wall of the Oath (Erik's ④): until the next player turn he takes half of what the legion and civilians within 2 take.
 const wall=dealt>1&&sideOf(victim)!=='enemy'&&victim.team!=='object'?s.units.find(w=>w.oathWall===s.turn&&w!==victim&&alive(w)&&distance(w,victim)<=2):null;
 if(wall){const share=Math.floor(dealt/2);dealt-=share;const wf=wall.hp;wall.hp=Math.max(1,wall.hp-share);s.feedback.push({type:'hit',id:wall.id,text:`맹세 −${wf-wall.hp}`,fromHP:wf,toHP:wall.hp,damage:wf-wall.hp});}
 const floor=victim.oathWall===s.turn||fx(s,victim,'oath')&&!victim.oathUsed&&victim.hp-dealt<=0?1:0;if(floor&&victim.oathWall!==s.turn&&victim.hp-dealt<=0){victim.oathUsed=true;s.log.push(`${victim.name}: 맹세의 휘장이 마지막 일격을 버텨 냅니다.`);}
 victim.hp=Math.max(floor,victim.hp-dealt);rulesOf(s)?.afterDamage?.(s,victim);victim.hitThisTurn=true;gainGearExp(s,u,'strike');gainGearExp(s,victim,'hit');s.feedback.push({type:critical?'critical':'hit',id:victim.id,text:`${critical?'CRITICAL ':''}−${dealt}`,fromHP,toHP:victim.hp,damage:dealt});
 s.log.push(`${counter?'반격 · ':''}${u.name} → ${victim.name}: ${dealt} 피해${critical?' / Critical':''}${victim!==t?' / Guard':''}.`);
 if(victim!==t){remember(s,`guard_${victim.id}_${t.id}`);if(s.missionId===3&&t.id==='sain')enqueueStory(s,'3:guard');victim.guardTarget=null;victim.guardUsed=true;awardXP(s,victim,BALANCE.guardXP,'Guard로 동료 보호');discover(s,victim,"Guardian’s Oath");}
 if(mode==='skill'&&skillOf(u)==='fireBolt')ignite(s,victim,dealt);
 // v0.8: some ACT II enemy weapons leave a status on a hit (poison darts, staves, the abbot's silence, bewildering powder).
 const onHit=enemyStatusOnHit(u);if(onHit&&alive(victim)&&victim.team!==u.team)inflict(s,victim,onHit[0],onHit[1],undefined,u);
 // v0.8.1 Herb Pouch (treasure): once a battle, a hero knocked below half HP eats a herb from it.
 const pouch=fx(s,victim,'pouch');if(pouch&&victim.hp>0&&victim.hp<victim.maxHP/2&&!victim.pouchUsed){victim.pouchUsed=true;const n=Math.min(pouch,victim.maxHP-victim.hp);victim.hp+=n;s.feedback.push({type:'heal',id:victim.id,text:`약초 주머니 +${n}`,toHP:victim.hp});s.log.push(`${victim.name}: 약초 주머니로 HP +${n}.`);}
 if(!alive(victim))dropSupply(s,victim);
 if(!alive(victim))tallyKill(s,u,victim); /* v0.9.3 장수 열전 */
 if(!alive(victim)&&victim.carries&&victim.team==='enemy'&&sideOf(u)==='legion'){if(roll(s)*100<dropChance(u))claimTreasure(s,victim.carries,`${victim.name} 격파`);else s.log.push(`${victim.name}의 보물은 혼란 속에 사라졌습니다.`);victim.carries=null;}
 // v2.0.0 (§6.3): a fallen commander shakes the soldiers around it (ATK −10%, until the end of the next turn).
 if(!alive(victim)&&victim.team==='enemy'&&isBossRank(victim)){let n=0;for(const e of s.units)if(e.team==='enemy'&&alive(e)&&distance(e,victim)<=4){e.atkDown={n:Math.max(1,Math.round((e.atk||0)*.1)),until:s.turn+1};n++;}if(n)s.log.push(`${victim.name}이(가) 쓰러져 주위의 적 ${n}명이 흔들립니다.`);}
 if(!alive(victim)){if(victim.id==='boss'){setStoryFlag(s,`mission_0${s.missionId}_garr_defeated`);enqueueStory(s,`${s.missionId}:boss`);}s.feedback.push({type:'death',id:victim.id,text:'FALLEN'});s.log.push(`${victim.name} 전투불능.`);}
 return {hit:true,damage:dealt,victim};
}
// v2.0.0 §3.5: the basic attack changes with the class tier (heroes, officers, enemies alike) — two blows, a sweep, a pierce,
// ember arrows to the sides, a ride-through, a shove, the ward wall, the afterimage. Multiple blows are real blows.
export const tierOfUnit=u=>u?.team==='ally'?Math.max(1,u.classTier||1):u?.team==='enemy'||u?.team==='allied'?(u.troopTier??((u.level||1)>=16?3:(u.level||1)>=8?2:1)):1; /* troops: their level's tier, capped by the sortie's (core/stats8.js scaleTroop) */
export function attackPattern(u){const c=classKeyOf(u);if(!c)return null;return TIER_ATTACK[c]?.[tierOfUnit(u)-1]||null;}
// v2.7.0 (D-158): the tier attack named in the forecast (「2연 베기 ×2」) — the class's own move, not a chance
export function patternNote(u,mode='attack'){const p=mode==='attack'?attackPattern(u):null;return p?.name?(p.hits>=2?`${p.name} ×${p.hits}`:p.name):'';}
const STEP=[[0,-1],[1,0],[0,1],[-1,0]];
function freeTile(s,x,y,mover){const t=terrainAt(x,y,s);return !!t&&Number.isFinite(t.cost)&&!missionOf(s).layers?.collision?.[y]?.[x]&&!at(s,x,y)&&(!mover||Number.isFinite(terrainCost(s,mover,x,y)));}
function strikeWithPattern(s,u,t,mode){const p=mode==='attack'?attackPattern(u):null;
 if(!p||p.hits===1&&!p.splash&&!p.pierce&&!p.passThrough&&!p.push&&!p.wardWall&&!p.afterimage&&!p.phalanx)return damage(s,u,t,mode);
 const r=damage(s,u,t,mode,false,p.mul!==1?{scale:p.mul}:null);
 if(p.hits>=2&&alive(u)&&alive(r.victim)&&hostile(s,u,r.victim)){damage(s,u,r.victim,mode,false,{scale:p.mul});}
 const v=r.victim,dx=Math.sign(v.x-u.x),dy=Math.sign(v.y-u.y);
 if(r.hit&&p.splash&&p.area==='adjacent')for(const e of s.units.filter(e=>e!==v&&alive(e)&&hostile(s,u,e)&&distance(e,u)===1))damage(s,u,e,mode,false,{scale:p.splash});
 if(r.hit&&p.splash&&p.area==='sides'){const sides=dx?[[0,1],[0,-1]]:[[1,0],[-1,0]];for(const [sx,sy] of sides){const e=at(s,v.x+sx,v.y+sy);if(e&&e!==v&&alive(e)&&hostile(s,u,e))damage(s,u,e,mode,false,{scale:p.splash});}if(p.ember&&alive(v))ignite(s,v);}
 if(r.hit&&p.pierce){const e=at(s,v.x+dx,v.y+dy);if(e&&alive(e)&&hostile(s,u,e))damage(s,u,e,mode,false,{scale:.6});}
 if(p.phalanx)u.phalanx=s.turn;
 if(p.wardWall)u.wardWall=s.turn;
 if(r.hit&&p.afterimage&&alive(u)){u.shade=true;s.feedback.push({type:'guard',id:u.id,text:'잔상'});}
 if(r.hit&&p.push&&alive(v)&&!isBossRank(v)&&!v.prop&&!v.anchored&&v.team!=='object'){const nx=v.x+dx,ny=v.y+dy;if(freeTile(s,nx,ny,v)){v.x=nx;v.y=ny;s.feedback.push({type:'move',id:v.id,path:[{x:nx-dx,y:ny-dy},{x:nx,y:ny}]});s.log.push(`${u.name}: 밀치기 · ${v.name}이(가) 한 칸 밀려납니다.`);}}
 if(r.hit&&p.passThrough&&alive(u)&&u.team==='ally'&&distance(u,v)===1){const nx=v.x+dx,ny=v.y+dy;if(freeTile(s,nx,ny,u)){const fx0=u.x,fy0=u.y;u.x=nx;u.y=ny;s.feedback.push({type:'move',id:u.id,path:[{x:fx0,y:fy0},{x:nx,y:ny}]});const e=s.units.find(e=>e!==v&&alive(e)&&hostile(s,u,e)&&distance(e,u)===1);if(e)damage(s,u,e,mode,false,{scale:p.passThrough});}}
 return r;}
// v2.7.0 (D-158): 「연속 공격」 — a chance from 운 (rules.js doubleChance) to strike once more (×0.6) after the exchange; it
// replaced v2.0.0 §3.4 (8 or more 민첩 faster → always).
function followUp(s,u,v,mode){if(mode!=='attack'||!alive(u)||!alive(v)||!hostile(s,u,v)||!validTarget(s,u,v,'attack'))return null;const p=doubleChance(s,u,v);if(!p||roll(s)*100>=p)return null;s.log.push(`${u.name}: 연속 공격 (${p}%).`);s.feedback.push({type:'double',id:u.id,text:'연속 공격!'});return damage(s,u,v,mode,false,{scale:DOUBLE_SCALE});}
// v2.1 (D-118): duels are story events between linked pairs (core/duel-events.js); the v2.0.0 challenge menu is gone.
setDuelWon((s,f)=>{claimTreasure(s,f.carries,'일기토 승리');f.carries=null;});
// v2.2.0 play-test (D-124): the beaten lead leaves the field. A mission rule may decide how (Baldrick withdraws or yields,
// Bellard's first phase falls); where the mission takes prisoners the lead is captured; otherwise struck down.
setDuelFall((s,h,f)=>{const R=rulesOf(s);let how=R?.duelFall?.(s,h,f);
 if(!how&&R?.capture){R.capture(s,h,f);f.rescued=true;how='captured';s.log.push(`${f.name}을(를) 생포했습니다.`);s.feedback.push({type:'rescue',id:f.id,text:'생포'});}
 if(!how){f.hp=0;R?.afterDamage?.(s,f);how=alive(f)?'phase':'down';
  if(how==='down'){dropSupply(s,f);tallyKill(s,h,f);if(f.id==='boss'){setStoryFlag(s,`mission_0${s.missionId}_garr_defeated`);enqueueStory(s,`${s.missionId}:boss`);}
   if(isBossRank(f)){for(const e of s.units)if(e.team==='enemy'&&alive(e)&&distance(e,f)<=4)e.atkDown={n:Math.max(1,Math.round((e.atk||0)*.1)),until:s.turn+1};}
   s.feedback.push({type:'death',id:f.id,text:'FALLEN'});s.log.push(`${f.name}이(가) 일기토에서 쓰러졌습니다.`);}}
 checkOutcome(s);return how;});
export function performAction(s,id,mode,targetId){
 const u=findUnit(s,id),t=findUnit(s,targetId);if(!canAct(s,u))return {ok:false,error:'행동할 수 없는 장수입니다.'};
 s.feedback=[];
 if(mode==='wait'){consumeAction(s,u);if(s.missionId===3&&u.id==='kai'&&u.y<=4)remember(s,'kai_bypass');s.log.push(`${u.name}: 대기.`);if(missionOf(s).skirmish){checkOutcome(s);afterBattleEvents(s);}return {ok:true};}
 if((mode==='skill'||isClassMode(mode)&&!isToolMode(mode))&&u.status?.silence)return {ok:false,error:'침묵 상태라 스킬을 쓸 수 없습니다.'};
 if(isTacticMode(mode))return performTactic(s,u,mode,targetId??(isToolMode(mode)?u.id:null));
 if(mode==='item'){if(!s.potions||u.hp===u.maxHP)return {ok:false,error:'회복약을 사용할 수 없습니다.'};s.potions--;const n=Math.min(20,u.maxHP-u.hp);u.hp+=n;s.feedback.push({type:'heal',id,text:`+${n}`,toHP:u.hp});consumeAction(s,u);if(s.missionId===3&&u.id==='kai'&&u.y<=4)remember(s,'kai_bypass');s.log.push(`${u.name}: 회복약으로 ${n} HP 회복.`);return {ok:true};}
 if(isClassMode(mode)){const r=applyClassAction(s,u,targetId,mode);if(!r.ok)return r;cutIn(s,u,'third');consumeAction(s,u);awardXP(s,u,20,CLASS_ACTIONS[mode].ko);rulesOf(s)?.onAction?.(s,u,mode,t);checkOutcome(s);afterBattleEvents(s);return {ok:true};}
 if(!validTarget(s,u,t,mode))return {ok:false,error:'대상 또는 사거리가 올바르지 않습니다.'};
 if(mode==='skill'&&u.mp<skillCost(u))return {ok:false,error:'MP가 부족합니다.'};
 if(t?.id==='boss'&&['attack','skill','capture'].includes(mode))enqueueStory(s,`${s.missionId}:encounter`);
 if(mode==='skill'){u.mp-=skillCost(u);remember(s,`${u.id}_skill`);if(skillOf(u)==='riposte')u.riposte=true;if(skillOf(u)==='sanctuary')u.sanctuary=true;if(skillOf(u)==='brace')u.brace=true;}
 consumeAction(s,u);if(s.missionId===3&&u.id==='kai'&&u.y<=4)remember(s,'kai_bypass');
 if(mode==='skill'&&u.id==='kai'&&(u.classTier||1)>=2&&!u.moved)u.strikeMove=s.turn;
 const theaRun=mode==='skill'&&u.id==='thea'&&(u.classTier||1)>=2?effectiveStats(s,u).mov-(u.moved?(u.chargeRun||0):0):null;
 if(mode==='search'){const custom=rulesOf(s)?.search?.(s,u,t);if(!custom)searchEvidence(s,u,t);awardXP(s,u,30,`${t.name} ${custom?'작동':'조사'}`);}
 else if(mode==='persuade'){rulesOf(s)?.persuade?.(s,u,t);awardXP(s,u,20,`${t.name} 설득`);}
 else if(mode==='capture'&&s.missionId!==2){rulesOf(s)?.capture?.(s,u,t);if(t.carries){claimTreasure(s,t.carries,`${t.name} 생포`);t.carries=null;}awardXP(s,u,50,`${t.name} 생포`);}
 else if(mode==='capture'){if(t.carries){claimTreasure(s,t.carries,`${t.name} 생포`);t.carries=null;}t.rescued=true;setStoryFlag(s,'mission_02_prisoner_captured');setStoryFlag(s,'mission_02_supply_route_discovered');remember(s,`${u.id}_capture`);awardXP(s,u,50,'도주 대장 생포');enqueueStory(s,'2:capture');s.log.push('포로 확보 · 보급로 진술을 얻었습니다.');}
 else if(mode==='rescue'){t.rescued=true;tallyRescue(s,u);remember(s,`${u.id}_rescue`);awardXP(s,u,BALANCE.rescueXP,`${t.name} 구출`);s.log.push(`${u.name}: ${t.name}을 안전한 피난로로 구출했습니다.`);s.feedback.push({type:'rescue',id:t.id,text:'RESCUED'});if(u.id==='kai')discover(s,u,'Shadow Exchange');}
 else if(mode==='skill'&&skillOf(u)==='guard'){u.guarding=true;u.guardUsed=false;u.guardTarget=null;awardXP(s,u,12,'방어 태세');s.log.push('에릭: 방어 태세. 다음 아군 턴까지 DEF +3, 인접 동료가 받는 첫 근접 공격을 대신 받습니다.');s.feedback.push({type:'guard',id:u.id,text:'GUARD'});}
 else if(mode==='skill'&&skillOf(u)==='heal'){
  const sv=effectiveStats(s,u),base=healAmount(s,sv),heal=Math.min(inWard(s,t)?Math.round(base*1.5):base,t.maxHP-t.hp);t.hp+=heal;const foe=hostile(s,u,t);if(heal&&!foe)gainGearExp(s,u,'strike');s.feedback.push({type:'heal',id:t.id,text:`+${heal}`,toHP:t.hp});
  const extra=s.units.filter(a=>a.team==='ally'&&alive(a)&&a.id!==t.id&&distance(a,t)===1&&a.hp<a.maxHP).sort((a,b)=>a.hp/a.maxHP-b.hp/b.maxHP)[0];let splash=0;if(extra){splash=Math.min(4,extra.maxHP-extra.hp);extra.hp+=splash;s.feedback.push({type:'heal',id:extra.id,text:`+${splash}`,toHP:extra.hp});}
  if(heal||splash)remember(s,'sain_heal');
  if(u.id==='luka'&&!foe&&t.status){const k=['poison','bind','silence','confuse'].find(k=>t.status[k]);if(k){delete t.status[k];if(!Object.keys(t.status).length)delete t.status;s.feedback.push({type:'heal',id:t.id,text:`${STATUS_KO[k]} 해제`});s.log.push(`루카: 등불 손길 — ${t.name}의 [${STATUS_KO[k]}]을(를) 풀었습니다.`);}} // v2.5.1 (D-141): 「등불 손길」 clears one status (poison first)
  if((heal||splash)&&!foe){tallyHeal(s,u,heal+splash);if(!u.healTargets.includes(t.id))u.healTargets.push(t.id);awardXP(s,u,Math.min(BALANCE.healXP,10+Math.floor((heal+splash)/2)),`${t.name} 치유`);}if(extra&&splash)discover(s,u,'Divine Recall');s.log.push(`세인: ${t.name} +${heal} HP${extra?`, Gentle Hands → ${extra.name} +${splash}`:''}. 치유할 때마다 EXP를 얻습니다.`);
 }else{
  const r=strikeWithPattern(s,u,t,mode);if(r.hit&&theaRun>0&&!alive(r.victim)){u.moved=false;u.strikeMove=s.turn;u.moveLeft=theaRun;s.log.push(`테아: 흑철 창기사 · 남은 이동 ${theaRun}칸.`);}if(r.hit){awardXP(s,u,BALANCE.attackXP+(!alive(r.victim)?BALANCE.killXP:0),`${r.victim.name} ${alive(r.victim)?'공격':'격파'}`,foeLv(r.victim));if(u.id==='elina'&&['f','v'].includes(sTerrain(s,u))){discover(s,u,'Overwatch');remember(s,'elina_forest_shot');}if(u.id==='lia'&&!alive(r.victim)){discover(s,u,'Arcane Territory');remember(s,'lia_kill');}}
  if(alive(r.victim)&&validTarget(s,r.victim,u)&&!counterBlocked(s,r.victim)&&!chargeBreaks(u,mode)&&!fx(s,u,'silence')){const c=damage(s,r.victim,u,'attack',true);
   // v0.8.1 Twin Daggers (treasure): struck back, the hero strikes once more.
   const twin=fx(s,u,'twin');if(twin&&c.hit&&alive(u)&&alive(r.victim))damage(s,u,r.victim,'attack',false,{scale:twin/100});}
  followUp(s,u,r.victim,mode);
  // v2.0.0 §3.5 cavalry tier 2: after a basic attack a rider who moved first may ride one more tile.
  if(mode==='attack'&&alive(u)&&classKeyOf(u)==='cavalry'&&tierOfUnit(u)===2&&u.moved&&!u.strikeMove){u.moved=false;u.strikeMove=s.turn;u.moveLeft=1;}
 }
 rulesOf(s)?.onAction?.(s,u,mode,t);
 checkOutcome(s);afterBattleEvents(s);return {ok:true};
}
function sTerrain(s,u){return terrainAt(u.x,u.y,s).name==='Forest'?'f':terrainAt(u.x,u.y,s).name==='Village'?'v':'g';}
export function beginEnemyPhase(s){if(s.screen!=='battle'||s.phase!=='player'||s.narrative?.active||duelOpen(s))return false;s.phase='enemy';s.undo={};rulesOf(s)?.beforeEnemyPhase?.(s);burnUnits(s,'enemy');burnUnits(s,'allied');statusAge(s,'legion');poisonTick(s,'enemy');s.enemyQueue=[...s.units.filter(u=>u.team==='allied'&&alive(u)),...s.units.filter(u=>u.team==='enemy'&&alive(u))].map(u=>u.id);s.enemyIndex=0;s.feedback=[];applyTerrainRecovery(s);s.log.push(`TURN ${s.turn} · ENEMY PHASE`);return true;}
export function planEnemy(s,u){
 const reachable=movement(s,u).costs;
 const taunt=provokedPlan(s,u,reachable);if(taunt)return taunt;
 const custom=rulesOf(s)?.planEnemy?.(s,u,reachable);if(custom)return custom;
 if(s.missionId===2&&u.id==='boss'){const cells=[...reachable].map(([p,c])=>{const [x,y]=p.split(',').map(Number);return {x,y,c};}).sort((a,b)=>a.y-b.y||Math.abs(a.x-5)-Math.abs(b.x-5)||a.c-b.c);const d=cells[0];return {...d,target:null,reason:'북쪽 출구로 도주'};}
const targets=s.units.filter(t=>alive(t)&&(hostile(s,u,t)||t.team==='civilian'&&s.turn>=missionOf(s).threatTurn));let best=null;const hard=difficultyOf(s)==='hard';
 // v2.0.0 (§6.3): a post holds until a foe comes near (u.hold = radius), so big maps keep their positions.
 if(u.hold&&!u.roused){if(targets.some(t=>t.team!=='civilian'&&distance(u,t)<=u.hold))u.roused=true;else return {x:u.x,y:u.y,target:null,reason:'초소 유지'};}
 // a badly hurt soldier falls back towards its healer unless it can finish someone
 if(u.team==='enemy'&&u.hp<=u.maxHP*.35&&!isBossRank(u)){const medic=s.units.find(m=>m!==u&&m.team==='enemy'&&alive(m)&&classKeyOf(m)==='healer');if(medic&&!targets.some(t=>t.team!=='civilian'&&distance(u,t)<=(u.mov||3)+u.range[1]&&t.hp<=strikeStats(s,u,t).damage)){let dest=null;for(const [pos,c] of reachable){const [x,y]=pos.split(',').map(Number),d=Math.abs(x-medic.x)+Math.abs(y-medic.y),near=Math.min(...targets.filter(t=>t.team!=='civilian').map(t=>Math.abs(x-t.x)+Math.abs(y-t.y)),99),sc=d*2-near;if(!dest||sc<dest.sc)dest={x,y,sc};}if(dest)return {x:dest.x,y:dest.y,target:null,reason:'치유사 쪽으로 후퇴'};}}
 const hazards=!!s.runes||s.units.some(a=>a.team==='ally'&&a.overwatch&&alive(a)),hz=(x,y)=>hazards?hazardAt(s,u,x,y):0; // v0.5 overwatch/runes; 0 in ACT I
 for(const [pos,cost] of reachable){const [x,y]=pos.split(',').map(Number),actor={...u,x,y};for(const t of targets){const d=distance(actor,t);if(d<u.range[0]||d>u.range[1])continue;
   const f=strikeStats(s,actor,t),tc=classKeyOf(t),support=tc==='healer'||skillOf(t)==='heal';const priority=t.team==='civilian'?38:u.kind==='captain'?16-Math.min(16,t.def):support?(hard?20:12):tc==='mage'?(hard?14:8):tc==='archer'&&hard?8:0;
   // v2.0.0 강화 AI (§6.3): focus the wounded, weigh the counter it will eat, riders and rogues love a flank.
   const wounded=t.maxHP?(1-t.hp/t.maxHP)*14:0,kill=t.hp<=f.damage?30:0,canHitBack=!kill&&t.team!=='civilian'&&Array.isArray(t.range)&&d>=t.range[0]&&d<=t.range[1]&&(t.atk||0)>0?strikeStats(s,t,actor).damage*.45:0;
   const side=(['cavalry','rogue'].includes(classKeyOf(u))&&flank(s,actor,t))?8:0;
   const score=f.damage+priority+kill+wounded-canHitBack+side+(classKeyOf(u)==='archer'||u.kind==='archer'?Math.min(d,3)*3:0)-cost*.3+recoveryValue(s,u,x,y)*.35-hz(x,y); if(!best||score>best.score)best={x,y,target:t.id,score,reason:`공격 가능 · ${t.team==='civilian'?'주민 위협':support?'지원 장수 견제':kill?'마무리':'유효 피해'} · 거리 ${d}`};
 }}
 if(best)return best;
 // Attack and the M02 escape objective always win over retreat. Only local, useful recovery.
 if(u.hp/u.maxHP<.5){const sites=[...reachable].map(([p,c])=>{const [x,y]=p.split(',').map(Number);return {x,y,c,value:recoveryValue(s,u,x,y)};}).filter(p=>p.value>0&&targets.some(t=>distance(p,t)<=3)).sort((a,b)=>b.value-a.value||a.c-b.c);if(sites.length)return {...sites[0],target:null,reason:'인근 보급 거점 확보'};}
 const objectives=s.units.filter(t=>alive(t)&&(hostile(s,u,t)||t.team==='civilian'&&s.turn>=missionOf(s).threatTurn));if(!objectives.length)return {x:u.x,y:u.y,target:null,reason:'대상 없음'};
 // Path distance respects blocked ruins and units; ignore occupancy only for strategic pursuit.
 const ranked=objectives.map(t=>({t,d:distance(u,t)-(u.kind==='captain'&&t.team==='civilian'?3:0)})).sort((a,b)=>a.d-b.d);const t=ranked[0].t;
 const mapDist=new Map([[key(t.x,t.y),0]]),q=[{x:t.x,y:t.y,c:0}];while(q.length){q.sort((a,b)=>a.c-b.c);const p=q.shift(),here=p.x===t.x&&p.y===t.y?1:pathCost(s,u,p.x,p.y);if(!Number.isFinite(here))continue; /* v2.6.0: the mover's own costs — no cavalry through forest, a forest is a whole turn on foot */for(const [dx,dy]of[[0,-1],[-1,0],[1,0],[0,1]]){const x=p.x+dx,y=p.y+dy,ter=terrainAt(x,y,s);if(!ter||!Number.isFinite(ter.cost))continue;const c=p.c+here,k=key(x,y);if(c<(mapDist.get(k)??Infinity)){mapDist.set(k,c);q.push({x,y,c});}}}
 let dest={x:u.x,y:u.y,score:Infinity};for(const [p,c]of reachable){const [x,y]=p.split(',').map(Number),d=mapDist.get(p)??1000;const score=d+c*.01+hz(x,y)*.25;if(score<dest.score)dest={x,y,score};}return {...dest,target:null,reason:`${t.name} 방향으로 지형 경로 이동`};
}
// v0.6 allied AI (D-055 M07–M08): allied troops keep their post (u.post, within u.leash tiles) and strike the best
// hostile target in reach; with no post they advance on the nearest foe. Missions may override (rules.planAllied).
// v0.10.0 allied orders (D-099, ACT4_DESIGN §7): allied troops marked `orderable` take an order from the legion —
// 「따르라」 keep within 2 tiles of the nearest hero and strike from there, 「지켜라」 hold the tile where the order was given and
// strike only from it, 「자유」 the mission's own plan (or the default advance). Orders last until changed.
export const ALLY_ORDERS={follow:'따르라',hold:'지켜라',free:'자유'};
export const canOrderAlly=(s,u)=>s?.screen==='battle'&&s.phase==='player'&&!s.narrative?.active&&!duelOpen(s)&&u?.team==='allied'&&!!u.orderable&&alive(u)&&!u.benched;
export function setAllyOrder(s,id,order){const u=findUnit(s,id);if(!canOrderAlly(s,u)||!ALLY_ORDERS[order])return false;u.order=order;if(order==='hold')u.orderPost={x:u.x,y:u.y};else delete u.orderPost;
 s.feedback.push({type:'guard',id:u.id,text:ALLY_ORDERS[order]});s.log.push(`${u.name}: 「${ALLY_ORDERS[order]}」 지시를 받았습니다.`);return true;}
function orderedPlan(s,u,reachable){if(u.order==='free')return null;const foes=s.units.filter(t=>alive(t)&&hostile(s,u,t)),heroes=s.units.filter(h=>h.team==='ally'&&alive(h)&&!h.benched);
 const lead=u.order==='follow'?heroes.sort((a,b)=>distance(u,a)-distance(u,b))[0]:null,post=u.order==='hold'?(u.orderPost||{x:u.x,y:u.y}):null;
 const ok=(x,y)=>post?x===post.x&&y===post.y:!lead||Math.abs(x-lead.x)+Math.abs(y-lead.y)<=2;let best=null;
 for(const [pos,cost] of reachable){const [x,y]=pos.split(',').map(Number);if(!ok(x,y))continue;const actor={...u,x,y};for(const t of foes){const d=distance(actor,t);if(d<u.range[0]||d>u.range[1])continue;const f=strikeStats(s,actor,t),score=f.damage+(t.hp<=f.damage?30:0)-cost*.3;if(!best||score>best.score)best={x,y,target:t.id,score,reason:`「${ALLY_ORDERS[u.order]}」 · ${t.name} 공격`};}}
 if(best)return best;const goal=post||lead;if(!goal)return null;let dest={x:u.x,y:u.y,score:Infinity};
 for(const [p,c] of reachable){const [x,y]=p.split(',').map(Number),d=Math.abs(x-goal.x)+Math.abs(y-goal.y),score=(lead&&d===0?9:d)+c*.01;if(score<dest.score)dest={x,y,score};}return {...dest,target:null,reason:`「${ALLY_ORDERS[u.order]}」`};}
export function planAllied(s,u){
 const reachable=movement(s,u).costs;if(u.orderable&&u.order){const o=orderedPlan(s,u,reachable);if(o)return o;}const custom=rulesOf(s)?.planAllied?.(s,u,reachable);if(custom)return custom;
 const post=u.post,leash=u.leash??0,ok=(x,y)=>!post||Math.abs(x-post.x)+Math.abs(y-post.y)<=leash;
 const foes=s.units.filter(t=>alive(t)&&hostile(s,u,t));let best=null;
 for(const [pos,cost] of reachable){const [x,y]=pos.split(',').map(Number);if(!ok(x,y))continue;const actor={...u,x,y};for(const t of foes){const d=distance(actor,t);if(d<u.range[0]||d>u.range[1])continue;const f=strikeStats(s,actor,t);const score=f.damage+(t.hp<=f.damage?30:0)-cost*.3;if(!best||score>best.score)best={x,y,target:t.id,score,reason:`대열 유지 · ${t.name} 공격`};}}
 if(best)return best;
 if(post){let dest={x:u.x,y:u.y,score:Infinity};for(const [p,c] of reachable){const [x,y]=p.split(',').map(Number),d=Math.abs(x-post.x)+Math.abs(y-post.y);if(d+c*.01<dest.score)dest={x,y,score:d+c*.01};}return {...dest,target:null,reason:'명령대로 대열 유지'};}
 if(!foes.length)return {x:u.x,y:u.y,target:null,reason:'대상 없음'};
 const t=foes.sort((a,b)=>distance(u,a)-distance(u,b))[0];let dest={x:u.x,y:u.y,score:distance(u,t)};for(const [p] of reachable){const [x,y]=p.split(',').map(Number),d=Math.abs(x-t.x)+Math.abs(y-t.y);if(d<dest.score)dest={x,y,score:d};}return {...dest,target:null,reason:`${t.name} 방향으로 전진`};
}
export function advanceEnemy(s){
 if(s.screen!=='battle'||s.phase!=='enemy'||s.narrative?.active)return false;s.feedback=[];
 if(s.enemyIndex<s.enemyQueue.length){const u=findUnit(s,s.enemyQueue[s.enemyIndex++]);if(!u||!alive(u))return true;if(u.team==='enemy'&&u.dazed===s.turn){s.feedback.push({type:'status',id:u.id,status:'debuff',text:'그림자 군무'});s.log.push(`${u.name}: 그림자에 휘말려 이번 턴에 움직이지 못합니다.`);return true;}if(u.status?.confuse){confusedAct(s,u);checkOutcome(s);afterBattleEvents(s);return true;}const p=u.team==='allied'?planAllied(s,u):planEnemy(s,u);let path=pathTo(s,u,p.x,p.y),shots=[],stopped=false;
  if(u.team==='enemy'&&path&&s.traps?.length){const stop=caltropStop(s,u,path);if(stop<path.length-1){path=path.slice(0,stop+1);p.x=path.at(-1).x;p.y=path.at(-1).y;u.caltrop=true;}}
  if(u.team==='enemy'&&path&&path.length>1&&s.units.some(a=>a.team==='ally'&&a.overwatch&&alive(a))){const start={x:u.x,y:u.y},mark=s.feedback.length,stop=overwatchStop(s,u,path,(a,e)=>{s.feedback.push({type:'class',action:'overwatch-fire',id:a.id,target:e.id,text:'경계 사격',at:{x:e.x,y:e.y}});const r=damage(s,a,e,'attack');if(r.hit)awardXP(s,a,BALANCE.attackXP+(!alive(e)?BALANCE.killXP:0),`${e.name} 경계 사격`,foeLv(e));return r;});
   shots=s.feedback.splice(mark);u.x=start.x;u.y=start.y;if(stop<path.length-1){stopped=true;path=path.slice(0,stop+1);p.x=path.at(-1).x;p.y=path.at(-1).y;}}
  const held=blockadeHolds(s,u);
  if(path){u.x=p.x;u.y=p.y;if(path.length>1)s.feedback.push({type:'move',id:u.id,path});}s.feedback.push(...shots);
  if(held&&path&&path.length>1){const a=findUnit(s,s.blockade.by);if(a&&alive(a)){s.feedback.push({type:'class',action:'overwatch-fire',id:a.id,target:u.id,text:'퇴로 봉쇄',at:{x:u.x,y:u.y}});const r=damage(s,a,u,'attack');if(r.hit)awardXP(s,a,BALANCE.attackXP+(!alive(u)?BALANCE.killXP:0),`${u.name} 퇴로 봉쇄`,foeLv(u));if(!alive(u)){checkOutcome(s);afterBattleEvents(s);return true;}if(p.target&&!validTarget(s,u,findUnit(s,p.target)))p.target=null;}}
  if(u.caltrop){delete u.caltrop;const n=Math.min(6,u.hp),fromHP=u.hp;u.hp-=n;s.feedback.push({type:'hit',id:u.id,text:`마름쇠 −${n}`,fromHP,toHP:u.hp,damage:n});s.log.push(`${u.name}: 마름쇠를 밟고 멈췄습니다 (${n} 피해).`);if(!alive(u)){dropSupply(s,u);s.feedback.push({type:'death',id:u.id,text:'FALLEN'});checkOutcome(s);afterBattleEvents(s);return true;}if(p.target&&!validTarget(s,u,findUnit(s,p.target)))p.target=null;}
  if(stopped){s.log.push(`${u.name}: 경계 사격에 발이 묶였습니다.`);if(!alive(u)){checkOutcome(s);afterBattleEvents(s);return true;}if(p.target&&!validTarget(s,u,findUnit(s,p.target)))p.target=null;}
  s.log.push(`AI · ${u.name}: ${p.reason}.`);if(p.target){const t=findUnit(s,p.target);const r=strikeWithPattern(s,u,t,'attack');const hundred=r.victim.hundred===s.turn&&hostile(s,r.victim,u); /* v0.10.1 A Hundred Counters (Dario's ④): every blow answered, at any range, +30% */
   if((t.team==='ally'||t.team==='allied'||t.team==='enemy')&&alive(r.victim)&&(validTarget(s,r.victim,u)||hundred)){const counter=damage(s,r.victim,u,'attack',true,hundred?{scale:1.3}:null);if(counter.hit)awardXP(s,r.victim,!alive(u)?BALANCE.attackXP+BALANCE.killXP:10,`${u.name} 반격`,foeLv(u));
   // v0.9.1 Sword Saint (Dario, tier 2): in Riposte he strikes back twice.
   if(r.victim.id==='dario'&&(r.victim.classTier||1)>=2&&r.victim.riposte&&alive(r.victim)&&alive(u)&&(validTarget(s,r.victim,u)||hundred)){const again=damage(s,r.victim,u,'attack',true,hundred?{scale:1.3}:null);if(again.hit)awardXP(s,r.victim,!alive(u)?BALANCE.attackXP+BALANCE.killXP:10,`${u.name} 두 번째 반격`,foeLv(u));}}
   if(alive(u))followUp(s,u,r.victim,'attack');}
  checkOutcome(s);afterBattleEvents(s);return true;
 }
 s.turn++;s.phase='player';s.enemyQueue=[];s.enemyIndex=0;
 for(const u of s.units.filter(u=>u.team==='ally')){u.shadowBonus=u.id==='kai'&&!u.hitThisTurn?1:0;u.hitThisTurn=false;u.ward=false;u.guardTarget=null;u.guarding=false;u.guardUsed=false;u.moved=false;u.acted=false;if(u.chargeRun)u.chargeRun=0;if(u.riposte)u.riposte=false;if(u.sanctuary)u.sanctuary=false;if(u.brace)u.brace=false;}
 expireClassEffects(s);expireTactics(s);statusAge(s,'enemy');
 if(s.missionId===1&&s.turn===2)s.log.push('북쪽 숲에서 발소리가 들립니다. TURN 3에 북서·북동 모서리로 산적 2명이 진입합니다.');
 if(s.turn>=3&&!s.reinforced&&missionOf(s).reinforcements.length){for(const e of missionOf(s).reinforcements){let pos={x:e.x,y:e.y};if(at(s,pos.x,pos.y)){const free=[];for(let y=0;y<missionOf(s).height;y++)for(let x=0;x<missionOf(s).width;x++)if(!at(s,x,y)&&Number.isFinite(terrainAt(x,y,s).cost))free.push({x,y});free.sort((a,b)=>distance(a,e)-distance(b,e));pos=free[0];}{const nu={...structuredClone(e),...pos,team:'enemy',maxHP:e.hp,mp:0,maxMP:0,mag:0,spawnTurn:s.turn};s.units.push(nu);scaleTroop(s,nu,missionOf(s));}s.feedback.push({type:'spawn',id:e.id,text:'REINFORCEMENT'});}s.reinforced=true;s.log.push('적 증원 2명 출현. 이번 Player Phase 동안 먼저 대응할 수 있습니다.');}
 riseLastOrder(s);rulesOf(s)?.onTurnStart?.(s);checkDuelEvents(s); /* v2.1: a pair already side by side */
 ageFires(s);burnUnits(s,'ally');poisonTick(s,'legion');
 // v0.8.1 treasures: the Flame Reliquary (HP) and the Mana Ring (MP) each player phase.
 for(const u of s.units.filter(u=>u.team==='ally'&&alive(u))){const hp=Math.min(fx(s,u,'reliquary'),u.maxHP-u.hp),mp=Math.min(fx(s,u,'mana'),u.maxMP-u.mp);if(hp>0){u.hp+=hp;s.feedback.push({type:'heal',id:u.id,text:`+${hp}`,toHP:u.hp});}if(mp>0){u.mp+=mp;s.feedback.push({type:'heal',id:u.id,resource:'mp',text:`+${mp} MP`});}}
 for(const u of s.units.filter(u=>u.team==='ally'&&alive(u)&&u.status?.confuse)){confusedAct(s,u);u.moved=true;u.acted=true;}
 if(s.missionId===1&&s.turn===4)s.log.push('가르: “피난민을 잡아라!” 다음 TURN 5부터 산적이 주민을 직접 공격합니다.');
 applyTerrainRecovery(s);
 if(s.missionId===3&&!missionOf(s).v200)escortCivilians(s);
 checkOutcome(s);afterBattleEvents(s);
 s.log.push(`TURN ${s.turn} · PLAYER PHASE${s.turn>=(missionOf(s).threatTurn??5)&&s.units.some(u=>u.team==='civilian'&&alive(u)&&!u.rescued)?' · 주민이 직접 공격받습니다!':''}`);return true;
}
export function checkOutcome(s){
 if(s.outcome)return s.outcome;
 const civ=s.units.filter(u=>u.team==='civilian'),heroes=s.units.filter(u=>u.team==='ally');
 if(heroes.every(u=>!alive(u)))finish(s,'defeat','모든 장수가 전투불능입니다.');
 else if(rulesOf(s))rulesOf(s).checkOutcome(s,finish);
 else if(s.missionId===2){const boss=findUnit(s,'boss');if(boss.rescued||boss.hp<=0||boss.y===0||s.turn>8||s.units.filter(u=>u.team==='enemy').every(u=>!alive(u)))finish(s,'victory',boss.rescued?'포로와 보급로 진술 확보.':'추격 종료. 상자의 흔적은 남았지만 진술은 얻지 못했습니다.');}
 else if(s.missionId===3){const saved=civ.filter(c=>c.rescued).length;if(s.turn>10)finish(s,'defeat','제한 10턴 안에 철수하지 못했습니다.');else if(saved>0&&heroes.filter(alive).every(u=>u.y<=2)){setStoryFlag(s,'mission_03_bridge_held');setStoryFlag(s,'mission_03_refugees_saved',saved);finish(s,'victory',`${saved}/2 주민 구조, 생존 장수 철수 완료.`);}else if(civ.every(c=>c.hp<=0))finish(s,'defeat','구조와 안전한 철수를 제한 턴 안에 완료하지 못했습니다.');}
 else if(civ.some(c=>c.hp<=0))finish(s,'defeat','주민을 잃어 필수 구출 목표를 달성할 수 없습니다.');
 else if(civ.every(c=>c.rescued)&&findUnit(s,'boss').hp<=0)finish(s,'victory','두 주민이 무사히 탈출했고 가르를 격파했습니다.');
 return s.outcome;
}
function finish(s,outcome,reason){
 s.outcome=outcome;s.screen='result';s.reason=reason;s.undo={};
 if(outcome==='victory')for(const u of s.units.filter(u=>u.team==='ally'&&alive(u)))awardXP(s,u,BALANCE.clearXP,rulesOf(s)?.clearLabel||'마을 구출 완수');
 const result={missionId:s.missionId,practice:s.practice,outcome,turn:s.turn,rescued:s.units.filter(u=>u.team==='civilian'&&u.rescued).length,allAlive:s.units.filter(u=>!u.benched&&u.team==='ally').every(alive),swift:s.turn<=missionOf(s).par,potential:findUnit(s,'eric').clues.includes("Guardian’s Oath"),seed:s.initialSeed,heroes:s.units.filter(u=>u.team==='ally').map(u=>({id:u.id,level:u.level,earnedXP:u.earnedXP,clues:[...u.clues]}))};
 s.campaign.results.push(result);s.campaign.results=s.campaign.results.slice(-30);
 if(outcome==='victory')rulesOf(s)?.beforeCommit?.(s);
 if(outcome==='victory'&&missionOf(s).skirmish)commitSkirmish(s);
 else if(outcome==='victory'){if(!s.practice){commitEconomyReward(s);commitRecords(s);s.campaign.clears++;s.campaign.completed.push(s.missionId);s.campaign.heroes=structuredClone(s.units.filter(u=>u.team==='ally'));s.officerPromotions=autoPromoteOfficers(s);setStoryFlag(s,`mission_0${s.missionId}_completed`);if(s.missionId===1){setStoryFlag(s,'royal_supply_evidence');setStoryFlag(s,'mission_01_civilians_rescued',2);}}}
 if(outcome==='victory'&&s.missionId===3&&!s.practice){const m=s.campaign.tacticalMemory,prior=s.stageStart?.campaign.tacticalMemory||{},did=k=>(m[k]||0)>(prior[k]||0);if(did('guard_eric_sain')&&(did('kai_rescue')||did('kai_bypass'))&&(did('sain_rescue')||did('sain_heal'))){s.campaign.bonds.erik_kai=true;setStoryFlag(s,'bond_erik_kai');enqueueStory(s,'3:bond');}}
 if(outcome==='victory')rulesOf(s)?.afterVictory?.(s);
 // v0.8.1 hidden objective (숨은 전과): tested on this battle's record; a cleared mission's practice can still win it once.
 if(outcome==='victory'&&!missionOf(s).skirmish){const got=checkFeat(s);if(got)result.feat=got;}
 afterBattleEvents(s);
 s.log.push(`${outcome==='victory'?'VICTORY':'DEFEAT'} · ${reason}`);
}
export function replay(s,fresh=false){
 let campaign=structuredClone(s.campaign);
 if(s.outcome==='defeat'&&s.stageStart){campaign=structuredClone(s.stageStart.campaign);campaign.results=structuredClone(s.campaign.results);if(s.campaign.dialogueMemory)campaign.dialogueMemory=structuredClone(s.campaign.dialogueMemory);}
 if(fresh){const initial=newGame(s.initialSeed,null,s.missionId);initial.campaign=campaign;initial.economy=structuredClone(campaign.economy);initial.practice=true;initial.narrative.seen=campaign.dialogueMemory?.seen||[];initial.narrative.history=campaign.dialogueMemory?.history||[];return initial;}
 return newGame(s.initialSeed,campaign,s.missionId);
}

export function restartStage(s){if(!['battle','result'].includes(s.screen))return null;if(s.stageStart){const initial=structuredClone(s.stageStart);initial.stageStart=structuredClone(s.stageStart);initial.narrative.seen=[...s.narrative.seen];initial.narrative.history=structuredClone(s.narrative.history);return initial;}const initial=newGame(s.initialSeed,structuredClone(s.campaign),s.missionId);initial.screen='deployment';return initial;}

export function nextMission(s){if(s.outcome!=='victory'||s.missionId>=LAST_MISSION||!s.campaign.completed.includes(s.missionId))return null;return newGame(s.initialSeed+1,structuredClone(s.campaign),s.missionId+1);}
function escortCivilians(s){for(const c of s.units.filter(u=>u.team==='civilian'&&alive(u))){if(!s.units.some(u=>u.team==='ally'&&alive(u)&&distance(u,c)===1))continue;const options=[[0,-1],[-1,0],[1,0]].map(([dx,dy])=>({x:c.x+dx,y:c.y+dy})).filter(p=>terrainAt(p.x,p.y,s)&&Number.isFinite(terrainAt(p.x,p.y,s).cost)&&!at(s,p.x,p.y));options.sort((a,b)=>a.y-b.y||Math.abs(a.x-5.5)-Math.abs(b.x-5.5));if(options.length){const p=options[0];c.x=p.x;c.y=p.y;s.log.push(`${c.name} 호위 이동.`);if(c.y<=2){c.rescued=true;setStoryFlag(s,'mission_03_escorted');}}}}
// Fire tactics (v0.4 benchmark pass): Fire Bolt ignites grass/forest/village for two turns.
// Units standing in fire at the start of their side's phase take 10% max HP (min 3), never lethal.
// v2.6.0 (D-152): the level the EXP is measured against — the foe(s) struck; a non-enemy target (an allied unit, an object) falls back to the battle's average
function foeLv(...foes){const l=foes.filter(f=>f&&f.team==='enemy'&&Number.isFinite(f.level)).map(f=>f.level);return l.length?l.reduce((a,b)=>a+b,0)/l.length:null;}
function ignite(s,victim,hit){const {x,y}=victim,t=terrainAt(x,y,s);if(lightSpellFire(s,x,y,hit)){s.feedback.push({type:'ignite',id:victim.id,text:'FIRE'});s.log.push(`${t.ko||t.name}에 불길이 번졌습니다. 2턴 동안 그 위에서 턴을 시작하면 화상(${s.burnHeat[key(x,y)]})을 입습니다.`);}}
function ageFires(s){if(!s.burning)return;for(const k of Object.keys(s.burning)){s.burning[k]--;if(s.burning[k]<=0){delete s.burning[k];if(s.burnHeat)delete s.burnHeat[k];}}}
function burnUnits(s,team){if(!s.burning)return;for(const u of s.units.filter(u=>u.team===team&&alive(u)&&s.burning[key(u.x,u.y)])){const heat=s.burnHeat?.[key(u.x,u.y)],n=Math.min(u.hp-1,heat??Math.max(3,Math.floor(u.maxHP*.1))); /* v2.6.1: a spell's fire burns for 20% of its hit; M20's burning houses keep their old burn */if(n<=0)continue;const fromHP=u.hp;u.hp-=n;s.feedback.push({type:'hit',id:u.id,text:`🔥 −${n}`,fromHP,toHP:u.hp,damage:n});s.log.push(`${u.name}: 불길에 ${n} 피해.`);}}
// ---------- v0.8.0 「전술」 (D-073) ----------
// The new skills and the targeted tools. Damage goes through damage() so guards, criticals and feedback are unchanged.
function performTactic(s,u,mode,target){
 const r=applyTactic(s,u,target,mode,(a,t,m,o)=>{const hit=damage(s,a,t,m,false,o);return hit;});if(!r.ok)return r;if(skillByMode(mode)?.slot===3)cutIn(s,u,'third');
 consumeAction(s,u);const tool=isToolMode(mode),t=findUnit(s,typeof target==='object'?target?.id:target);
 if(r.tried.some(v=>v.id==='boss'))enqueueStory(s,`${s.missionId}:encounter`);
 // One area strike earns what one attack earns (one kill bonus at most), so area skills do not soak up the party's EXP.
 if(r.struck.length&&r.struck.some(v=>v.team!=='ally'))awardXP(s,u,BALANCE.attackXP+(r.kills?BALANCE.killXP:0),`${mode.startsWith('tool:')?'투척':'스킬'} 명중`,foeLv(...r.struck.filter(v=>v.team!=='ally')));else if(!tool&&!(mode==='purify'&&t&&hostile(s,u,t)))awardXP(s,u,20,'전술 스킬'); /* v0.9.3: purifying a foe earns nothing */
 if(r.counter&&alive(r.counter)&&validTarget(s,r.counter,u)&&!counterBlocked(s,r.counter)&&!fx(s,u,'silence'))damage(s,r.counter,u,'attack',true);
 // Mission hooks: a skill strike or a bomb counts as an attack on each target it was aimed at (hit or miss, like attacks).
 if(r.tried.length)for(const v of r.tried)rulesOf(s)?.onAction?.(s,u,'attack',v);else rulesOf(s)?.onAction?.(s,u,mode,t||null);
 checkOutcome(s);afterBattleEvents(s);return {ok:true};
}
// A confused unit does not move: it strikes the nearest unit in its reach, friend or foe (civilians and objects aside).
function confusedAct(s,u){const opts=s.units.filter(t=>t!==u&&alive(t)&&['ally','allied','enemy'].includes(t.team)&&distance(u,t)>=u.range[0]&&distance(u,t)<=u.range[1]).sort((a,b)=>distance(u,a)-distance(u,b)||a.hp-b.hp);
 const t=opts[0];s.log.push(`${u.name}: [${STATUS_KO.confuse}] ${t?`${t.name}을(를) 공격합니다`:'제자리에서 헤맵니다'}.`);if(!t)return;const r=damage(s,u,t,'attack');
 if(alive(r.victim)&&hostile(s,r.victim,u)&&validTarget(s,r.victim,u)&&!counterBlocked(s,r.victim))damage(s,r.victim,u,'attack',true);}
// Provoke: this enemy phase the unit goes for the hero who provoked it.
function provokedPlan(s,u,reachable){if(!u.provokedBy||u.provokedBy.turn!==s.turn)return null;const p=findUnit(s,u.provokedBy.id);if(!p||!alive(p))return null;
 let best=null;for(const [pos,c] of reachable){const [x,y]=pos.split(',').map(Number),d=Math.abs(x-p.x)+Math.abs(y-p.y);if(d>=u.range[0]&&d<=u.range[1]&&(!best||c<best.c))best={x,y,c};}
 if(best)return {x:best.x,y:best.y,target:p.id,reason:`도발에 넘어가 ${p.name}을(를) 노림`};
 let near={x:u.x,y:u.y,d:distance(u,p)};for(const [pos] of reachable){const [x,y]=pos.split(',').map(Number),d=Math.abs(x-p.x)+Math.abs(y-p.y);if(d<near.d)near={x,y,d};}return {x:near.x,y:near.y,target:null,reason:`도발에 넘어가 ${p.name}에게 다가감`};}

