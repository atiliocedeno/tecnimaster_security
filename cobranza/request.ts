export const request = async (url:string,init?:RequestInit):Promise<Response> =>
 import.meta.env.COBRANZA_PREVIEW
  ? (await import('./preview/local.mjs')).localRequest(url,init)
  : fetch(url,init).then(response=>{
     if(response.status===401)window.dispatchEvent(new Event('session-expired'));
     return response;
    });
