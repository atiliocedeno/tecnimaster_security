import {pathToFileURL} from 'node:url';

const app='40238707175714411';
const phone='1565326460317190';
const date=value=>value===0?'sin fecha de vencimiento declarada':
  Number.isSafeInteger(value)&&value>0&&value<253402300800?
    new Date(value*1000).toLocaleString('es-CL',{timeZone:'America/Santiago'})+' (Chile)':'no informada';

export async function checkToken(env,transport=fetch){
  const token=env.WHATSAPP_TEST_ACCESS_TOKEN?.trim();
  const secret=env.META_APP_SECRET?.trim();
  if(!token||!secret)return ['Falta el token o el secreto de la app. No se realizó la consulta.'];
  const report=[];
  async function read(path,params,credential){
    const url=new URL('https://graph.facebook.com/v25.0/'+path);
    url.search=new URLSearchParams(params).toString();
    const res=await transport(url,{headers:{Authorization:'Bearer '+credential},redirect:'error',signal:AbortSignal.timeout(15000)});
    const result=await res.json();
    if(!res.ok||result.error){
      const code=result.error?.code;
      report.push('Consulta rechazada por Meta'+(Number.isSafeInteger(code)?' (código '+code+')':''));
      return null;
    }
    return result;
  }
  try{
    const info=await read('debug_token',{input_token:token},app+'|'+secret);
    const data=info?.data;
    if(!data)report.push('Vigencia sin confirmar.');
    else{
      report.push('Token válido según Meta: '+(data.is_valid===true?'sí':data.is_valid===false?'no':'sin confirmar'),
        'App TecniMaster Cobranzas: '+(String(data.app_id)===app?'coincide':'sin confirmar'),
        'Vencimiento del token: '+date(data.expires_at),
        'Vencimiento del acceso a datos: '+date(data.data_access_expires_at));
      for(const scope of ['whatsapp_business_messaging','whatsapp_business_management'])
        report.push(scope+': '+(Array.isArray(data.scopes)&&data.scopes.includes(scope)?'presente':'no informado'));
    }
  }catch{report.push('No se pudo consultar la vigencia.');}
  try{
    const number=await read(phone,{fields:'id,display_phone_number'},token);
    report.push('Acceso al emisor 5631: '+(number?.id===phone&&number.display_phone_number?.replace(/\D/g,'')==='56944095631'?'confirmado':'sin confirmar'));
  }catch{report.push('No se pudo comprobar el emisor.');}
  return report;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log((await checkToken(process.env)).join('\n'));
