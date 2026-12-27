import {randomUUID} from "node:crypto";
import {initialSession,processInput,type Session,type Input} from "./agent.js";

export const slots=["09:00","11:00","14:00","16:00"];
export type Customer={id:string;name:string;language:string;optedOut:boolean};
export type Visit={id:string;customerId:string;appliance:string;status:string};
export type Technician={id:string;name:string};
export type Booking={visitId:string;technicianId:string;slot:string};
export type Snapshot={id:string;date:string;customers:Customer[];visits:Visit[];technicians:Technician[];waiting:string[];schedule:Booking[]};
export type EventResult={session:Session;snapshot:Snapshot};
export function tomorrow():string {
  const now=new Date();
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  const val=(k:string)=>parts.find(p=>p.type===k)?.value??"";
  const day=new Date(val("year")+"-"+val("month")+"-"+val("day")+"T00:00:00Z");
  day.setUTCDate(day.getUTCDate()+1); return day.toISOString().slice(0,10);
}
// The demo dataset is opt-in. Without SEED_DEMO_DATA=true a run starts empty,
// so no invented customers, technicians or visits are shown or stored.
export function emptySeed(id=randomUUID()):Snapshot {
  return {id,date:tomorrow(),customers:[],visits:[],technicians:[],waiting:[],schedule:[]};
}
export function seed(id=randomUUID()):Snapshot {
  if(process.env.SEED_DEMO_DATA!=="true")return emptySeed(id);
  const names=["Aarav Sharma","Meera Joshi","Kabir Rao","Ananya Singh","Riya Patel","Dev Mehta","Ishaan Verma","Nisha Gupta","Neha Shah","Arjun Das","Pooja Nair","Rahul Jain","Sara Khan","Vivek Soni"];
  const appliances=["Washing machine","Refrigerator","Air conditioner","Microwave"];
  const customers=names.map((name,i)=>({id:"C"+(i+1),name,language:i%3===0?"hi":"en",optedOut:false}));
  const visits=customers.map((c,i)=>({id:"V"+(i+1),customerId:c.id,appliance:appliances[i%4],status:i<10?"booked":"waiting"}));
  const technicians=[{id:"T1",name:"Aman Kumar"},{id:"T2",name:"Farah Ali"},{id:"T3",name:"Rohit Patil"}];
  const schedule=visits.slice(0,10).map((v,i)=>({visitId:v.id,technicianId:technicians[Math.floor(i/4)].id,slot:slots[i%4]}));
  return {id,date:tomorrow(),customers,visits,technicians,waiting:visits.slice(10).map(v=>v.id),schedule};
}
function requestedSlot(value:string|null):string|null {
  if(!value)return null;
  const v=value.toLowerCase();
  if(slots.includes(v))return v;
  if(/morning|सुबह/u.test(v))return "09:00";
  if(/afternoon|दोपहर/u.test(v))return "14:00";
  if(/evening|शाम/u.test(v))return "16:00";
  const match=v.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if(!match)return null;
  let h=Number(match[1]); if(match[3]==="pm"&&h<12)h+=12;
  if(match[3]==="am"&&h===12)h=0;
  const s=String(h).padStart(2,"0")+":"+String(Number(match[2]||0)).padStart(2,"0");
  return slots.includes(s)?s:null;
}
export function applyDecision(snapshot:Snapshot,session:Session):{snapshot:Snapshot;session:Session} {
  const s=structuredClone(snapshot), a=structuredClone(session);
  const visit=s.visits.find(v=>v.id===a.visitId);
  if(!visit)throw new Error("Visit not found");
  const customer=s.customers.find(c=>c.id===visit.customerId)!;
  const existing=s.schedule.find(b=>b.visitId===visit.id);
  if(a.status==="opted_out"){customer.optedOut=true;visit.status="opted_out";}
  if(a.status==="no_answer")visit.status="no_answer";
  if(a.status==="handoff")visit.status="review";
  if(a.status==="scheduled"){
    const target=requestedSlot(a.details.preferredSlot);
    const needsMove=a.bookingIntent==="reschedule" || Boolean(target && existing && target!==existing.slot);
    if(!existing || (needsMove&&!target)){
      a.status="handoff";a.reason="Requested time could not be matched to an available slot.";a.reply="Our team will review the requested time.";
      visit.status="review";
    } else if(needsMove&&target&&target!==existing.slot){
      const free=s.technicians.find(t=>!s.schedule.some(b=>b.technicianId===t.id&&b.slot===target));
      if(!free){a.status="handoff";a.reason="Requested slot is already full.";a.reply="That slot is full. Our team will review alternatives.";visit.status="review";}
      else {const released={...existing};existing.technicianId=free.id;existing.slot=target;visit.status="confirmed";a.reason="Rescheduled to an available technician slot.";fillVacancy(s,released);}
    } else {visit.status="confirmed";a.reason="Confirmed in the existing technician slot.";}
  }
  if(a.status==="cancelled"){
    s.schedule=s.schedule.filter(b=>b.visitId!==visit.id);visit.status="cancelled";if(existing)fillVacancy(s,existing);
  }
  if(a.turns.length)a.turns[a.turns.length-1].reply=a.reply;
  return {snapshot:s,session:a};
}
function fillVacancy(s:Snapshot,released:Booking){
  const id=s.waiting.shift();
  if(!id)return;
  s.schedule.push({visitId:id,technicianId:released.technicianId,slot:released.slot});
  s.visits.find(v=>v.id===id)!.status="promoted";
}
export type RunData={snapshot:Snapshot;sessions:Map<string,Session>;events:Map<string,EventResult>};
export interface Store {
  create():Promise<Snapshot>;
  get(runId:string):Promise<Snapshot|null>;
  start(runId:string,visitId:string,language?:"hi"|"en"):Promise<Session>;
  event(runId:string,sessionId:string,eventId:string,input:Input):Promise<EventResult>;
  listSessions(runId:string):Promise<Session[]>;
  close():Promise<void>;
}
export function validateStart(s:Snapshot,visitId:string){
  const v=s.visits.find(x=>x.id===visitId);
  if(!v||!s.schedule.some(b=>b.visitId===visitId))throw new Error("Select a booked visit");
  if(s.customers.find(c=>c.id===v.customerId)?.optedOut)throw new Error("Customer opted out");
}
export async function advance(session:Session,input:Input){
  if(session.status!=="active")throw new Error("Session has ended");
  const next=await processInput(session,input);
  if(next.stage==="details"&&next.intent==="confirm")next.bookingIntent="confirm";
  if(next.stage==="details"&&next.intent==="reschedule")next.bookingIntent="reschedule";
  return next;
}
export class MemoryStore implements Store{
  runs=new Map<string,RunData>();
  async create(){const snapshot=seed();this.runs.set(snapshot.id,{snapshot,sessions:new Map(),events:new Map()});return structuredClone(snapshot);}
  async get(id:string){return structuredClone(this.runs.get(id)?.snapshot??null);}
  async start(id:string,visitId:string,language:"hi"|"en"="en"){
    const r=this.runs.get(id);if(!r)throw new Error("Run not found");validateStart(r.snapshot,visitId);
    const a=initialSession(randomUUID(),visitId,language);r.sessions.set(a.id,a);return structuredClone(a);
  }
  async event(id:string,sid:string,eid:string,input:Input){
    const r=this.runs.get(id);if(!r)throw new Error("Run not found");
    const prior=r.events.get(eid);if(prior)return structuredClone(prior);
    const a=r.sessions.get(sid);if(!a)throw new Error("Session not found");
    validateStart(r.snapshot,a.visitId);
    const next=await advance(a,input);
    const result=applyDecision(r.snapshot,next);
    r.snapshot=result.snapshot;r.sessions.set(sid,result.session);r.events.set(eid,result);
    return structuredClone(result);
  }
  async listSessions(id:string){return structuredClone([...(this.runs.get(id)?.sessions.values()||[])]);}
  async close(){}
}

