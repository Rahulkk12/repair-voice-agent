import {describe,it,expect,beforeAll,afterAll} from "vitest";
import pg from "pg";
import {initOperations,OperationsStore} from "../src/operations.js";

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
});
