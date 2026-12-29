const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png',webp:'image/webp',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
export function publicAsset(file){
  if(!/^\/cobranza\/(assets\/)?[\w.-]+\.(html|css|js|svg|png|webp|xlsx)$/.test(file))return undefined;
  return types[file.split('.').pop()];
}
