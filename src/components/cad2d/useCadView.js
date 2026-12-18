import {useState,useRef,useLayoutEffect} from 'react';
const initial={x:0,y:0,z:1};
export default function useCadView(w,h){
  const frame=useRef(null),drag=useRef(null);
  const [view,setView]=useState(initial),[size,setSize]=useState({width:1,height:1});
  const [active,setActive]=useState(false),[points,setPoints]=useState([]);
  const scale=.94*view.z*Math.min(size.width/(w||1),size.height/(h||1));
  const cx=size.width/2+view.x,cy=size.height/2+view.y;
  function zoom(f,x=0,y=0){
    setView(old=>{const z=Math.max(.05,Math.min(2000,old.z*f));return {z,x:x+(old.x-x)*z/old.z,y:y+(old.y-y)*z/old.z};});
  }
  useLayoutEffect(()=>{
    const el=frame.current;
    const observer=new ResizeObserver(()=>setSize({width:el.clientWidth,height:el.clientHeight}));observer.observe(el);
    const wheel=e=>{e.preventDefault();const r=el.getBoundingClientRect();zoom(e.deltaY<0?1.25:.8,e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2);};
    el.addEventListener('wheel',wheel,{passive:false});
    return ()=>{observer.disconnect();el.removeEventListener('wheel',wheel);};
  },[]);
  const events={
    onPointerDown(e){if(!e.isPrimary || e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,view};},
    onPointerMove(e){const d=drag.current;if(d?.id!==e.pointerId)return;
      const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!d.moved && Math.hypot(dx,dy)<4)return;
      d.moved=true;setView({...d.view,x:d.view.x+dx,y:d.view.y+dy});},
    onPointerUp(e){const d=drag.current;if(d?.id!==e.pointerId)return;drag.current=null;
      if(!active||d.moved)return;
      const r=e.currentTarget.getBoundingClientRect(),p={x:(e.clientX-r.left-cx)/scale,y:(e.clientY-r.top-cy)/scale};
      setPoints(old=>old.length===1?[old[0],p]:[p]);},
    onPointerCancel(){drag.current=null;}
  };
  const measure={active,points,toggle:()=>{setActive(!active);setPoints([]);},reset:()=>setPoints([])};
  return {frame,events,measure,zoom,fit:()=>setView(initial),scale,cx,cy,...size,markers:points.map(p=>({x:cx+p.x*scale,y:cy+p.y*scale}))};
}