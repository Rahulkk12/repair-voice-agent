import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import type {Pool} from "pg";
import type {FastifyInstance} from "fastify";
import {z} from "zod";
import {slots} from "./domain.js";

const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{
  const d=new Date(s+"T00:00:00Z");
  return !Number.isNaN(d.valueOf())&&d.toISOString().slice(0,10)===s;
},"Invalid date");
const allocation=z.object({
  technicianId:z.string().uuid(),visitDate:date,slot:z.enum(slots as [string,...string[]])
});
const booking=z.object({...allocation.shape,appliance:z.string().trim().min(1).max(120)});
class SlotUnavailable extends Error {}

export async function initOperations(pool:Pool){
  await pool.query(await readFile("sql/operations.sql","utf8"));
}

// This store holds actual allocations. It never creates fictional seed records.
export class OperationsStore {
  constructor(private pool:Pool){}
  async list(){
    const technicians=await this.pool.query("SELECT id,name FROM service_technicians ORDER BY name,id");
    const bookings=await this.pool.query(`SELECT id,technician_id AS "technicianId",
      visit_date::text AS "visitDate",to_char(slot,'HH24:MI') AS slot,appliance,status,
      confirmed_at AS "confirmedAt"
      FROM service_bookings ORDER BY visit_date DESC,slot LIMIT 200`);
    return {technicians:technicians.rows,bookings:bookings.rows};
  }
  async addTechnician(name:string){
    const id=randomUUID();
    await this.pool.query("INSERT INTO service_technicians(id,name) VALUES($1,$2)",[id,name]);
    return {id,name};
  }
  async book(b:z.infer<typeof booking>){
    const id=randomUUID();
    await this.pool.query(`INSERT INTO service_bookings(id,technician_id,visit_date,slot,appliance)
      VALUES($1,$2,$3,$4,$5)`,[id,b.technicianId,b.visitDate,b.slot,b.appliance]);
    return {id,...b,status:"booked"};
  }
  async lookup(id:string){
    const r=await this.pool.query(`SELECT id,technician_id AS "technicianId",
      visit_date::text AS "visitDate",to_char(slot,'HH24:MI') AS slot,appliance,status,
      confirmed_at AS "confirmedAt" FROM service_bookings WHERE id=$1`,[id]);
    return r.rows[0]??null;
  }
  async availability(visitDate:string){
    const r=await this.pool.query(`SELECT t.id AS "technicianId",t.name,s.slot
      FROM service_technicians t CROSS JOIN unnest($2::text[]) AS s(slot)
      WHERE NOT EXISTS (SELECT 1 FROM service_bookings b
        WHERE b.technician_id=t.id AND b.visit_date=$1::date
          AND b.slot=s.slot::time AND b.status='booked')
      ORDER BY s.slot,t.name,t.id`,[visitDate,slots]);
    return r.rows;
  }
  async confirm(id:string){
    const r=await this.pool.query(`UPDATE service_bookings
      SET confirmed_at=coalesce(confirmed_at,now()),updated_at=now()
      WHERE id=$1 AND status='booked' RETURNING id,confirmed_at AS "confirmedAt"`,[id]);
    return r.rows[0]??null;
  }
  async reschedule(id:string,b:z.infer<typeof allocation>){
    const r=await this.pool.query(`UPDATE service_bookings SET technician_id=$2,visit_date=$3,
      slot=$4,confirmed_at=NULL,updated_at=now() WHERE id=$1 AND status='booked' RETURNING id`,
      [id,b.technicianId,b.visitDate,b.slot]);
    return r.rowCount?{id,...b,status:"booked"}:null;
  }
  async cancel(id:string){
    const r=await this.pool.query(`UPDATE service_bookings SET status='cancelled',updated_at=now()
      WHERE id=$1 AND status='booked' RETURNING id`,[id]);
    return r.rowCount?{id,status:"cancelled"}:null;
  }
  async rescheduleAvailable(id:string,visitDate:string,slot:string){
    const current=await this.lookup(id);
    if(!current||current.status!=="booked")return null;
    if(current.visitDate===visitDate&&current.slot===slot)return current;
    const candidates=(await this.availability(visitDate)).filter(x=>x.slot===slot);
    candidates.sort((a,b)=>Number(b.technicianId===current.technicianId)-Number(a.technicianId===current.technicianId));
    for(const candidate of candidates){
      try{
        const updated=await this.reschedule(id,{technicianId:candidate.technicianId,visitDate,slot});
        return updated?await this.lookup(id):null;
      }catch(e){
        // Another appointment may have taken this slot since availability was read.
        if((e as {code?:string}).code==="23505")continue;
        throw e;
      }
    }
    throw new SlotUnavailable();
  }
}

export function registerOperations(app:FastifyInstance,pool:Pool){
  const store=new OperationsStore(pool);
  async function respond(reply:any,work:()=>Promise<unknown>){
    try{return await work();}
    catch(e){
      if(e instanceof z.ZodError)return reply.code(400).send({error:"Invalid booking details"});
      if(e instanceof SlotUnavailable)return reply.code(409).send({error:"Requested slot is unavailable"});
      const code=(e as {code?:string}).code;
      if(code==="23505")return reply.code(409).send({error:"That technician is already booked for this slot"});
      if(code==="23503")return reply.code(400).send({error:"Technician not found"});
      throw e;
    }
  }
  app.get("/api/operations",async()=>store.list());
  app.get("/api/operations/availability",async(req,reply)=>respond(reply,async()=>{
    const {visitDate}=z.object({visitDate:date}).parse(req.query);
    return {visitDate,slots:await store.availability(visitDate)};
  }));
  app.get("/api/operations/bookings/:id",async(req,reply)=>respond(reply,async()=>{
    const {id}=z.object({id:z.string().uuid()}).parse(req.params);
    return await store.lookup(id)??reply.code(404).send({error:"Booking not found"});
  }));
  app.post("/api/operations/bookings/:id/confirm",async(req,reply)=>respond(reply,async()=>{
    const {id}=z.object({id:z.string().uuid()}).parse(req.params);
    return await store.confirm(id)??reply.code(404).send({error:"Active booking not found"});
  }));
  app.post("/api/operations/technicians",async(req,reply)=>respond(reply,async()=>{
    const {name}=z.object({name:z.string().trim().min(1).max(100)}).parse(req.body);
    return store.addTechnician(name);
  }));
  app.post("/api/operations/bookings",async(req,reply)=>respond(reply,async()=>store.book(booking.parse(req.body))));
  app.post("/api/operations/bookings/:id/reschedule",async(req,reply)=>respond(reply,async()=>{
    const {id}=z.object({id:z.string().uuid()}).parse(req.params);
    return await store.reschedule(id,allocation.parse(req.body))??reply.code(404).send({error:"Active booking not found"});
  }));
  app.post("/api/operations/bookings/:id/cancel",async(req,reply)=>respond(reply,async()=>{
    const {id}=z.object({id:z.string().uuid()}).parse(req.params);
    return await store.cancel(id)??reply.code(404).send({error:"Active booking not found"});
  }));
  // Conversational actions use a single JSON body for Exotel's API tools.
  // These routes are available only with the operations workspace.
  const reference=z.object({bookingId:z.string().uuid()});
  app.post("/api/operations/agent/lookup",async(req,reply)=>respond(reply,async()=>{
    const {bookingId}=reference.parse(req.body);
    const result=await store.lookup(bookingId);
    return result?{booking:result}:reply.code(404).send({error:"Booking not found"});
  }));
  app.post("/api/operations/agent/confirm",async(req,reply)=>respond(reply,async()=>{
    const {bookingId}=reference.parse(req.body);
    if(!await store.confirm(bookingId))return reply.code(404).send({error:"Active booking not found"});
    return {booking:await store.lookup(bookingId)};
  }));
  app.post("/api/operations/agent/cancel",async(req,reply)=>respond(reply,async()=>{
    const {bookingId}=reference.parse(req.body);
    await store.cancel(bookingId);
    const result=await store.lookup(bookingId);
    return result?{booking:result}:reply.code(404).send({error:"Booking not found"});
  }));
  app.post("/api/operations/agent/availability",async(req,reply)=>respond(reply,async()=>{
    const {visitDate}=z.object({visitDate:date}).parse(req.body);
    return {visitDate,slots:await store.availability(visitDate)};
  }));
  app.post("/api/operations/agent/reschedule",async(req,reply)=>respond(reply,async()=>{
    const {bookingId,visitDate,slot}=reference.extend({visitDate:date,slot:z.enum(slots as [string,...string[]])}).parse(req.body);
    const result=await store.rescheduleAvailable(bookingId,visitDate,slot);
    return result?{booking:result}:reply.code(404).send({error:"Active booking not found"});
  }));
}
