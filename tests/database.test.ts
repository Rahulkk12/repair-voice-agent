import {describe,it,expect,beforeAll,afterAll,vi} from "vitest";
import {DatabaseStore} from "../src/database.js";
import {randomUUID} from "node:crypto";

const url=process.env.TEST_DATABASE_URL;
const mongo=process.env.TEST_MONGODB_URL;
describe.skipIf(!url||!mongo)("PostgreSQL and MongoDB integration",()=>{
  const store=new DatabaseStore(url||"",mongo||"mongodb://localhost:27017","repair_voice_test");
  beforeAll(async()=>{await store.init()});
  afterAll(async()=>{if(url&&mongo)await store.close()});
  it("persists responses, schedule and conversation documents",async()=>{
    const run=await store.create(),session=await store.start(run.id,"V1");
    const result=await store.event(run.id,session.id,randomUUID(),{kind:"key",value:"2"});
    expect(result.snapshot.waiting).toHaveLength(3);
    expect((await store.get(run.id))?.schedule.find(b=>b.visitId==="V11")).toBeDefined();
    await store.flush();
    const doc=await store.mongo.db("repair_voice_test").collection("conversations").findOne({runId:run.id,sessionId:session.id});
    expect(doc?.status).toBe("cancelled");
  });
  it("serializes simultaneous requests for the last available slot",async()=>{
    const run=await store.create();
    const a=await store.start(run.id,"V1"),b=await store.start(run.id,"V2");
    for(const s of [a,b])await store.event(run.id,s.id,randomUUID(),{kind:"key",value:"3"});
    const results=await Promise.all([a,b].map(s=>store.event(run.id,s.id,randomUUID(),{kind:"text",value:"Washer leaking; station; 14:00"})));
    expect(results.map(r=>r.session.status).sort()).toEqual(["handoff","scheduled"]);
    const final=await store.get(run.id);
    expect(new Set(final!.schedule.map(b=>b.technicianId+":"+b.slot)).size).toBe(final!.schedule.length);
    await store.flush();
    const doc=await store.mongo.db("repair_voice_test").collection("conversations").findOne({runId:run.id,handoff:true});
    expect(doc).toBeTruthy();
  });
  it("replays an event with the same identifier",async()=>{
    const run=await store.create(),s=await store.start(run.id,"V1"),id=randomUUID();
    const a=await store.event(run.id,s.id,id,{kind:"key",value:"1"});
    const b=await store.event(run.id,s.id,id,{kind:"key",value:"1"});
    expect(b).toEqual(a);
  });
  it("keeps workflow data and replays the outbox after document sync recovers",async()=>{
    const offline=new DatabaseStore(url!,mongo!,"repair_voice_test");
    const connect=vi.spyOn(offline.mongo,"connect").mockRejectedValue(new Error("unavailable"));
    try{
      await offline.init();
      expect(connect).not.toHaveBeenCalled();
      const run=await offline.create(),session=await offline.start(run.id,"V1");
      await offline.event(run.id,session.id,randomUUID(),{kind:"key",value:"2"});
      await expect(offline.flush()).rejects.toThrow("unavailable");
      expect(offline.documentSync).toBe("unavailable");
      const pending=await offline.pool.query("SELECT delivered FROM document_outbox WHERE run_id=$1",[run.id]);
      expect(pending.rows[0].delivered).toBe(false);
      connect.mockRestore();
      await offline.flush();
      expect(offline.documentSync).toBe("ready");
      const doc=await offline.mongo.db("repair_voice_test").collection("conversations").findOne({runId:run.id,sessionId:session.id});
      expect(doc?.status).toBe("cancelled");
    }finally{connect.mockRestore();await offline.close();}
  });
});
