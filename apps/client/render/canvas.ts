import {project,paint,lit,water,countryColor,type Frame,type Surface} from './scene';
export class CanvasMap implements Surface {
  constructor(private ctx:CanvasRenderingContext2D){}
  draw(f:Frame){
    const c=this.ctx,ratio=c.canvas.width/f.width;c.setTransform(ratio,0,0,ratio,0,0);
    c.fillStyle=lit(water(f.day),1);c.fillRect(0,0,f.width,f.height);
    for(const p of f.atlas.world.provinces){
      const center=project(f,p.center);
      const color=paint(p,f.state);
      c.fillStyle=lit(color,f.day);
      if(p.terrain==='mountain'){
        const r=Math.max(4,70*f.height/f.camera.distance),g=c.createRadialGradient(center[0]-r/5,center[1]-r/3,0,...center,r);
        g.addColorStop(0,lit(color.map(v=>Math.min(1,v*1.14)) as typeof color,f.day));g.addColorStop(.58,lit(color.map(v=>v*.84) as typeof color,f.day));g.addColorStop(1,lit(color,f.day));c.fillStyle=g;
      }
      for(const ring of p.rings){
        c.beginPath();ring.forEach((v,i)=>{const q=project(f,v,f.atlas.height(v));if(i)c.lineTo(...q);else c.moveTo(...q)});c.closePath();c.fill();
        c.lineWidth=.6;c.strokeStyle=lit(color,f.day);c.stroke();
      }
    }
    for(const p of f.atlas.world.provinces.filter(p=>p.terrain==='city')){
      const [x,y]=project(f,p.center,f.atlas.height(p.center)),size=Math.min(12,2.4*f.height/f.camera.distance);
      if(size<1.2)continue;
      for(const [dx,dy,h] of [[-4,-3,3],[-1,-5,4.4],[2,-3,2.8]]){
        c.fillStyle='#827f70';c.fillRect(x+dx*size,y+dy*size,size*1.8,h*size);
        c.fillStyle=f.day>.4?'#ece2c6':'#eed49b';c.fillRect(x+dx*size,y+dy*size,size*1.8,size*.8);
      }
    }
    for(const t of f.state.troops){
      const [x,y]=project(f,t.p,f.atlas.height(t.p)+1),r=Math.max(.85,1.7*f.height/f.camera.distance);
      if(x< -r||y< -r||x>f.width+r||y>f.height+r)continue;
      c.beginPath();c.arc(x+1,y+1,r,0,2*Math.PI);c.fillStyle='#182a3155';c.fill();
      c.beginPath();c.arc(x,y,r,0,2*Math.PI);
      if(r>2){const g=c.createRadialGradient(x-r*.4,y-r*.5,0,x,y,r);g.addColorStop(0,'#fff6dd');g.addColorStop(.44,t.color);g.addColorStop(1,'#344140');c.fillStyle=g}else c.fillStyle=t.color;c.fill();
    }
  }
  dispose(){}
}
