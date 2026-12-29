// Only imported by the local simulation. Evidence uploads are disabled.
export const randomUUID=()=>crypto.randomUUID();
export function createHash(algorithm){
 if(algorithm!=='sha256')throw Error('Algoritmo no disponible');
 return {update(value){return {async digest(format){
   if(format!=='hex'||typeof value!=='string')throw Error('Solo se admiten planes de conciliación');
   const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
   return Array.from(new Uint8Array(data),b=>b.toString(16).padStart(2,'0')).join('');
 }}}};
}
// Only JSON-shaped payment payloads and attachment lists can reach this adapter.
export function isDeepStrictEqual(a,b){
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&isDeepStrictEqual(a[k],b[k]));
}
