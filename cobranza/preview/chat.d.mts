import type {Client,Invoice} from '../logic';
export type Draft={client:string;name:string;invoice:string;period:string;amount:string;text:string;kind:string};
export type Entry={seq:number;client:string;kind:string;body:string;state:string;created:Date};
export type Command={type:'list'}|{type:'confirm';approved:boolean;items:Draft[]}|{type:'status';seq:number;state:string}|{type:'reply';client:string;body:string};
export function reminders(clients:Client[],invoices:Invoice[],kind:string):Draft[];
