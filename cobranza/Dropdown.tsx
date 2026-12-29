import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Check,ChevronDown} from 'lucide-react';
import './dropdown.css';

type Props=Pick<React.SelectHTMLAttributes<HTMLSelectElement>,'children'|'value'|'required'|'disabled'|'onChange'|'aria-label'>&{displayValue?:string};
type Item={label:string;disabled:boolean};
const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

// Keep the form's validation and bubbling change event. Only the custom control is interactive.
export function Dropdown({displayValue,...props}:Props){
 const source=useRef<HTMLSelectElement>(null),button=useRef<HTMLButtonElement>(null);
 const menu=useRef<HTMLDivElement>(null),id=useId();
 const [items,setItems]=useState<Item[]>([]),[active,highlight]=useState(-1);
 const [selected,setSelected]=useState(-1),[open,show]=useState(false);
 const [invalid,flag]=useState(false);
 const typing=useRef({time:0,text:''});
 useLayoutEffect(()=>{
  const el=source.current!;
  const next=Array.from(el.options,o=>({label:o.label,disabled:o.disabled}));
  setItems(old=>old.length===next.length&&old.every((o,i)=>o.label===next[i].label&&o.disabled===next[i].disabled)?old:next);
  setSelected(el.selectedIndex);
  if(el.validity.valid)flag(false);
  if(el.matches(':disabled')||!next.length)show(false);
 },[props.children,props.value,props.disabled,props.required]);

 useLayoutEffect(()=>{
  if(!open)return;
  const trigger=button.current!,panel=menu.current!;
  function position(){
   const rect=trigger.getBoundingClientRect();
   const w=document.documentElement.clientWidth,h=window.innerHeight;
   if(!rect.width||rect.bottom<=0||rect.top>=h){show(false);return}
   const below=h-rect.bottom-16,above=rect.top-16;
   const width=Math.min(w-20,Math.max(displayValue?280:210,rect.width));
   panel.style.width=width+'px';
   panel.style.left=Math.max(10,Math.min(rect.left,w-width-10))+'px';
   const up=below<Math.min(300,panel.scrollHeight+2)&&above>below;
   panel.style.maxHeight=Math.min(300,up?above:below)+'px';
   panel.style.top=up?'auto':rect.bottom+6+'px';
   panel.style.bottom=up?h-rect.top+6+'px':'auto';
  }
  function outside(e:Event){
   if(!trigger.contains(e.target as Node)&&!panel.contains(e.target as Node))show(false);
  }
  function scroll(e:Event){if(e.target!==panel)position()}
  position();
  const observer=new ResizeObserver(position);
  observer.observe(trigger);
  document.addEventListener('pointerdown',outside,true);
  document.addEventListener('focusin',outside,true);
  window.addEventListener('resize',position);
  window.addEventListener('scroll',scroll,true);
  return ()=>{
   observer.disconnect();
   document.removeEventListener('pointerdown',outside,true);
   document.removeEventListener('focusin',outside,true);
   window.removeEventListener('resize',position);
   window.removeEventListener('scroll',scroll,true);
  };
 },[open,items,displayValue]);
 useLayoutEffect(()=>{
  if(open)menu.current?.children[active]?.scrollIntoView({block:'nearest'});
 },[open,active]);
 function expand(){
  typing.current.text='';
  highlight(items[selected]&&!items[selected].disabled?selected:items.findIndex(i=>!i.disabled));
  show(true);
 }
 function choose(index:number){
  const el=source.current!;
  if(!items[index]||items[index].disabled||el.matches(':disabled'))return;
  show(false);button.current?.focus({preventScroll:true});
  if(index===el.selectedIndex)return;
  el.selectedIndex=index;
  el.dispatchEvent(new Event('change',{bubbles:true}));
 }
 function keyboard(e:React.KeyboardEvent<HTMLButtonElement>){
  if(e.key==='Tab'){show(false);return}
  if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();show(false);return}
  if(e.key==='Enter'||e.key===' '){
   e.preventDefault();
   if(!e.repeat)open?choose(active):expand();
   return;
  }
  if(e.ctrlKey||e.metaKey)return;
  if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault();
   if(!open)expand();
   const step=e.key==='ArrowUp'||e.key==='End'?-1:1;
   let n=e.key==='Home'?-1:e.key==='End'?items.length:open?active:selected;
   do{n+=step}while(items[n]?.disabled);
   if(items[n])highlight(n);
  }else if(e.key.length===1){
   e.preventDefault();
   if(!open)expand();
   const now=Date.now(),last=typing.current;
   const text=(now-last.time<850?last.text:'')+normalize(e.key);
   typing.current={time:now,text};
   const n=items.findIndex(i=>!i.disabled&&normalize(i.label).startsWith(text));
   if(n>=0)highlight(n);
  }
 }
 const label=props['aria-label'];
 return <span className="tm-dropdown">
  <button ref={button} type="button" role="combobox" className="tm-trigger" aria-label={label}
    aria-expanded={open} aria-controls={open?id:undefined} aria-haspopup="listbox"
    aria-activedescendant={open&&active>=0?id+'-'+active:undefined}
    aria-required={props.required} aria-invalid={invalid} disabled={props.disabled||!items.length}
    onClick={()=>open?show(false):expand()} onKeyDown={keyboard}>
   <span>{displayValue||items[selected]?.label||'Selecciona'}</span><ChevronDown size={17} aria-hidden="true"/>
  </button>
  <select {...props} ref={source} aria-label={undefined} hidden aria-hidden="true" tabIndex={-1}
    onInvalid={e=>{e.preventDefault();flag(true);button.current?.focus()}}/>
  {invalid&&<small role="alert">Selecciona una opción.</small>}
  {open&&createPortal(<div ref={menu} id={id} role="listbox" aria-label={label||'Opciones'} className="tm-listbox"
    onMouseDown={e=>e.preventDefault()} onClick={e=>{e.preventDefault();e.stopPropagation()}}>
   {items.map((o,i)=><div key={i} id={id+'-'+i} role="option" aria-selected={selected===i} aria-disabled={o.disabled}
    data-active={active===i} onPointerMove={e=>{if(e.pointerType==='mouse'&&!o.disabled)highlight(i)}} onClick={()=>choose(i)}>
    <span>{o.label}</span>{selected===i&&<Check size={16} aria-hidden="true"/>}
   </div>)}
  </div>,document.body)}
 </span>;
}
