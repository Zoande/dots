import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {diskAtlas} from '../world/load';
import {Navigator} from '../../packages/navigation/route';
import {seedGame,claim} from '../../packages/game-core/territory';
import {Simulation} from '../../packages/game-core/simulation';
import {issue} from '../../packages/game-core/orders';
import type {Point} from '../../packages/world/types';
const {values}=parseArgs({options:{troops:{type:'string',default:'5000'},seconds:{type:'string',default:'600'},seed:{type:'string',default:'23114'}}});
const count=Number(values.troops),seconds=Number(values.seconds);
if(!Number.isSafeInteger(count)||count<1||!Number.isSafeInteger(seconds)||seconds<1)throw Error('Use positive integral troop counts and seconds');
const atlas=await diskAtlas(),game=seedGame(atlas,0,Number(values.seed)),nav=new Navigator(atlas),sim=new Simulation(nav,game);
claim(atlas,game,'blue',2);claim(atlas,game,'red',1);
// Two converging armies in northern France. All changes are in memory.
const paris=atlas.provinces.get(27)!,other=atlas.provinces.get(paris.neighbors[0])!;
game.garrisons[other.id].owner=1;
for(const [id,owner,target] of [[27,2,other.center],[other.id,1,paris.center]] as [number,number,Point][]){
 game.garrisons[id].count=count;issue(nav,game,owner,{source:{kind:'province',id},target,percent:100,queue:false});
}
let clashes=0,peak=0;const start=performance.now();
for(let i=0;i<seconds;i++){
 const events=sim.tick();clashes+=events.filter(e=>e.kind==='clash').length;
 const active=game.armies.reduce((sum,a)=>sum+a.troops.filter(t=>t.status!=='pending').length,0);peak=Math.max(peak,active);
}
for(const a of game.armies)for(const t of a.troops)assert.notEqual(atlas.at(t.p),-1);
const time=performance.now()-start;
console.log(JSON.stringify({troopsPerSide:count,simulatedSeconds:seconds,peakEmitted:peak,combatEvents:clashes,wallSeconds:+(time/1000).toFixed(2),millisecondsPerTick:+(time/seconds).toFixed(2)},null,2));
