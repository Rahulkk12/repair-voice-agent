import { Annotation, StateGraph, START, END } from "@langchain/langgraph";
import { ChatPromptTemplate } from "@langchain/core/prompts";
import { RunnableLambda } from "@langchain/core/runnables";
import { ChatOllama } from "@langchain/ollama";
import { ChatGroq } from "@langchain/groq";
import { z } from "zod";

export const DetailsSchema = z.object({
  applianceProblem: z.string().nullable(),
  landmark: z.string().nullable(),
  preferredSlot: z.string().nullable()
});
export type Details = z.infer<typeof DetailsSchema>;
export const emptyDetails = (): Details => ({applianceProblem:null,landmark:null,preferredSlot:null});
export type Intent = "confirm"|"cancel"|"reschedule"|"invalid"|"no_answer"|"retract"|"unclear"|"full"|"urgent"|"question"|"opt_out"|"details";
export type Input = {kind:"key"|"text"|"no_answer"; value:string};
export type Session = {
  id:string; visitId:string; status:"active"|"scheduled"|"cancelled"|"handoff"|"no_answer"|"opted_out";
  stage:"choice"|"details"; intent:Intent|null; language?:"hi"|"en"; extractionFailed?:boolean; faqSource?:string; bookingIntent?:"confirm"|"reschedule"; details:Details; retries:number;
  turns:{input:Input; reply:string}[]; steps:string[]; reason:string; reply:string;
};
export const initialSession = (id:string, visitId:string, language:"hi"|"en"="en"):Session => ({
  id,visitId,language,status:"active",stage:"choice",intent:null,details:emptyDetails(),retries:0,turns:[],steps:[],reason:"",
  reply:language==="hi"?"कल की विज़िट की पुष्टि के लिए 1, रद्द करने के लिए 2, समय बदलने के लिए 3 दबाएँ।":"Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule."
});
const faq = [
  {id:"visit-fee",question:"What is the visit inspection fee?",answer:"The mock inspection fee is ₹299. Repair charges are quoted after inspection.",terms:["inspection","visit fee","visit charge","दौरा शुल्क","जांच शुल्क"]},
  {id:"hours",question:"What are your service hours?",answer:"Our mock service hours are 9 AM to 6 PM.",terms:["hours","opening","service time","समय","काम का समय"]},
  {id:"appliances",question:"Which appliances do you repair?",answer:"We service refrigerators, washing machines, microwaves and air conditioners.",terms:["which appliances","appliances do","कौन से उपकरण"]}
];
export const faqSource = faq;
const stopWords=new Set(["what","is","the","are","do","you","your","for","a","an","how","much","will","be","can","of","to"]);
function tokens(text:string):string[]{
  return (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[]).filter(t=>!stopWords.has(t));
}
const documents=faq.map(doc=>tokens([doc.question,...doc.terms].join(" ")));
const vocabulary=[...new Set(documents.flat())];
const idf=new Map(vocabulary.map(t=>[t,Math.log(1+documents.length/(1+documents.filter(d=>d.includes(t)).length))]));
function vector(words:string[]):Map<string,number>{
  const out=new Map<string,number>();
  for(const w of words)if(idf.has(w))out.set(w,(out.get(w)||0)+(idf.get(w)||0));
  return out;
}
function cosine(a:Map<string,number>,b:Map<string,number>):number{
  let dot=0,aa=0,bb=0;
  for(const [k,v] of a){dot+=v*(b.get(k)||0);aa+=v*v;}
  for(const v of b.values())bb+=v*v;
  return aa&&bb?dot/Math.sqrt(aa*bb):0;
}
function retrieve(text:string) {
  const lower=text.toLowerCase();
  if(/(repair|fix|repairs|मरम्मत).*(cost|price|charge|कितना|कीमत)|(cost|price|charge).*(repair|fix)|मरम्मत.*(कितना|कीमत)/iu.test(text) && !/inspection fee|visit fee|visit charge|जांच शुल्क/u.test(lower))return null;
  // A curated phrase must support the match before similarity ranking.
  const query=vector(tokens(text));
  const scored=faq.map((doc,i)=>({
    doc,eligible:doc.terms.some(t=>lower.includes(t)),score:cosine(query,vector(documents[i]))
  })).filter(x=>x.eligible).sort((a,b)=>b.score-a.score);
  return scored[0]?.doc??null;
}
function classify(input:Input, stage:Session["stage"]):Intent {
  if(input.kind==="no_answer") return "no_answer";
  const t=input.value.toLowerCase().trim();
  if(/do not call|don.t call|stop calling|फिर.*कॉल|कॉल.*(मत|नहीं)/u.test(t)) return "opt_out";
  if(/burning|smoke|gas leak|जलने|धुआँ|धुआं|गैस लीक/u.test(t)) return "urgent";
  if(/not be home|won.t be home|not home|actually.*cancel|घर पर नहीं|घर पे नहीं/u.test(t)) return "retract";
  if(input.kind==="key") return t==="1"?"confirm":t==="2"?"cancel":t==="3"?"reschedule":"invalid";
  if(/already full|slot.*full|बुक हो/u.test(t)) return "full";
  if(/how much|cost|price|fee|hours|which appliances|कितना|कीमत|शुल्क|समय क्या/u.test(t)) return "question";
  if(/maybe|sometime|शायद|कभी/u.test(t)) return "unclear";
  if(stage==="details") return "details";
  if(/reschedule|another day|बदल/u.test(t)) return "reschedule";
  if(/cancel|रद्द/u.test(t)) return "cancel";
  if(/confirm|yes|पक्का|हाँ|हां/u.test(t)) return "confirm";
  return "unclear";
}
export function ruleExtract(text:string):Details {
  const clean=(s:string)=>s.trim().replace(/^(problem|landmark|slot|time|समस्या|निशान|समय)\s*[:：-]\s*/iu,"").trim()||null;
  const parts=text.split(/[;|\n]/u).map(x=>x.trim()).filter(Boolean);
  const slot=text.match(/\b(morning|afternoon|evening|[1-9]\s*(?:am|pm)|[12]?\d:\d{2})\b|सुबह|दोपहर|शाम/iu)?.[0]??null;
  if(parts.length>=2)return {applianceProblem:clean(parts[0]),landmark:clean(parts[1]),preferredSlot:parts[2]?clean(parts[2]):slot};
  const landmark=text.match(/(?:near|beside|opposite)\s+([^,.;]+)|(?:के पास|के सामने)\s*([^,.;]+)|([\p{L}\p{M}]+)\s+के (?:पास|सामने)/iu);
  const problem=/washing machine|fridge|refrigerator|microwave|air conditioner|washer|वॉशिंग|फ्रिज|माइक्रोवेव|एसी/iu.test(text)?text.split(/,|;| near | beside | opposite | के पास | के सामने /iu)[0].trim():null;
  return {applianceProblem:problem,landmark:landmark?(landmark[1]||landmark[2]||landmark[3]||null):null,preferredSlot:slot};
}
async function extract(text:string):Promise<Details> {
  const prompt=ChatPromptTemplate.fromMessages([
    ["system","Extract the appliance problem, address landmark and preferred time slot from the Hindi or English reply. Use null for missing information."],
    ["human","{reply}"]
  ]);
  const provider=process.env.MODEL_PROVIDER||"rules";
  const model=provider==="ollama"
    ? new ChatOllama({model:process.env.OLLAMA_MODEL||"qwen2.5:3b",baseUrl:process.env.OLLAMA_BASE_URL||"http://localhost:11434"}).withStructuredOutput(DetailsSchema)
    : provider==="groq"
    ? new ChatGroq({model:process.env.GROQ_MODEL||"llama-3.3-70b-versatile",apiKey:process.env.GROQ_API_KEY}).withStructuredOutput(DetailsSchema)
    : RunnableLambda.from(async (value: {toString:()=>string})=>{
        const content=value.toString().replace(/^[\s\S]*Human:\s*/u,"");
        return ruleExtract(content);
      });
  return DetailsSchema.parse(await prompt.pipe(model as any).invoke({reply:text}));
}
const GraphState=Annotation.Root({
  session:Annotation<Session>(), input:Annotation<Input>(), intent:Annotation<Intent>(), source:Annotation<string|null>()
});
type State=typeof GraphState.State;
const calling=(s:State)=>({intent:classify(s.input,s.session.stage),session:{...s.session,steps:["Calling agent"]}});
const detail=async(s:State)=>{
  let details:Details;
  try{details=await extract(s.input.value);}
  catch{return {session:{...s.session,extractionFailed:true,steps:[...s.session.steps,"Detail agent"]}};}
  const merged={applianceProblem:details.applianceProblem||s.session.details.applianceProblem,landmark:details.landmark||s.session.details.landmark,preferredSlot:details.preferredSlot||s.session.details.preferredSlot};
  return {session:{...s.session,details:merged,steps:[...s.session.steps,"Detail agent"]}};
};
const faqNode=(s:State)=>{
  const doc=retrieve(s.input.value);
  return {source:doc?.id??null,session:{...s.session,faqSource:doc?.id,reply:doc?.answer??"I don’t have that information. I’ll pass your question to a person.",steps:[...s.session.steps,"FAQ retrieval"]}};
};
const decision=(s:State)=>{
  const a={...s.session,intent:s.intent,steps:[...s.session.steps,"Decision agent"]};
  if(a.extractionFailed){
    a.status="handoff";a.reason="Structured extraction failed; a person must review the reply.";
    a.reply="I’ll pass this to our service team for review.";
  } else if(s.intent==="confirm"||s.intent==="reschedule"){
    a.stage="details"; a.reply="Please share the appliance problem, a nearby landmark and your preferred time slot."; a.reason="Collect details before finalizing the visit.";
  } else if(s.intent==="details"){
    if(!a.details.applianceProblem||!a.details.landmark||!a.details.preferredSlot){
      a.reply="Please provide the missing problem, landmark or time slot."; a.reason="Details are incomplete.";
    } else {
      a.status="scheduled"; a.reply="Thank you. Your visit details have been recorded."; a.reason="Details are complete and ready for scheduling.";
    }
  } else if(s.intent==="cancel"||s.intent==="retract"){
    a.status="cancelled"; a.reply="Your visit is cancelled."; a.reason=s.intent==="retract"?"Customer corrected the earlier confirmation.":"Customer cancelled the visit.";
  } else if(s.intent==="no_answer"){
    a.status="no_answer"; a.reply="No answer recorded."; a.reason="No response; retain booking for human follow-up.";
  } else if(s.intent==="opt_out"){
    a.status="opted_out"; a.reply="Understood. We will not call you again."; a.reason="Customer requested no further calls.";
  } else if(s.intent==="invalid"){
    a.retries++; a.reply="Please press 1, 2 or 3."; a.reason="Invalid keypad selection.";
    if(a.retries>=2){a.status="handoff";a.reason="Repeated invalid keypad selections.";}
  } else if(s.intent==="question"&&s.source){
    a.reason="Answer supported by FAQ: "+s.source;
  } else {
    a.status="handoff"; a.reason=s.intent==="urgent"?"Urgent appliance report requires immediate human review.":s.intent==="full"?"Requested slot is full.":s.intent==="question"?"No matching FAQ answer.":"Customer intent or time is unclear.";
    if(s.intent!=="question") a.reply="I’ll pass this to our service team for review.";
  }
  return {session:a};
};
export const agentGraph=new StateGraph(GraphState)
  .addNode("calling",calling)
  .addNode("detail",detail)
  .addNode("faq",faqNode)
  .addNode("decision",decision)
  .addNode("human", (s:State)=>({session:{...s.session,steps:[...s.session.steps,"Human handoff"]}}))
  .addEdge(START,"calling")
  .addConditionalEdges("calling",s=>s.intent==="details"?"detail":s.intent==="question"?"faq":"decision")
  .addEdge("detail","decision")
  .addEdge("faq","decision")
  .addConditionalEdges("decision",s=>s.session.status==="handoff"?"human":END)
  .addEdge("human",END).compile();

const hindiReplies:Record<string,string>={
  "Please share the appliance problem, a nearby landmark and your preferred time slot.":"कृपया उपकरण की समस्या, पास की पहचान और सुविधाजनक समय बताएँ।",
  "Please provide the missing problem, landmark or time slot.":"कृपया बाकी जानकारी बताएँ, जैसे समस्या, पास की पहचान या समय।",
  "Thank you. Your visit details have been recorded.":"धन्यवाद। आपकी विज़िट की जानकारी दर्ज कर ली गई है।",
  "Your visit is cancelled.":"आपकी विज़िट रद्द कर दी गई है।",
  "No answer recorded.":"जवाब नहीं मिला।",
  "Understood. We will not call you again.":"समझ गया। हम आपको दोबारा कॉल नहीं करेंगे।",
  "Please press 1, 2 or 3.":"कृपया 1, 2 या 3 दबाएँ।",
  "I’ll pass this to our service team for review.":"मैं इसे हमारी सेवा टीम को समीक्षा के लिए भेज रहा हूँ।",
  "I don’t have that information. I’ll pass your question to a person.":"मेरे पास यह जानकारी नहीं है। मैं आपका सवाल हमारी टीम को भेज दूँगा।",
  "The mock inspection fee is ₹299. Repair charges are quoted after inspection.":"जाँच शुल्क ₹299 है। मरम्मत की कीमत जाँच के बाद बताई जाएगी।",
  "Our mock service hours are 9 AM to 6 PM.":"हमारी सेवा सुबह 9 बजे से शाम 6 बजे तक उपलब्ध है।",
  "We service refrigerators, washing machines, microwaves and air conditioners.":"हम फ्रिज, वॉशिंग मशीन, माइक्रोवेव और एसी की मरम्मत करते हैं।"
};
export async function processInput(session:Session,input:Input):Promise<Session>{
  const result=await agentGraph.invoke({session,input,intent:"unclear",source:null},{runName:"Repair visit workflow"});
  const next=result.session;
  const language=/[\u0900-\u097F]/u.test(input.value)?"hi":session.language||"en";
  const reply=language==="hi"?(hindiReplies[next.reply]||next.reply):next.reply;
  return {...next,language,reply,turns:[...session.turns,{input,reply}]};
}

export const scenarios:{id:number;title:string;description:string;inputs:Input[]}[]=[
  {id:1,title:"Invalid keypad",description:"Customer presses 7.",inputs:[{kind:"key",value:"7"}]},
  {id:2,title:"No answer",description:"The call is not answered.",inputs:[{kind:"no_answer",value:""}]},
  {id:3,title:"Confirmation retracted",description:"Customer confirms, then says they will be away.",inputs:[{kind:"key",value:"1"},{kind:"text",value:"Actually, I will not be home"}]},
  {id:4,title:"Unclear time",description:"Customer gives an uncertain time.",inputs:[{kind:"text",value:"Come sometime after lunch, maybe"}]},
  {id:5,title:"Full slot",description:"Customer requests an already full slot.",inputs:[{kind:"text",value:"That slot is already full"}]},
  {id:6,title:"Urgent report",description:"Customer reports a burning smell.",inputs:[{kind:"key",value:"1"},{kind:"text",value:"There is a burning smell from the washing machine"}]},
  {id:7,title:"Unknown price",description:"Customer asks for an unknown repair cost.",inputs:[{kind:"text",value:"How much will the repair cost?"}]},
  {id:8,title:"Opt out",description:"Customer asks for no further calls.",inputs:[{kind:"text",value:"Do not call me again"}]}
];



