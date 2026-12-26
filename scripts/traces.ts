import {existsSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {Client} from "langsmith";
import {traceable} from "langsmith/traceable";
import {initialSession,processInput,DetailsSchema} from "../src/agent.js";

if(existsSync(".env"))process.loadEnvFile(".env");
if(!process.env.LANGSMITH_API_KEY)throw new Error("Set LANGSMITH_API_KEY to capture hosted traces.");
process.env.LANGSMITH_TRACING="true";
const client=new Client();
const ids:string[]=[];
const options=(name:string)=>({name,client,on_start:(run:any)=>{if(run)ids.push(run.id)}});
const success=traceable(async ()=>{
  let s=initialSession(randomUUID(),"V1");
  s=await processInput(s,{kind:"key",value:"1"});
  return processInput(s,{kind:"text",value:"Washer leaking; near station; 11:00"});
},options("Demo success — confirmed visit"));
const failure=traceable(async ()=>{
  // Deliberate invalid model output demonstrates a failed validation trace.
  return DetailsSchema.parse({applianceProblem:42,landmark:null,preferredSlot:null});
},options("Demo failure — invalid structured output"));
await success();
try{await failure()}catch(e){console.log("Expected validation failure recorded.");}
await client.awaitPendingTraceBatches();
console.log("Trace IDs:",ids.join(", "));
if(process.argv.includes("--share")){
  for(const id of ids)console.log("Shared trace:",await client.shareRun(id));
}else console.log("Open these runs in LangSmith to review and share, or rerun with --share to publish mock traces.");
