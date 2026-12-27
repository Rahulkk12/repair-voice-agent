import {existsSync} from "node:fs";
import {resolve} from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {DatabaseStore} from "./database.js";
import {MemoryStore,type Store} from "./domain.js";
import {scenarios} from "./agent.js";
import {initOperations,registerOperations} from "./operations.js";

if(existsSync(".env"))process.loadEnvFile(".env");
const app=Fastify({logger:true,bodyLimit:16384});
// Reviewers often post with a JSON content type and no body on routes that
// take no payload. Accept an empty body as an empty object instead of failing.
app.addContentTypeParser("application/json",{parseAs:"string"},(_req,body,done)=>{
  const raw=String(body).trim();
  if(!raw)return done(null,{});
  try{done(null,JSON.parse(raw));}catch{const e=new Error("Invalid JSON body");(e as {statusCode?:number}).statusCode=400;done(e,undefined);}
});
let store:Store;
let database:DatabaseStore|undefined;
let syncTimer:ReturnType<typeof setInterval>|undefined;
if(process.env.DEMO_MEMORY==="true"){
  if(process.env.RENDER)throw new Error("Hosted deployment requires databases");
  store=new MemoryStore();
}else{
  if(!process.env.DATABASE_URL||!process.env.MONGODB_URL)throw new Error("DATABASE_URL and MONGODB_URL are required");
  const db=new DatabaseStore(process.env.DATABASE_URL,process.env.MONGODB_URL,process.env.MONGODB_DB||"repair_voice");
  await db.init();store=db;database=db;
  // PostgreSQL owns the workflow and durable outbox. Document sync is independent.
  const sync=()=>void db.flush().catch(()=>app.log.warn("Document sync unavailable; pending entries retained"));
  sync();
  syncTimer=setInterval(sync,15000);syncTimer.unref();
}
const uuid=z.string().uuid();
if(process.env.OPERATIONS_ENABLED==="true"){
  if(!database)throw new Error("Operations require PostgreSQL");
  await initOperations(database.pool);
  registerOperations(app,database.pool);
}
const runParam=z.object({runId:uuid});
const inputSchema=z.object({kind:z.enum(["key","text","no_answer"]),value:z.string().max(2000)});
app.setErrorHandler((error,_req,reply)=>{
  if(error instanceof z.ZodError)return reply.code(400).send({error:"Invalid request"});
  const known=/not found|Select a booked visit|opted out|Session has ended|Event ID already used/;
  if(error instanceof Error && known.test(error.message))return reply.code(400).send({error:error.message});
  // Preserve framework client errors (unsupported media type, empty or invalid body)
  // instead of reporting them as server failures.
  const status=(error as {statusCode?:number}).statusCode;
  if(typeof status==="number"&&status>=400&&status<500)return reply.code(status).send({error:error instanceof Error?error.message:"Request could not be processed"});
  app.log.error(error);return reply.code(500).send({error:"The operation could not be completed. Please try again."});
});
app.get("/api/health",async()=>({
  status:"ok",mode:store instanceof MemoryStore?"memory":"database",
  documentSync:database?.documentSync??"not_applicable",
  operationsEnabled:process.env.OPERATIONS_ENABLED==="true"
}));
app.get("/api/scenarios",async()=>scenarios.map(({id,title,description})=>({id,title,description})));
app.post("/api/runs",async()=>store.create());
app.get("/api/runs/:runId",async(req,reply)=>{
  const {runId}=runParam.parse(req.params);const s=await store.get(runId);
  return s??reply.code(404).send({error:"Demo run not found"});
});
app.get("/api/runs/:runId/sessions",async req=>{
  const {runId}=runParam.parse(req.params);
  return store.listSessions(runId);
});
app.post("/api/runs/:runId/sessions",async req=>{
  const {runId}=runParam.parse(req.params);
  const {visitId,language}=z.object({visitId:z.string().max(20),language:z.enum(["hi","en"]).default("en")}).parse(req.body);
  return store.start(runId,visitId,language);
});
app.post("/api/runs/:runId/sessions/:sessionId/events",async req=>{
  const {runId,sessionId}=z.object({runId:uuid,sessionId:uuid}).parse(req.params);
  const {eventId,input}=z.object({eventId:uuid,input:inputSchema}).parse(req.body);
  return store.event(runId,sessionId,eventId,input);
});
app.post("/api/scenarios/:id/run",async req=>{
  const {id}=z.object({id:z.coerce.number().int()}).parse(req.params);
  const scenario=scenarios.find(s=>s.id===id);
  if(!scenario)throw new Error("Scenario not found");
  // Each scenario gets a fresh dataset, independently of other reviewers.
  let snapshot=await store.create();
  let session=await store.start(snapshot.id,"V1");
  for(const input of scenario.inputs){
    const result=await store.event(snapshot.id,session.id,randomUUID(),input);
    session=result.session;snapshot=result.snapshot;
  }
  return {session,snapshot};
});
if(existsSync("web-dist"))await app.register(fastifyStatic,{root:resolve("web-dist")});
app.addHook("onClose",async()=>{if(syncTimer)clearInterval(syncTimer);await store.close();});
await app.listen({port:Number(process.env.PORT||3000),host:"0.0.0.0"});

