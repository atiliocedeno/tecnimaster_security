export type Session={serverTime:number,idleUntil:number,expiresAt:number};
export const clock=(seconds:number)=>[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
export const post=(action:string,body?:unknown)=>fetch('/api/cobranza?action='+action,{
 method:'POST',headers:{'X-Cobranza-Request':'1','Content-Type':'application/json'},
 body:JSON.stringify(body),signal:AbortSignal.timeout(10000)
});


export type Warning={seconds:number,absolute:boolean};
export function monitor(initial:Session,expire:()=>void,setWarning:(w:Warning|null)=>void,
 setBusy:(value:boolean)=>void,setFailed:(value:boolean)=>void){
  let active=true,pending=false,last=0,dirty=false;
  let deadline=0,absolute=false,stamp=0;
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('tec-session'):null;
  function update(s:Session){
   if(s.serverTime<stamp)return;
   stamp=s.serverTime;
   deadline=Date.now()+Math.min(s.idleUntil,s.expiresAt)-s.serverTime;
   absolute=s.idleUntil>=s.expiresAt;
   setFailed(false);
   tick();
  }
  async function refresh(manual=false){
   if(!active||pending||Date.now()>=deadline||(manual&&absolute))return;
   dirty=false;
   pending=true;
   last=Date.now();
   if(manual)setBusy(true);
   try{
    const r=await post('activity');
    if(!active)return;
    if(r.status===401){expire();return}
    if(!r.ok)throw Error();
    const data=await r.json();
    if(active){update(data);channel?.postMessage('check')}
   }catch{if(active){setFailed(true);dirty=!manual}}
   finally{pending=false;if(active)setBusy(false)}
  }
  async function check(){
   try{
    const r=await fetch('/api/cobranza?action=session',{cache:'no-store'});
    if(r.status===401&&active)expire();
    if(r.ok){const data=await r.json();if(active)update(data)}
   }catch{/* The existing deadline still applies offline. */}
  }
  function tick(){
   const left=deadline-Date.now();
   if(left<=0){expire();return}
   if(left<=60000){
    dirty=false;
    setWarning({seconds:Math.ceil(left/1000),absolute});
   }else{
    setWarning(null);
    if(dirty&&Date.now()-last>=10000)void refresh();
   }
  }
  function activity(e:Event){
   if(!e.isTrusted||document.hidden||deadline-Date.now()<=60000)return;
   dirty=true;
   if(Date.now()-last>=10000)void refresh();
  }
  function visible(){if(!document.hidden){tick();if(Date.now()<deadline)void check()}}
  if(channel)channel.onmessage=check;

  update(initial);
  const timer=setInterval(tick,500);
  const events=['pointerdown','keydown','input','wheel','touchmove'];
  events.forEach(name=>window.addEventListener(name,activity,{capture:true,passive:true}));
  document.addEventListener('visibilitychange',visible);
  return {renew:()=>refresh(true),stop:()=>{
   active=false;
   channel?.close();
   clearInterval(timer);
   events.forEach(name=>window.removeEventListener(name,activity,true));
   document.removeEventListener('visibilitychange',visible);
  }};
}
