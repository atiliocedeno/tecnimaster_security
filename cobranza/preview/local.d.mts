export function start():Promise<void>;
export function localRequest(url:string,init?:RequestInit):Promise<Response>;
export function simulateChat(command:import('./chat.mjs').Command):Promise<import('./chat.mjs').Entry[]>;
