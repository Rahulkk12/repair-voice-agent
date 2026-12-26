import pg from "pg";
import {MongoClient} from "mongodb";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import {initialSession,type Session,type Input} from "./agent.js";
import {seed,validateStart,advance,applyDecision,type Store,type Snapshot,type EventResult,type Booking} from "./domain.js";

export class DatabaseStore implements Store {
  pool:pg.Pool;
  mongo:MongoClient;
  documentSync:"pending"|"ready"|"unavailable"="pending";
  private mongoReady=false;
  private closing=false;
  constructor(url:string,mongoUrl:string,private dbName:string){
    this.pool=new pg.Pool({connectionString:url});
    this.mongo=new MongoClient(mongoUrl,{serverSelectionTimeoutMS:5000});
  }
  async init(){
    await this.pool.query(await readFile("sql/schema.sql","utf8"));
  }
  async create():Promise<Snapshot>{
    const s=seed(), c=await this.pool.connect();
    try{
      await c.query("BEGIN");
      await c.query("INSERT INTO demo_runs(id,visit_date) VALUES($1,$2)",[s.id,s.date]);
      for(const x of s.customers)await c.query("INSERT INTO customers(run_id,id,name,language,opted_out) VALUES($1,$2,$3,$4,$5)",[s.id,x.id,x.name,x.language,x.optedOut]);
      for(const x of s.technicians)await c.query("INSERT INTO technicians(run_id,id,name) VALUES($1,$2,$3)",[s.id,x.id,x.name]);
      for(const x of s.visits)await c.query("INSERT INTO visits(run_id,id,customer_id,appliance,status) VALUES($1,$2,$3,$4,$5)",[s.id,x.id,x.customerId,x.appliance,x.status]);
      for(const [i,id] of s.waiting.entries())await c.query("INSERT INTO waiting_list(run_id,visit_id,position) VALUES($1,$2,$3)",[s.id,id,i]);
      for(const x of s.schedule)await c.query("INSERT INTO schedule(run_id,visit_id,technician_id,slot) VALUES($1,$2,$3,$4)",[s.id,x.visitId,x.technicianId,x.slot]);
      await c.query("COMMIT");return s;
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  }
  private async snapshot(id:string,c:pg.Pool|pg.PoolClient):Promise<Snapshot|null>{
    const run=await c.query("SELECT visit_date::text AS visit_date FROM demo_runs WHERE id=$1",[id]);
    if(!run.rowCount)return null;
    const customers=await c.query('SELECT id,name,language,opted_out AS "optedOut" FROM customers WHERE run_id=$1 ORDER BY id',[id]);
    const visits=await c.query('SELECT id,customer_id AS "customerId",appliance,status FROM visits WHERE run_id=$1 ORDER BY id',[id]);
    const technicians=await c.query('SELECT id,name FROM technicians WHERE run_id=$1 ORDER BY id',[id]);
    const waiting=await c.query('SELECT visit_id FROM waiting_list WHERE run_id=$1 ORDER BY position',[id]);
    const schedule=await c.query('SELECT visit_id AS "visitId",technician_id AS "technicianId",slot FROM schedule WHERE run_id=$1 ORDER BY technician_id,slot',[id]);
    return {id,date:run.rows[0].visit_date,customers:customers.rows,visits:visits.rows,technicians:technicians.rows,waiting:waiting.rows.map(r=>r.visit_id),schedule:schedule.rows};
  }
  async get(id:string){return this.snapshot(id,this.pool);}
  async listSessions(id:string):Promise<Session[]>{
    const rows=await this.pool.query("SELECT data FROM sessions WHERE run_id=$1 ORDER BY id",[id]);
    return rows.rows.map(r=>r.data);
  }
  async start(id:string,visitId:string,language:"hi"|"en"="en"){
    const c=await this.pool.connect();
    try{
      await c.query("BEGIN");await c.query("SELECT id FROM demo_runs WHERE id=$1 FOR UPDATE",[id]);
      const s=await this.snapshot(id,c);if(!s)throw new Error("Run not found");validateStart(s,visitId);
      const a=initialSession(randomUUID(),visitId,language);
      await c.query("INSERT INTO sessions(run_id,id,data) VALUES($1,$2,$3)",[id,a.id,a]);
      await c.query("COMMIT");return a;
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  }
  async event(id:string,sid:string,eid:string,input:Input):Promise<EventResult>{
    const c=await this.pool.connect();
    try{
      await c.query("BEGIN");
      const lock=await c.query("SELECT id FROM demo_runs WHERE id=$1 FOR UPDATE",[id]);
      if(!lock.rowCount)throw new Error("Run not found");
      const prior=await c.query("SELECT session_id,input,result FROM call_responses WHERE run_id=$1 AND event_id=$2",[id,eid]);
      if(prior.rowCount){
        if(prior.rows[0].session_id!==sid||(prior.rows[0].input.kind!==input.kind||prior.rows[0].input.value!==input.value))throw new Error("Event ID already used");
        await c.query("COMMIT");return prior.rows[0].result;
      }
      const row=await c.query("SELECT data FROM sessions WHERE run_id=$1 AND id=$2",[id,sid]);
      if(!row.rowCount)throw new Error("Session not found");
      const before=await this.snapshot(id,c);if(!before)throw new Error("Run not found");
      validateStart(before,row.rows[0].data.visitId);
      const next=await advance(row.rows[0].data,input);
      const result=applyDecision(before,next);
      for(const x of result.snapshot.customers.filter(x=>x.optedOut))
        await c.query("UPDATE customers SET opted_out=true WHERE run_id=$1 AND id=$2",[id,x.id]);
      for(const x of result.snapshot.visits)
        await c.query("UPDATE visits SET status=$3 WHERE run_id=$1 AND id=$2",[id,x.id,x.status]);
      await c.query("DELETE FROM schedule WHERE run_id=$1",[id]);
      for(const x of result.snapshot.schedule)
        await c.query("INSERT INTO schedule(run_id,visit_id,technician_id,slot) VALUES($1,$2,$3,$4)",[id,x.visitId,x.technicianId,x.slot]);
      await c.query("DELETE FROM waiting_list WHERE run_id=$1",[id]);
      for(const [i,v] of result.snapshot.waiting.entries())
        await c.query("INSERT INTO waiting_list(run_id,visit_id,position) VALUES($1,$2,$3)",[id,v,i]);
      await c.query("UPDATE sessions SET data=$3 WHERE run_id=$1 AND id=$2",[id,sid,result.session]);
      await c.query("INSERT INTO call_responses(run_id,event_id,session_id,input,result) VALUES($1,$2,$3,$4,$5)",[id,eid,sid,input,result]);
      await c.query("INSERT INTO document_outbox(run_id,session_id,revision,data) VALUES($1,$2,$3,$4)",[id,sid,result.session.turns.length,result.session]);
      await c.query("COMMIT");
      void this.flush().catch(()=>{});
      return result;
    }catch(e){await c.query("ROLLBACK");throw e;}finally{c.release();}
  }
  private flushing:Promise<void>|null=null;
  async flush():Promise<void>{
    if(this.closing)return;
    if(this.flushing)return this.flushing;
    const work=this.flushBatch();this.flushing=work;
    try{await work;}finally{this.flushing=null;}
  }
  private async flushBatch(){
    try{
      if(!this.mongoReady){
        await this.mongo.connect();
        await this.mongo.db(this.dbName).collection("conversations").createIndex({runId:1,sessionId:1},{unique:true});
        this.mongoReady=true;
      }
      await this.deliverBatch();
      this.documentSync="ready";
    }catch(error){
      this.mongoReady=false;
      this.documentSync="unavailable";
      throw error;
    }
  }
  private async deliverBatch(){
    const rows=await this.pool.query("SELECT run_id,session_id,revision,data FROM document_outbox WHERE NOT delivered ORDER BY revision LIMIT 100");
    const collection=this.mongo.db(this.dbName).collection("conversations");
    for(const r of rows.rows){
      await this.mongo.db(this.dbName).collection("conversation_events").updateOne(
        {_id:(r.run_id+":"+r.session_id+":"+r.revision) as any},
        {$setOnInsert:{runId:r.run_id,sessionId:r.session_id,revision:r.revision,...r.data,handoff:r.data.status==="handoff"}},
        {upsert:true});
      const doc={runId:r.run_id,sessionId:r.session_id,revision:r.revision,...r.data,handoff:r.data.status==="handoff"};
      await collection.updateOne({runId:r.run_id,sessionId:r.session_id},[
        {$replaceWith:{$cond:[
          {$gt:[{$literal:r.revision},{$ifNull:["$revision",-1]}]},
          {$mergeObjects:["$$ROOT",{$literal:doc}]},"$$ROOT"
        ]}}
      ],{upsert:true});
      await this.pool.query("UPDATE document_outbox SET delivered=true WHERE run_id=$1 AND session_id=$2 AND revision=$3",[r.run_id,r.session_id,r.revision]);
    }
  }
  async close(){this.closing=true;if(this.flushing)await this.flushing.catch(()=>{});await this.mongo.close();await this.pool.end();}
}
