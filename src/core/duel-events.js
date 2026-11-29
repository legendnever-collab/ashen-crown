// v2.1 일기토 이벤트 (D-118, TAVERN_WORLD_DESIGN §2): a hero beside a story-linked enemy lead starts the duel — after a
// move on the player's phase, or when the player's phase opens with the two already side by side. One time per pair and
// battle (s.duelEvents). The arena opens with 받는다 / 물러선다 (duel.js 'skip' = 물러선다).
import {DUEL_EVENTS} from '../data/duel-events-v210.js';
import {findUnit,alive,distance} from './rules.js';
import {startDuel,duelOpen} from './duel.js';
import {enqueueStory} from './narrative.js';
import {missionOf} from '../data/missions.js';

export const duelEventsOf=s=>missionOf(s)?.skirmish?[]:DUEL_EVENTS[s?.missionId]||[];
function duelCandidates(s,ev){
 if((s.duelEvents||[]).includes(ev.key)||s.turn<(ev.from||1)||ev.phase&&s.missionState?.phase!==ev.phase)return [];
 const foe=findUnit(s,ev.foe);
 if(!foe||foe.team!=='enemy'||!alive(foe)||foe.withdrawing||foe.withdrew)return [];
 return ev.heroes.map(id=>findUnit(s,id)).filter(h=>h&&h.team==='ally'&&alive(h));
}
export function fieldDuelHints(s){
 if(s.screen!=='battle'||s.phase!=='player'||s.outcome||duelOpen(s))return [];
 return duelEventsOf(s).flatMap(ev=>{
  const heroes=duelCandidates(s,ev);
  return heroes.length?[`${heroes.map(h=>h.name).join(' 또는 ')} ↔ ${findUnit(s,ev.foe).name}`]:[];
 });
}
// The event that would fire now for this hero (or any hero), or null.
export function pendingDuelEvent(s,heroId=null,destination=null){if(s?.screen!=='battle'||s.phase!=='player'||duelOpen(s)||s.outcome)return null;
 for(const ev of duelEventsOf(s)){const f=findUnit(s,ev.foe);
  const h=duelCandidates(s,ev).find(hero=>(!heroId||heroId===hero.id)&&distance(destination||hero,f)===1);
  if(h)return {ev,hero:h};}return null;}
// Fires the first ready event: the pair's words, then the arena. Returns the event key or null.
export function checkDuelEvents(s,heroId=null){const p=pendingDuelEvent(s,heroId);if(!p)return null;const {ev,hero}=p;
 if(!startDuel(s,hero.id,ev.foe,ev.key))return null;s.duelEvents=[...(s.duelEvents||[]),ev.key];if(ev.flag&&s.missionState)s.missionState[ev.flag]=true;
 delete s.undo?.[hero.id];enqueueStory(s,ev.key);return ev.key;}
