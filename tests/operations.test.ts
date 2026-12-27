import {describe,it,expect,beforeAll,afterAll} from "vitest";
import pg from "pg";
import Fastify from "fastify";
import {initOperations,OperationsStore,registerOperations} from "../src/operations.js";

const url=process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("booking operations",()=>{
  const pool=new pg.Pool({connectionString:url});
  const store=new OperationsStore(pool);
  beforeAll(async()=>{await initOperations(pool);});
  afterAll(async()=>{await pool.end();});
  it("persists, prevents double allocation, reschedules and cancels",async()=>{
    const tech=await store.addTechnician("Integration test technician");
    const allocation={technicianId:tech.id,visitDate:"2099-01-01",slot:"09:00"};
    const b=await store.book({...allocation,appliance:"Washing machine"});
    await expect(store.book({...allocation,appliance:"Fridge"})).rejects.toMatchObject({code:"23505"});
    expect(await store.reschedule(b.id,{...allocation,slot:"11:00"})).toMatchObject({slot:"11:00"});
    expect(await store.cancel(b.id)).toMatchObject({status:"cancelled"});
    expect(await store.reschedule(b.id,allocation)).toBeNull();
    const saved=await store.list();
    expect(saved.bookings.find(x=>x.id===b.id)?.status).toBe("cancelled");
  });
  it("supports voice-agent lookup, confirmation and availability",async()=>{
    const tech=await store.addTechnician("Voice integration test");
    const allocation={technicianId:tech.id,visitDate:"2099-02-01",slot:"14:00"};
    const b=await store.book({...allocation,appliance:"Refrigerator"});
    expect(await store.lookup(b.id)).toMatchObject({id:b.id,status:"booked"});
    const first=await store.confirm(b.id),second=await store.confirm(b.id);
    expect(second?.confirmedAt).toEqual(first?.confirmedAt);
    const available=await store.availability(allocation.visitDate);
    expect(available.some(x=>x.technicianId===tech.id&&x.slot===allocation.slot)).toBe(false);
    await store.reschedule(b.id,{...allocation,slot:"16:00"});
    expect((await store.lookup(b.id))?.confirmedAt).toBeNull();
    await store.cancel(b.id);
    expect(await store.confirm(b.id)).toBeNull();
    expect((await store.lookup(b.id))?.status).toBe("cancelled");
  });
  it("runs the voice-agent actions against real bookings",async()=>{
    const tech=await store.addTechnician("Voice tool integration test");
    const b=await store.book({technicianId:tech.id,visitDate:"2099-03-01",slot:"09:00",appliance:"Microwave"});
    const app=Fastify();
    registerOperations(app,pool);
    const action=async(name:string,payload:unknown)=>app.inject({
      method:"POST",url:"/api/operations/agent/"+name,payload
    });
    try{
      const lookup=await action("lookup",{bookingId:b.id});
      expect(lookup.statusCode).toBe(200);
      expect(lookup.json().booking.id).toBe(b.id);
      expect((await action("confirm",{bookingId:b.id})).json().booking.confirmedAt).toBeTruthy();
      const availability=await action("availability",{visitDate:"2099-03-02"});
      expect(availability.json().slots.length).toBeGreaterThan(0);
      const moved=await action("reschedule",{bookingId:b.id,visitDate:"2099-03-02",slot:"11:00"});
      expect(moved.json().booking).toMatchObject({visitDate:"2099-03-02",slot:"11:00"});
      expect((await action("cancel",{bookingId:b.id})).json().booking.status).toBe("cancelled");
      expect((await action("cancel",{bookingId:b.id})).json().booking.status).toBe("cancelled");
      expect((await action("lookup",{bookingId:"invalid"})).statusCode).toBe(400);
    }finally{await app.close();}
  });
});
