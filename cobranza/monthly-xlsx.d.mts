export type Sheet={period:string;target:string;label:string};
export type SourceRow={line:number;name:string;cars:string;phone:string;note:string;status:string;amount:number|null;total:number|null;originalAmount:string;originalTotal:string;vat:string;renewal:string};
export function monthlyBook(file:File):Promise<{sheets:Sheet[];read:(sheet:Sheet,allowEmpty?:boolean)=>Promise<SourceRow[]>}>;
export function checkRowCount(n:number,label:string):void;
