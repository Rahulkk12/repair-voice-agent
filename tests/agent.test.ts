import {describe,it,expect} from "vitest";
import {initialSession,processInput,ruleExtract,scenarios,type Input} from "../src/agent.js";
import {MemoryStore,seed,applyDecision,slots} from "../src/domain.js";
import {randomUUID} from "node:crypto";

describe("voice graph",()=>{
  it.each([
    [1,"active"],[2,"no_answer"],[3,"cancelled"],[4,"handoff"],
    [5,"handoff"],[6,"handoff"],[7,"handoff"],[8,"opted_out"]
  ] as const)("case %i returns %s",async(id,status)=>{
    let s=initialSession(randomUUID(),"V1");
    for(const input of scenarios.find(x=>x.id===id)!.inputs)s=await processInput(s,input);
    expect(s.status).toBe(status);
    expect(s.reason.length).toBeGreaterThan(0);
    expect(s.turns).toHaveLength(scenarios[id-1].inputs.length);
  });
  it("limits invalid key retries",async()=>{
    let s=initialSession(randomUUID(),"V1");
    for(let i=0;i<2;i++)s=await processInput(s,{kind:"key",value:"7"});
    expect(s.status).toBe("handoff");
  });
  it("retrieves a known FAQ and refuses an unknown cost",async()=>{
    const s=initialSession(randomUUID(),"V1");
    const known=await processInput(s,{kind:"text",value:"What is the visit inspection fee?"});
    expect(known.faqSource).toBe("visit-fee");expect(known.reply).toContain("299");
    const unknown=await processInput(s,{kind:"text",value:"How much will the repair cost?"});
    expect(unknown.status).toBe("handoff");
  });
  it("extracts bilingual structured fields",()=>{
    expect(ruleExtract("Washer leaking; near station; 14:00")).toEqual({applianceProblem:"Washer leaking",landmark:"near station",preferredSlot:"14:00"});
    expect(ruleExtract("फ्रिज खराब; मंदिर के पास; दोपहर")).toEqual({applianceProblem:"फ्रिज खराब",landmark:"मंदिर के पास",preferredSlot:"दोपहर"});
  });
  it("collects missing fields across turns",async()=>{
    let s=initialSession(randomUUID(),"V1");
    s=await processInput(s,{kind:"key",value:"1"});
    s=await processInput(s,{kind:"text",value:"Washing machine leaking"});
    expect(s.status).toBe("active");
    s=await processInput(s,{kind:"text",value:"near the station"});
    s=await processInput(s,{kind:"text",value:"afternoon"});
    expect(s.status).toBe("scheduled");
  });
});
describe("schedule",()=>{
  it("promotes exactly one waiting visit into the released slot",async()=>{
    const store=new MemoryStore(),run=await store.create(),session=await store.start(run.id,"V1");
    const r=await store.event(run.id,session.id,randomUUID(),{kind:"key",value:"2"});
    expect(r.snapshot.waiting).toHaveLength(3);
    expect(r.snapshot.schedule).toHaveLength(10);
    expect(r.snapshot.schedule.find(b=>b.visitId==="V11")).toEqual({...run.schedule[0],visitId:"V11"});
    expect(r.snapshot.visits.find(v=>v.id==="V1")?.status).toBe("cancelled");
  });
  it("keeps the original booking when the requested slot is full",async()=>{
    const store=new MemoryStore(),run=await store.create(),a=await store.start(run.id,"V2");
    await store.event(run.id,a.id,randomUUID(),{kind:"key",value:"3"});
    const r=await store.event(run.id,a.id,randomUUID(),{kind:"text",value:"Washer leaking; station; 09:00"});
    expect(r.session.status).toBe("handoff");
    expect(r.snapshot.schedule).toEqual(run.schedule);
  });
  it("moves a reschedule into an open slot",async()=>{
    const store=new MemoryStore(),run=await store.create(),a=await store.start(run.id,"V1");
    await store.event(run.id,a.id,randomUUID(),{kind:"key",value:"3"});
    const r=await store.event(run.id,a.id,randomUUID(),{kind:"text",value:"Washer leaking; station; 14:00"});
    expect(r.session.status).toBe("scheduled");
    expect(r.snapshot.schedule.find(b=>b.visitId==="V1")?.slot).toBe("14:00");
    expect(new Set(r.snapshot.schedule.map(b=>b.technicianId+":"+b.slot)).size).toBe(r.snapshot.schedule.length);
  });
  it("replays duplicate events without applying twice",async()=>{
    const store=new MemoryStore(),run=await store.create(),a=await store.start(run.id,"V1"),id=randomUUID();
    const first=await store.event(run.id,a.id,id,{kind:"key",value:"2"});
    const second=await store.event(run.id,a.id,id,{kind:"key",value:"2"});
    expect(second).toEqual(first);
  });
  it("blocks new calls after opt out",async()=>{
    const store=new MemoryStore(),run=await store.create(),a=await store.start(run.id,"V1");
    await store.event(run.id,a.id,randomUUID(),{kind:"text",value:"Do not call me again"});
    await expect(store.start(run.id,"V1")).rejects.toThrow("opted out");
  });
  it("never duplicates seeded technician slots",()=>{
    const s=seed();expect(s.schedule.every(b=>slots.includes(b.slot))).toBe(true);
    expect(new Set(s.schedule.map(b=>b.technicianId+b.slot)).size).toBe(10);
  });
});


