import {writeFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {MemoryStore} from "../src/domain.js";
import {scenarios,ruleExtract} from "../src/agent.js";

const store=new MemoryStore();
const results=[];
for(const c of scenarios){
  const run=await store.create(),s=await store.start(run.id,"V1");
  let last;
  for(const input of c.inputs)last=await store.event(run.id,s.id,randomUUID(),input);
  results.push({case:c.id,title:c.title,status:last!.session.status,reason:last!.session.reason,
    steps:last!.session.steps,turns:last!.session.turns,waiting:last!.snapshot.waiting.length});
}
await writeFile("docs/scenario-results.json",JSON.stringify({mode:"deterministic memory workflow",results},null,2)+"\n");
const samples=[
  "Washing machine leaking; near the station; 11:00",
  "Fridge not cooling; opposite the library; morning",
  "Microwave stops heating; near the school; 14:00",
  "Air conditioner noisy; beside the park; evening",
  "Washer door stuck; near the market; 16:00",
  "फ्रिज ठंडा नहीं हो रहा; मंदिर के पास; दोपहर",
  "वॉशिंग मशीन में पानी लीक; स्कूल के पास; सुबह",
  "माइक्रोवेव गरम नहीं करता; पार्क के पास; शाम",
  "एसी में आवाज़; स्टेशन के पास; 11:00",
  "फ्रिज का दरवाजा खराब; बाजार के पास; 16:00"
];
await writeFile("data/extraction-examples.jsonl",samples.map(input=>JSON.stringify({input,output:ruleExtract(input)})).join("\n")+"\n");
console.log("Wrote scenario results and 10 extraction examples.");
