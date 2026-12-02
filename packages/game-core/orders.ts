import {Navigator} from '../navigation/route';
import {distance,type Point} from '../world/types';
import {RULES,sendCount,type Game,type Army,type Order,type Troop} from './model';
import {columns,makeTrack,widthFor} from './formation';
import {refreshTimer,reservations} from './territory';
export function issue(nav:Navigator,g:Game,owner:number,order:Order){
 const {source,target,percent}=order,atlas=nav.atlas,blocked=reservations(atlas,g);
 if(!g.seats.some(s=>s.country===owner&&!s.eliminated))throw Error('Spectators cannot issue orders');
 const old=source.kind==='army'?g.armies.find(a=>a.id===source.id):undefined;
 const fort=source.kind==='province'?g.garrisons[source.id]:undefined;
 if((old?.owner??fort?.owner)!==owner)throw Error('You do not control this source');
 const candidates=old?.troops;
 const count=sendCount(candidates?.length??fort!.count,percent);
 const origin=old?old.troops[0].p:atlas.provinces.get(source.id)!.center;
 const targetProvince=atlas.provinces.get(atlas.at(target));
 const objective=targetProvince && distance(targetProvince.center,target)<=RULES.centerRadius?targetProvince.id:null;
 const end=objective===null?target:targetProvince!.center;
 if(old&&order.queue){
   if(old.queue.length>=RULES.queueLimit)throw Error('Order queue is full');
   nav.route(old.queue.at(-1)??old.target,end,blocked);
   old.queue.push(end);return old.id;
 }
 if(distance(origin,end)<.01&&!old)throw Error('Select a different destination');
 const path=nav.route(origin,end,blocked),width=widthFor(count);
 const tracks=columns(nav,path,width,blocked,objective!==null),troops:Troop[]=[];
 for(let i=0;i<count;i++){
   const col=i%width,row=Math.floor(i/width),rowSize=Math.min(width,count-row*width);
   const previous=candidates?.[i];
   const start=g.time+row*Math.max(RULES.rowMs,RULES.spacing/.049*1000);
   let born=start+RULES.rowMs*col/rowSize,release=start+RULES.rowMs,track=col;
   if(previous){
     // Moving detachments keep their identities and physical origin. The first
     // join is marched normally; only a garrison uses accelerated assembly.
     const column=tracks[col],link=nav.route(previous.p,column.points[1],blocked);
     track=tracks.length;tracks.push(makeTrack(atlas,[previous.p,...link,...column.points.slice(2)]));
     born=previous.status==='pending'?Math.max(previous.born,g.time):g.time;release=born;
   }
   troops.push({id:previous?.id??g.nextTroop+i,column:col,row,born,release,track,leg:0,progress:0,p:previous?.p??origin,status:born>g.time?'pending':'moving'});
 }
 const army:Army={id:g.nextArmy,owner,target:end,objective,queue:[],tracks,troops,arrived:0,arrivalGeneration:0,exposure:0};
 if(old){
   army.exposure=old.exposure*count/old.troops.length;old.exposure-=army.exposure;
   old.troops.splice(0,count);
   if(!old.troops.length)g.armies=g.armies.filter(a=>a!==old);
 }else{
   fort!.count-=count;if(!fort!.count)fort!.damage=0;refreshTimer(atlas,g,source.id);g.nextTroop+=count;
 }
 g.nextArmy++;g.armies.push(army);return army.id;
}
