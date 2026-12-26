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

export async function initOperations(pool:Pool){
  await pool.query(await readFile("sql/operations.sql","utf8"));
}

// This store holds actual allocations. It never creates fictional seed records.
export class OperationsStore {
  constructor(private pool:Pool){}
  async list(){
    const technicians=await this.pool.query("SELECT id,name FROM service_technicians ORDER BY name,id");
    const bookings=await this.pool.query(`SELECT id,technician_id AS "technicianId",
      visit_date::text AS "visitDate",to_char(slot,'HH24:MI') AS slot,appliance,status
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
  async reschedule(id:string,b:z.infer<typeof allocation>){
    const r=await this.pool.query(`UPDATE service_bookings SET technician_id=$2,visit_date=$3,
      slot=$4,updated_at=now() WHERE id=$1 AND status='booked' RETURNING id`,
      [id,b.technicianId,b.visitDate,b.slot]);
    return r.rowCount?{id,...b,status:"booked"}:null;
  }
  async cancel(id:string){
    const r=await this.pool.query(`UPDATE service_bookings SET status='cancelled',updated_at=now()
      WHERE id=$1 AND status='booked' RETURNING id`,[id]);
    return r.rowCount?{id,status:"cancelled"}:null;
  }
}

export function registerOperations(app:FastifyInstance,pool:Pool){
  const store=new OperationsStore(pool);
  async function respond(reply:any,work:()=>Promise<unknown>){
    try{return await work();}
    catch(e){
      if(e instanceof z.ZodError)return reply.code(400).send({error:"Invalid booking details"});
      const code=(e as {code?:string}).code;
      if(code==="23505")return reply.code(409).send({error:"That technician is already booked for this slot"});
      if(code==="23503")return reply.code(400).send({error:"Technician not found"});
      throw e;
    }
  }
  app.get("/api/operations",async()=>store.list());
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
}
