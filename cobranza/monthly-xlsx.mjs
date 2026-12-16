import {cleanName} from './monthly-review.mjs';

// Only extract standard XLSX parts needed for the two monthly sheets.
// Limit actual decompressed bytes even when ZIP metadata understates sizes.
function archive(bytes){
  const view=new DataView(bytes.buffer),u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b);
  let end=bytes.length-22;
  while(end>=0&&end>=bytes.length-65557&&u32(end)!==0x06054b50)end--;
  if(end<0||end<bytes.length-65557||u16(end+10)>4000)throw Error('Selecciona un libro .xlsx estándar sin contraseña.');
  let p=u32(end+16);
  const entries=new Map();
  for(let n=0;n<u16(end+10);n++){
    if(u32(p)!==0x02014b50)throw Error('Índice de Excel dañado.');
    const name=decode(bytes.slice(p+46,p+46+u16(p+28)));
    if(entries.has(name))throw Error('El libro contiene entradas repetidas.');
    entries.set(name,p);
    p+=46+u16(p+28)+u16(p+30)+u16(p+32);
  }
  return async function xml(name){
    const i=entries.get(name);
    if(i==null&&name==='xl/sharedStrings.xml')return null;
    if(i==null||u16(i+8)&1||![0,8].includes(u16(i+10)))throw Error('Libro incompleto o protegido.');
    const offset=u32(i+42),size=u32(i+24);
    if(u32(offset)!==0x04034b50||size>8*1024*1024)throw Error('Hoja dañada o demasiado grande.');
    const start=offset+30+u16(offset+26)+u16(offset+28);
    const raw=bytes.slice(start,start+u32(i+20));
    let part=raw;
    if(u16(i+10)===8){
      const reader=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      part=new Uint8Array(size);
      let pos=0;
      try{
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          part.set(value,pos);pos+=value.length;
        }
      }finally{await reader.cancel();}
      if(pos!==size)throw Error('Hoja incompleta.');
    }
    if(part.length!==size)throw Error('Tamaño de hoja incorrecto.');
    let crc=-1;
    for(const b of part){
      crc^=b;
      for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
    }
    if(((~crc)>>>0)!==u32(i+16))throw Error('La hoja está dañada. Vuelve a guardar el Excel.');
    const text=decode(part);
    if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('XML no admitido.');
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.querySelector('parsererror'))throw Error('No se pudo leer la hoja.');
    return doc;
  };
}
const months=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
const elements=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name));
const text=el=>elements(el,'t').map(t=>t.textContent).join('');
function clp(value){
  return /^\d+$/.test(value??'')&&Number.isSafeInteger(Number(value))?Number(value):null;
}
export async function monthlyBook(file){
  if(!/\.xlsx$/i.test(file.name)||file.size>12*1024*1024)throw Error('Usa un archivo .xlsx de hasta 12 MB.');
  const xml=archive(new Uint8Array(await file.arrayBuffer()));
  const book=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels');
  const sheets=[];
  for(const node of elements(book,'sheet')){
    const label=node.getAttribute('name'),title=cleanName(label);
    if(!/^ME[NS]/.test(title))continue;
    const year=title.match(/\b(20\d\d)\b/)?.[1];
    const month=months.findIndex(m=>title.includes(m)||m==='SEPTIEMBRE'&&title.includes('SETIEMBRE'));
    if(!year||month<0)continue;
    const rel=elements(rels,'Relationship').find(t=>t.getAttribute('Id')===node.getAttribute('r:id'));
    const target=rel?.getAttribute('Target')?.replace(/^\/xl\//,'');
    if(!/^worksheets\/sheet\d+\.xml$/.test(target??''))continue;
    const period=year+'-'+String(month+1).padStart(2,'0');
    if(sheets.some(s=>s.period===period))throw Error('Hay dos hojas para el mismo mes. Revisa el libro.');
    sheets.push({label,period,target});
  }
  sheets.sort((a,b)=>b.period.localeCompare(a.period));
  if(!sheets.length)throw Error('No se encontraron hojas de mensualidades con mes y año.');
  const strings=await xml('xl/sharedStrings.xml'),shared=strings?elements(strings,'si').map(text):[];
  async function read(sheet,allowEmpty=false){
    const doc=await xml('xl/'+sheet.target),result=[];
    let notes=false;
    let header=false;
    for(const row of elements(doc,'row')){
      const values={},formulas=[];
      for(const c of elements(row,'c')){
        const col=c.getAttribute('r')?.match(/^([A-I])\d+$/)?.[1];
        if(!col)continue;
        const v=elements(c,'v')[0]?.textContent??'',type=c.getAttribute('t');
        if(elements(c,'f').length||type==='e')formulas.push(col);
        values[col]=(type==='s'?shared[Number(v)]:type==='inlineStr'?text(c):v)?.trim()??'';
      }
      const {A,B,C,D,G,H}=values,line=Number(row.getAttribute('r'));
      if(!A){
        if(header&&(B||G||H))throw Error('Falta el nombre en la fila '+line+' de '+sheet.label+'. Completa la columna A.');
        continue;
      }
      if(!header){
        if(!/^NOMB/.test(cleanName(A))||!cleanName(B).includes('AUTO')||!cleanName(C).includes('MONTO')||!['TOTAL','TOLTA'].includes(cleanName(D))||cleanName(G)!=='ESTADO'||!cleanName(H).includes('WHATSAPP'))
          throw Error('Columnas incompatibles en '+sheet.label+'. Revisa A, B, C, D, G y H.');
        notes=/\bNOTAS?\b/.test(cleanName(values.I));
        header=true;continue;
      }
      if(/^TOTAL(ES)?$/.test(cleanName(A)))continue;
      if(formulas.some(col=>'ABCDGH'.includes(col)))throw Error('Revisa la fórmula o error en '+sheet.label+', fila '+line+'.');
      result.push({line,originalAmount:C||'',originalTotal:D||'',vat:values.E||'',renewal:values.F||'',note:notes&&!formulas.includes('I')?values.I||'':'',name:A,cars:B||'',amount:clp(C),total:clp(D),status:G||'',phone:H||''});
    }
    if(!allowEmpty||result.length)checkRowCount(result.length,sheet.label);
    return result;
  }
  return {sheets,read};
}

export function checkRowCount(count,label){
  if(count===0)throw Error('La hoja «'+label+'» está vacía. Completa la plantilla desde la fila 2, guarda el Excel y vuelve a seleccionarlo. También puedes elegir un libro que ya tenga clientes.');
  if(count>3000)throw Error('La hoja «'+label+'» contiene '+count+' registros. Divide la carga en archivos de hasta 3.000 registros.');
}
