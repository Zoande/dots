import {loadAtlas} from '../../packages/world/atlas';
import {Navigator,eta} from '../../packages/navigation/route';
import type {Point} from '../../packages/world/types';
const nav=loadAtlas(async n=>(await fetch('/world/'+n)).arrayBuffer()).then(a=>new Navigator(a));
self.onmessage=async({data}:{data:{seq:number;start:Point;end:Point;blocked:number[]}})=>{
 try{const n=await nav,path=n.route(data.start,data.end,new Set(data.blocked));self.postMessage({seq:data.seq,path,seconds:eta(n.atlas,path)})}
 catch(e){self.postMessage({seq:data.seq,error:e instanceof Error?e.message:'Unreachable destination'})}
};
