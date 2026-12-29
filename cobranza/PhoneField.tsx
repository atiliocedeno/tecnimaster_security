import React,{useId,useState} from 'react';
import {Dropdown} from './Dropdown';
import {countries,splitPhone} from './dial-codes.mjs';
import './phone-field.css';

type Props={label:string;value:string;required:boolean;help?:React.ReactNode;onChange:(value:string)=>void};
const options=countries.map(c=><option key={c.iso} value={c.iso}>{c.name} ({c.code})</option>);

export function PhoneField({label,value,required,help,onChange}:Props){
 const id=useId();
 const [parts,setParts]=useState(()=>splitPhone(value));
 const country=countries.find(c=>c.iso===parts.iso)!;
 function change(iso:string,number:string){
  const code=countries.find(c=>c.iso===iso)!.code;
  setParts({iso,number});
  const local=number.replace(/[ ()-]/g,'');
  onChange(!local?'':local.startsWith('+')?local:code+local);
 }
 function edit(raw:string){
  if(/^\s*(\+|00)/.test(raw)||parts.iso==='CL'&&/^56\d{9}$/.test(raw.replace(/[ ()-]/g,''))){
   const next=splitPhone(raw,parts.iso);
   if(next.number!==raw&&next.number){change(next.iso,next.number);return}
  }
  change(parts.iso,raw);
 }
 const flag=Array.from(country.iso,c=>String.fromCodePoint(127397+c.charCodeAt(0))).join('');
 return <div className="phone-field">
  <label htmlFor={id}>{label} {help}</label>
  <div className="phone-pair">
   <Dropdown aria-label={'País de '+label+' · '+country.name} value={country.iso}
    displayValue={flag+' '+country.code} onChange={e=>change(e.target.value,parts.number)}>{options}</Dropdown>
   <input id={id} type="tel" autoComplete="tel-national" inputMode="tel" required={required}
    placeholder={country.iso==='CL'?'9 1234 5678':'Número local'} value={parts.number}
    onChange={e=>edit(e.target.value)}/>
  </div>
 </div>;
}
