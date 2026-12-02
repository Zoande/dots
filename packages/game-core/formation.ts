import type {Atlas} from '../world/atlas';
import {distance,mix,type Point} from '../world/types';
import {Navigator,SPEED,travelCost} from '../navigation/route';
import {RULES,type Track,type Troop} from './model';
export const widthFor=(n:number)=>Math.min(n,RULES.rowLimit,Math.max(1,Math.round(RULES.rowLimit*(1-Math.exp(-Math.sqrt(n)/35)))));
export function makeTrack(atlas:Atlas,points:Point[]):Track{
 const costs=[0];
 for(let i=1;i<points.length;i++)costs.push(costs[i-1]+travelCost(atlas,points[i-1],points[i]));
 return {points,costs};
}
function clipped(atlas:Atlas,base:Point,offset:Point,blocked:ReadonlySet<number>){
 if(atlas.clear(base,offset,blocked))return offset;
 let lo=0,hi=1;
 for(let i=0;i<8;i++){const m=(lo+hi)/2;if(atlas.clear(base,mix(base,offset,m),blocked))lo=m;else hi=m}
 return mix(base,offset,lo*.93);
}
// Each column shares a validated track. A narrow corridor closes the lateral
// offset and a turn that blocks a flank draws that column back to the spine.
export function columns(nav:Navigator,path:Point[],width:number,blocked:ReadonlySet<number>,converge:boolean){
 const atlas=nav.atlas,spine=[path[0]];
 for(let i=1;i<path.length;i++){
   const length=distance(path[i-1],path[i]),n=Math.max(1,Math.ceil(length/20));
   for(let j=1;j<=n;j++)spine.push(mix(path[i-1],path[i],j/n));
 }
 const end=spine.at(-1)!;
 return Array.from({length:width},(_,col)=>{
   const offset=(col-(width-1)/2)*RULES.spacing;
   const points:Point[]=[spine[0]];
   for(let i=0;i<spine.length;i++){
     const base=spine[i],a=spine[Math.max(0,i-1)],b=spine[Math.min(spine.length-1,i+1)];
     const length=distance(a,b)||1;
     const lateral=offset*(converge?Math.min(1,distance(base,end)/(Math.abs(offset)*.85+8)):1);
     const target=clipped(atlas,base,[base[0]-(b[1]-a[1])/length*lateral,base[1]+(b[0]-a[0])/length*lateral],blocked);
     if(i && !atlas.clear(points.at(-1)!,target,blocked))points.push(spine[i-1],base);
     points.push(target);
   }
   return makeTrack(atlas,points);
 });
}
export function march(track:Track,t:Troop,now:number,stopBefore:number):{p:Point;done:boolean}{
 if(now<t.born)return {p:track.points[0],done:false};
 if(now<t.release)return {p:mix(track.points[0],track.points[1],(now-t.born)/Math.max(1,t.release-t.born)),done:false};
 const end=Math.max(track.costs[1],track.costs.at(-1)!-stopBefore);
 const cost=Math.min(end,track.costs[1]+(now-t.release)*SPEED/1000);
 let lo=1,hi=track.costs.length-1;
 while(lo<hi){const m=(lo+hi)>>1;if(track.costs[m]<cost)lo=m+1;else hi=m}
 const base=track.costs[lo-1],den=track.costs[lo]-base;
 return {p:mix(track.points[lo-1],track.points[lo],den?(cost-base)/den:1),done:cost>=end};
}
