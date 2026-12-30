export const request = async (url:string,init?:RequestInit):Promise<Response> =>
 import.meta.env.COBRANZA_PREVIEW
  ? (await import('./preview/local.mjs')).localRequest(url,init)
  : fetch(url,init);
