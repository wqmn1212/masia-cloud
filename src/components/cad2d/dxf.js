const rad = a => a * Math.PI / 180;
export const get = (e,k,d='') => e.p.find(pair=>pair[0]===k)?.[1] ?? d;
export const n = (e,k,d=0) => Number(get(e,k,d));
export function read(bytes) {
  let text = new TextDecoder().decode(bytes);
  if (text.startsWith('AutoCAD Binary') || /^AC10/.test(text)) throw Error('CAD에서 ASCII DXF 형식으로 다시 저장해 주세요.');
  if (text.includes('\uFFFD')) text = new TextDecoder(/ANSI_936/i.test(text)?'gbk':'euc-kr').decode(bytes);
  const lines=text.split(/\r\n|\n|\r/), model=[], blocks=new Map();
  let section='', block, poly, e;
  for(let i=0;i+1<lines.length;i+=2){
    const k=Number(lines[i]), v=lines[i+1].trim();
    if(k!==0){ if(e) e.p.push([k,v]); continue; }
    if(v==='SECTION'){ section=lines[i+3]?.trim(); block=null; poly=null; }
    if(v==='ENDSEC') section='';
    if(!['BLOCKS','ENTITIES'].includes(section)) continue;
    e={type:v,p:[]};
    if(v==='BLOCK'){ block=e; block.items=[]; continue; }
    if(v==='ENDBLK' && block){ blocks.set(get(block,2),block); block=null; continue; }
    if(v==='SEQEND'){poly=null;continue;}
    if(v==='VERTEX' && poly){ poly.vertices.push(e); continue; }
    if(v==='POLYLINE'){poly=e;poly.vertices=[];}
    if(v!=='SECTION') (block?.items || model).push(e);
  }
  const unitIndex=lines.findIndex(line=>line.trim()==='$INSUNITS');
  return {model,blocks,units:unitIndex>=0 && Number(lines[unitIndex+1])===70 ? Number(lines[unitIndex+2]) : 0};
}
function vertices(e){
  if(e.vertices) return e.vertices.map(v=>[n(v,10),n(v,20),n(v,42)]);
  const pts=[];
  for(const [k,v] of e.p){
    if(k===10) pts.push([+v,0,0]);
    if(pts.length && (k===20||k===42)) pts.at(-1)[k===20?1:2]=+v;
  }
  return pts;
}
function curve(x,y,r,h,start,end,angle=0){
  const pts=[], steps=Math.max(4,Math.ceil(Math.abs(end-start)*20));
  if(!Number.isFinite(steps)||steps>512) return [];
  for(let i=0;i<=steps;i++){
    const a=start+(end-start)*i/steps, u=r*Math.cos(a), v=h*Math.sin(a);
    pts.push([x+u*Math.cos(angle)-v*Math.sin(angle),y+u*Math.sin(angle)+v*Math.cos(angle)]);
  }
  return pts;
}
export function outline(e){
  const x=n(e,10), y=n(e,20), u=n(e,11), v=n(e,21), r=n(e,40);
  switch(e.type){
    case 'LINE':return [[x,y],[u,v]];
    case 'SOLID':case 'TRACE':return [[x,y],[u,v],[n(e,13),n(e,23)],[n(e,12),n(e,22)],[x,y]];
    case 'CIRCLE':return curve(x,y,r,r,0,2*Math.PI);
    case 'ARC':{const a=n(e,50),b=n(e,51);return curve(x,y,r,r,rad(a),rad(b<a?b+360:b));}
    case 'ELLIPSE':{const l=Math.hypot(u,v),a=n(e,41),b=n(e,42,2*Math.PI);return curve(x,y,l,l*r,a,b<a?b+2*Math.PI:b,Math.atan2(v,u));}
    case 'POLYLINE':case 'LWPOLYLINE':{
      const pts=vertices(e), out=[];
      if(pts.length && (n(e,70)&1)) pts.push(pts[0]);
      pts.forEach(([a,b,t],i)=>{
        out.push([a,b]); if(!t||!pts[i+1])return;
        const dx=pts[i+1][0]-a,dy=pts[i+1][1]-b,k=(1-t*t)/(4*t);
        const cx=a+dx/2-dy*k,cy=b+dy/2+dx*k,theta=Math.atan2(b-cy,a-cx),radius=Math.hypot(a-cx,b-cy);
        out.push(...curve(cx,cy,radius,radius,theta,theta+4*Math.atan(t)));
      });return out;
    }
    default:return [];
  }
}
export default function parseDxf(bytes){
  const {model,blocks,units}=read(bytes), paths=new Path2D(),labels=[], skipped=new Set();
  let left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity,budget=1000000;
  function include({x,y}){left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);}
  function draw(items,m,depth){
    for(const e of items){
      if(--budget<0) throw Error('도면이 너무 복잡합니다. 필요한 부분만 DXF로 내보내 주세요.');
      if(n(e,60) || n(e,67) || e.type==='ATTDEF') continue;
      const x=n(e,10), y=n(e,20),angle=n(e,50);
      if(['INSERT','DIMENSION'].includes(e.type)){
        const block=blocks.get(get(e,2));
        if(!block||depth>12){skipped.add(e.type);continue;}
        const local=e.type==='DIMENSION'?m:m.translate(x,y).rotate(angle).scale(n(e,41,1),n(e,42,1)).translate(-n(block,10),-n(block,20));
        if(n(e,70,1)>1||n(e,71,1)>1) skipped.add('배열 반복');
        draw(block.items,local,depth+1);continue;
      }
      if(['TEXT','MTEXT','ATTRIB'].includes(e.type)){
        const text=e.p.filter(([k])=>k===1||k===3).map(([,s])=>s).join('').replace(/\\P/g,' ').replace(/\\[A-Za-z][^;]*;/g,'').replace(/[{}]/g,'').replace(/%%c/gi,'Ø').replace(/%%d/gi,'°').replace(/%%p/gi,'±').replace(/\\U\+([a-f\d]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
        const t=m.translate(x,y).rotate(angle).scale(n(e,40,1));
        include(t.transformPoint({x:0,y:0}));include(t.transformPoint({x:text.length*.7,y:1})); labels.push({text,t});continue;
      }
      const pts=outline(e);if(!pts.length) skipped.add(e.type);
      budget-=pts.length;
      pts.forEach(([a,b],i)=>{const p=m.transformPoint({x:a,y:b});include(p);if(i)paths.lineTo(p.x,p.y);else paths.moveTo(p.x,p.y);});
    }
  }
  draw(model,new DOMMatrix(),0);
  if(!Number.isFinite(left+right+bottom+top)) throw Error('표시할 모델 공간 도형이 없습니다. CAD에서 블록을 분해한 뒤 ASCII DXF로 저장해 주세요.');
  return {paths,labels,units,skipped:[...skipped],cx:(left+right)/2,cy:(bottom+top)/2,w:right-left,h:top-bottom};
}