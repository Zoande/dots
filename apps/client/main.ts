import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './style.css';
import {loadAtlas} from '../../packages/world/atlas';
import {playable} from '../../packages/world/types';
import {march,completion} from '../../packages/game-core/formation';
import {RULES} from '../../packages/game-core/model';
import {MapView} from './render/map';
import {countryColor} from './render/scene';
import {Connection,api} from './connection';
import {el,icon,shell,modal,notice,message} from './ui/shell';
import {Lobby,flag} from './ui/lobby';
import {Orders,duration} from './ui/orders';
shell();
async function start(){
 const atlas=await loadAtlas(async n=>{const r=await fetch('/world/'+n);if(!r.ok)throw Error('World download failed');return r.arrayBuffer()});
 const view=new MapView(atlas,el('stage')),conn=new Connection(atlas.id);
 const renderChoice=()=>new URLSearchParams(location.search).get('renderer')==='canvas'||localStorage.getItem('dots-renderer')==='canvas';
 await view.renderer(renderChoice());view.start();document.fonts.ready.then(()=>view.dirty());
 const lobby=new Lobby(view,async(country?:number)=>{
   if(!conn.online)await conn.connect();
   if(country!==undefined&&conn.country===null)await conn.send({type:'claim',country});
 });
 const orders=new Orders(view,conn);
 const countryName=(id:number)=>atlas.world.countries.find(c=>c.id===id)?.name??'Neutral';
 let selectedArmy:number|null=null,selected:number|null=null,previousCountry:number|null=null,clockOffset=0;
 function details(){
   const p=selected===null?undefined:atlas.provinces.get(selected),g=p&&conn.state?.garrisons[p.id],box=el('context');
   const army=conn.state?.armies.find(a=>a.id===selectedArmy);
   if(army){
     const target=army.objective===null?'Field position':atlas.provinces.get(army.objective)!.name;
     const finish=army.troops.reduce((latest,t)=>Math.max(latest,completion(army.tracks[t.track],t.release,army.objective===null?t.row*RULES.spacing:0)),0);
     box.hidden=false;box.innerHTML='<button class="tool close" aria-label="Close army details">'+icon('x')+'</button><span class="eyebrow">'+icon('flag')+countryName(army.owner)+'</span><h3>Army '+army.id+'</h3><div class="detail-line"><b>'+army.troops.length+' troops</b><span>'+army.queue.length+' queued</span></div><p>'+target+' · '+(finish<=conn.now?'Holding position':'Arrival in '+duration((finish-conn.now)/1000))+'</p>';
     box.querySelector('button')!.onclick=()=>{selectedArmy=null;selected=null;box.hidden=true};return;
   }
   if(!p||!g||view.state.lobby){box.hidden=true;return}
   box.hidden=false;
   const terrain=p.terrain==='land'?'Plains':p.terrain==='city'?'City':'Mountain';
   box.innerHTML='<button class="tool close" aria-label="Close province details">'+icon('x')+'</button><span class="eyebrow">'+icon('map-pin')+terrain+'</span><h3>'+p.name+'</h3><div class="detail-line"><b>'+countryName(g.owner)+'</b><span>'+g.count+' troops</span></div><p>'+(view.state.reserved.has(p.id)?'Reserved starting territory':g.owner?(p.terrain==='city'?'2 troops / hour':'1 troop / hour')+(g.next?' · Next in '+duration(Math.max(0,(g.next-conn.now)/1000)):' · Production paused'):'Neutral garrison')+(p.terrain==='mountain'?' · +50% defense':'')+'</p>';
   box.querySelector('button')!.onclick=()=>{selected=null;box.hidden=true;view.state.selected=null;view.dirty()};
 }
 orders.onArmy=id=>{selectedArmy=id;details()};
 orders.onPick=id=>{
   selectedArmy=null;
   if(view.state.lobby){
     const c=playable(atlas.world).find(c=>c.id===atlas.provinces.get(id)?.historical&&!lobby.claimed.includes(c.id));if(c)lobby.select(c);return;
   }
   selected=id;view.state.selected=id;view.dirty();details();
 };
 function home(){if(conn.country){const c=atlas.world.countries.find(c=>c.id===conn.country)!;view.focus(atlas.provinces.get(c.capital)!.center,680)}else view.overview()}
 conn.onStatus=s=>{el('status').textContent=s};
 conn.onChange=p=>{
   const r=conn.state!;clockOffset=p.epoch-Date.now();view.sync(p.epoch,conn.zone);
   const state=view.state;state.lobby=conn.country===null;
   lobby.claimed=r.seats.map(s=>s.country);
   const blocked=new Set<number>();
   for(const c of playable(atlas.world).filter(c=>!lobby.claimed.includes(c.id))){blocked.add(c.capital);atlas.provinces.get(c.capital)!.neighbors.forEach(n=>blocked.add(n))}
   for(const c of playable(atlas.world).filter(c=>lobby.claimed.includes(c.id)))blocked.delete(c.capital);
   state.reserved=blocked;
   if(p.type==='baseline'||Object.keys(p.garrisons).length){
     for(const [id,g] of Object.entries(r.garrisons)){state.owners[+id]=g.owner;state.counts[+id]=g.count}view.dirty();
   }
   if(p.type==='delta')for(const e of p.impacts)state.impacts.push({p:e.p,born:performance.now()});
   el('lobby').hidden=!state.lobby;el('dispatch').hidden=state.lobby||!!r.seats.find(s=>s.country===conn.country)?.eliminated;
   el('identity').hidden=state.lobby;el('layer').textContent=state.lobby?'Historical atlas':'Territory control';
   el('stage').classList.toggle('playing',!state.lobby);
   if(state.lobby){if(p.type==='baseline'||Object.keys(p.garrisons).length)lobby.draw()}
   else{
     const mine=Object.values(r.garrisons).filter(g=>g.owner===conn.country);
     const units=mine.reduce((sum,g)=>sum+g.count,0)+r.armies.filter(a=>a.owner===conn.country).reduce((sum,a)=>sum+a.troops.length,0);
     el('identity').innerHTML=flag(conn.country!)+'<span><b>'+countryName(conn.country!)+'</b><small>'+(r.seats.find(s=>s.country===conn.country)?.eliminated?'Spectating':mine.length+' provinces · '+units+' troops')+'</small></span>';
     if(previousCountry!==conn.country){home();state.selected=null;selected=null;view.dirty()}details();
   }previousCountry=conn.country;
 };
 view.onFrame=()=>{
   const state=view.state;state.impacts=state.impacts.filter(e=>performance.now()-e.born<600);
   state.troops=[];
   for(const a of conn.state?.armies??[]){
     const color=countryColor(a.owner),now=conn.now;
     for(const t of a.troops)if(t.born<=now){
       const {p}=march(a.tracks[t.track],t,now,a.objective===null?t.row*RULES.spacing:0);t.p=p;state.troops.push({id:t.id,p,color});
     }
   }
   el('needle').style.transform='rotate('+(-view.camera.yaw)+'rad)';
 };
 el('home').onclick=home;el('plus').onclick=()=>view.camera.zoomAtViewportCenter(.75);el('minus').onclick=()=>view.camera.zoomAtViewportCenter(1.33);
 const north=document.querySelector<HTMLElement>('.north')!;north.onclick=()=>{view.camera.yaw=0;view.camera.pitch=1.35};north.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')north.click()};
 el('guide').onclick=()=>modal('<span class="eyebrow">'+icon('compass')+' Field guide</span><h2>Map controls</h2><dl><dt>Move troops</dt><dd>Drag from your capital, garrison or army to a land coordinate.</dd><dt>Queue a destination</dt><dd>Hold Shift and click the next waypoint after an order.</dd><dt>Navigate</dt><dd>Drag open terrain or use WASD to pan. Scroll to zoom. Right-drag to rotate and tilt.</dd><dt>Capture</dt><dd>Reach the center, defeat its garrison and occupy it with a surviving troop.</dd></dl>');
 el('settings').onclick=()=>{
   modal('<span class="eyebrow">'+icon('settings-2')+' Preferences</span><h2>Map settings</h2><label>Renderer<select id="renderer"><option value="auto">Automatic · WebGPU preferred</option><option value="canvas">Canvas 2D</option></select></label><p class="intro" id="renderer-info"></p><p class="intro">World timezone · '+view.zone+'</p>'+(lobby.username?'<button class="secondary" id="logout">Sign out</button>':''));
   el<HTMLSelectElement>('renderer').value=renderChoice()?'canvas':'auto';el('renderer-info').textContent='Active renderer · '+view.mode;
   el<HTMLSelectElement>('renderer').onchange=async e=>{const value=(e.target as HTMLSelectElement).value;localStorage.setItem('dots-renderer',value);await view.renderer(value==='canvas');el('renderer-info').textContent='Active renderer · '+view.mode};
   if(lobby.username)el('logout').onclick=async()=>{await api('logout',{});conn.close();location.reload()};
 };
 async function getLobby(){
   const w=await api<{world:string;seats:number[];epoch:number;zone:string}>('world');
   if(w.world!==atlas.id)throw Error('World changed. Reload the page.');
   lobby.claimed=w.seats;lobby.draw();view.sync(w.epoch,w.zone);clockOffset=w.epoch-Date.now();el('status').textContent='World live';
 }
 await getLobby();const account=await api<{username:string|null}>('session');lobby.username=account.username;
 if(account.username)await conn.connect();lobby.draw();
 setInterval(()=>{if(!conn.online&&!lobby.username)getLobby().catch(()=>{el('status').textContent='Offline'})},15000);
 function clock(){el('clock').textContent=new Intl.DateTimeFormat('en-GB',{timeZone:view.zone,hour:'2-digit',minute:'2-digit',timeZoneName:'short'}).format(Date.now()+clockOffset)}
 clock();setInterval(clock,1000);
}
window.addEventListener('unhandledrejection',e=>notice(message(e.reason)));
start().catch(e=>{el('status').textContent='Offline';notice(message(e));el('enter').textContent='World unavailable'});
