import { z } from "zod";

export const questions = {
  cost:"Confirm rent, deposit and fees",
  condition:"Check damp, windows and repairs",
  safety:"Ask about alarms and safety records",
  transport:"Check the route at your usual travel time",
  utilities:"Confirm included bills and caps",
  agreement:"Review the tenancy and move-in dates",
} as const;
export const document = z.strictObject({
  title:z.string().trim().min(1).max(120),
  notes:z.string().max(1400),
  checks:z.array(z.enum(["cost","condition","safety","transport","utilities","agreement"])).max(6),
});
export type Draft = z.infer<typeof document>;
export const remote = z.object({
  id:z.uuid(),operation:z.uuid(),revision:z.int().positive(),document:document.nullable(),
});
export type Remote = z.infer<typeof remote>;
export const change = remote.extend({
  revision:z.int().nonnegative(),pending:z.boolean(),conflict:remote.optional(),
});
export type Change = z.infer<typeof change>;
export type Repository = {
  put:(row:Change)=>Promise<void>;
  list:()=>Promise<Change[]>;
};
export type Server = {
  save:(item:Change)=>Promise<Remote & {conflict:boolean}>;
  list:()=>Promise<Remote[]>;
};

export function edit(previous: Change|undefined, id:string, next: Draft|null, operation:string): Change {
  if (previous?.conflict || previous && previous.id !== id) throw Error("Resolve conflict first");
  return change.parse({id,document:next,operation,pending:true,revision:previous?.revision ?? 0});
}

export function resolve(local: Change, choice:"device"|"server", operation:string): Change {
  const other=local.conflict;
  if(!other || other.id!==local.id) throw Error("No matching conflict");
  return choice==="server" ? {...other,pending:false}
    : {...other,operation,document:local.document,pending:true};
}

// The caller serializes mutations for this vault. A lost response replays the same operation.
export async function synchronize(local:Repository, server:Server) {
  for(const row of await local.list()) {
    if (!row.pending || row.conflict) continue;
    const reply=await server.save(row);
    if (reply.id!==row.id || (!reply.conflict && reply.operation!==row.operation)) throw Error("Unexpected acknowledgement");
    await local.put(reply.conflict ? {...row,conflict:remote.parse(reply)} : {...remote.parse(reply),pending:false});
  }
  const rows=new Map((await local.list()).map(row=>[row.id,row]));
  for(const row of await server.list()){
    const previous=rows.get(row.id);
    if(previous?.pending) {
      if(previous.conflict && previous.conflict.revision < row.revision)
        await local.put({...previous,conflict:row});
    } else if(!previous || row.revision>previous.revision) await local.put({...row,pending:false});
  }
}
