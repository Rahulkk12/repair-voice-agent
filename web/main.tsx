import React, {useEffect,useState} from "react";
import {createRoot} from "react-dom/client";
import {Operations} from "./operations";
import {speakText,micMessage,ensureMic,canRecognise} from "./speech";
import "./style.css";

type Customer={id:string;name:string;language:string;optedOut:boolean};
type Visit={id:string;customerId:string;appliance:string;status:string};
type Booking={visitId:string;technicianId:string;slot:string};
type Snapshot={id:string;date:string;customers:Customer[];visits:Visit[];technicians:{id:string;name:string}[];waiting:string[];schedule:Booking[]};
type Input={kind:"key"|"text"|"no_answer";value:string};
type Session={id:string;visitId:string;status:string;stage:string;details:Record<string,string|null>;turns:{input:Input;reply:string}[];steps:string[];reason:string;reply:string};
type Scenario={id:number;title:string;description:string};
type Result={session:Session;snapshot:Snapshot};
type Page="Overview"|"Call simulator"|"Schedule"|"Human review";
const paths:Record<string,string>={
  grid:"M3 3h8v8H3z M15 3h6v8h-6z M3 15h8v6H3z M15 15h6v6h-6z",
  phone:"M5 3l4 1 1 5-3 2c2 3 3 4 6 6l2-3 5 1 1 4c-1 3-5 3-8 1C7 16 3 11 3 6c0-2 1-3 2-3z",
  calendar:"M4 6h16v15H4z M8 3v6 M16 3v6 M4 11h16",
  person:"M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21v-2c0-4 4-6 8-6s8 2 8 6v2",
  clock:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5l4 2",
  users:"M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M2 21v-2c0-4 3-6 7-6s7 2 7 6v2 M16 5c4 0 5 6 1 7 M19 14c3 1 4 3 4 6",
  arrow:"M4 12h15 M14 7l5 5-5 5",
  play:"M8 4l12 8-12 8z",
  wave:"M2 12h3l2-7 4 15 4-17 3 12 2-3h3",
  alert:"M12 3l10 18H2z M12 9v5 M12 17v1",
  list:"M8 5h13 M8 12h13 M8 19h13 M3 5h1 M3 12h1 M3 19h1",
  mic:"M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3 M8 22h8",
  check:"M4 12l5 5L20 6"
};
function Icon({name,size=20}:{name:string;size?:number}){return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]||paths.wave}/></svg>}
async function api<T>(path:string,body?:unknown):Promise<T>{
  const r=await fetch("/api"+path,{method:body===undefined?"GET":"POST",headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json();if(!r.ok)throw new Error(data.error||"Request failed");return data as T;
}
function WaveArt(){return <svg className="wave-art" viewBox="0 0 430 180" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
  {Array.from({length:15},(_,j)=>{
    const pts=Array.from({length:150},(_,i)=>{
      const x=i*2.95, envelope=Math.pow(Math.sin(Math.PI*i/149),1.7);
      const y=90+Math.sin(i*.24+j*.19)*envelope*(48+j*1.7)+(j-7)*2.2;
      return x.toFixed(1)+","+y.toFixed(1);
    }).join(" ");
    return <polyline key={j} points={pts} fill="none" stroke={j%3===0?"#a0f5d9":"#43d5bd"} strokeOpacity={.28+j*.038} strokeWidth="1.15"/>;
  })}
</svg>}
const nav:[Page,string][]=[["Overview","grid"],["Call simulator","phone"],["Schedule","calendar"],["Human review","person"]];
const statusLabel=(s:string)=>({booked:"Booked",confirmed:"Confirmed",promoted:"From waiting list",review:"Review",cancelled:"Cancelled",no_answer:"No answer",opted_out:"Opted out",handoff:"Human handoff",scheduled:"Scheduled",active:"In progress"}[s]||s);
function Badge({value}:{value:string}){return <span className={"badge "+(["confirmed","scheduled","promoted"].includes(value)?"good":["review","handoff","no_answer"].includes(value)?"warn":value==="cancelled"||value==="opted_out"?"muted":"neutral")}>{statusLabel(value)}</span>}
function App(){
  const [page,setPage]=useState<Page>("Overview");
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [scenarios,setScenarios]=useState<Scenario[]>([]);
  const [result,setResult]=useState<Result|null>(null);
  const [session,setSession]=useState<Session|null>(null);
  const [visit,setVisit]=useState("V1");
  const [text,setText]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState<number|null>(null);
  const [reviewVisits,setReviewVisits]=useState<Session[]>([]);
  const [voice,setVoice]=useState(false);
  const [listening,setListening]=useState(false);
  const [lang,setLang]=useState("en-IN");
  const [ready,setReady]=useState(false);
  const [tech,setTech]=useState("all");
  const [syncStatus,setSyncStatus]=useState("pending");
  const [operationsEnabled,setOperationsEnabled]=useState(false);
  useEffect(()=>{
    let active=true;
    const refresh=()=>api<{documentSync:string;operationsEnabled:boolean}>("/health")
      .then(h=>{if(active){setSyncStatus(h.documentSync);setOperationsEnabled(h.operationsEnabled)}})
      .catch(()=>{if(active)setSyncStatus("unknown")});
    void refresh();
    const timer=setInterval(()=>void refresh(),15000);
    return ()=>{active=false;clearInterval(timer)};
  },[]);
  useEffect(()=>{
    async function load(){
      const saved=localStorage.getItem("repair-demo-run");
      let s:Snapshot;
      if(saved){try{s=await api<Snapshot>("/runs/"+saved)}catch{s=await api<Snapshot>("/runs",{})}}
      else s=await api<Snapshot>("/runs",{});
      const c=await api<Scenario[]>("/scenarios");
      setSnapshot(s);setScenarios(c);setReady(true);
    }
    void load().catch(e=>setError(e.message));
  },[]);
  useEffect(()=>{
    if(!snapshot)return;
    localStorage.setItem("repair-demo-run",snapshot.id);
    let active=true;
    api<Session[]>("/runs/"+snapshot.id+"/sessions").then(rows=>{if(active)setReviewVisits(rows.filter(s=>s.status==="handoff"))}).catch(()=>{});
    return ()=>{active=false};
  },[snapshot?.id]);
  const run=async(fn:()=>Promise<void>)=>{setBusy(true);setError("");try{await fn()}catch(e){
    const m=e instanceof Error?e.message:"Something went wrong";
    setError(m==="Select a booked visit"?"This workspace has no visits yet. Set SEED_DEMO_DATA=true in .env to load the assignment dataset, or add bookings in the operations workspace.":m);
  }finally{setBusy(false)}};
  function update(r:Result){setSnapshot(r.snapshot);setResult(r);if(!r.snapshot.schedule.some(b=>b.visitId===visit))setVisit(r.snapshot.schedule[0]?.visitId||"");setSession(r.session);
    if(r.session.status==="handoff")setReviewVisits(old=>[...old.filter(x=>x.id!==r.session.id),r.session]);
    if(voice)speak(r.session.reply);
  }
  const scenario=(id:number)=>run(async()=>{const r=await api<Result>("/scenarios/"+id+"/run",{});setReviewVisits([]);setSelected(id);update(r);});
  const start=()=>run(async()=>{if(!snapshot)return;const s=await api<Session>("/runs/"+snapshot.id+"/sessions",{visitId:visit,language:lang==="hi-IN"?"hi":"en"});setSession(s);setResult(null);setSelected(null);
    if(voice)speak(s.reply);
  });
  const send=(input:Input)=>run(async()=>{if(!snapshot||!session)return;
    const r=await api<Result>("/runs/"+snapshot.id+"/sessions/"+session.id+"/events",{eventId:crypto.randomUUID(),input});update(r);setText("");
  });
  const speak=(text:string)=>speakText(text,lang);
  function listen(){
    if(listening)return;
    const w=window as any;
    const Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
    if(!Recognition||!canRecognise()){setError("Speech recognition is not supported in this browser. Chrome or Edge work best — you can type your reply instead.");return;}
    // Clear any message left over from an earlier attempt so the panel is honest
    // about what is happening right now.
    setError("");
    setListening(true);
    let settled=false;
    let heard="";
    let timer:any=null;
    const finish=(msg?:string)=>{
      if(settled)return;
      settled=true;
      if(timer)clearTimeout(timer);
      setListening(false);
      if(msg)setError(msg);
    };
    const begin=()=>{
      if(settled)return;
      const recognition=new Recognition();
      recognition.lang=lang;
      recognition.interimResults=false;
      recognition.maxAlternatives=1;
      recognition.onstart=()=>{
        // Already listening: stop counting down and let the browser itself
        // report "no speech" if nobody says anything.
        if(timer)clearTimeout(timer);
        timer=null;
        setError("");
      };
      recognition.onresult=(e:any)=>{
        heard=e?.results?.[0]?.[0]?.transcript||"";
        if(heard)setText(heard);
        finish(heard?undefined:"I could not hear that clearly. Please try again, or type your reply.");
      };
      recognition.onerror=(e:any)=>{
        const code=e?.error;
        if(code==="not-allowed"||code==="service-not-allowed")
          finish("Microphone access was blocked. Allow the microphone for this site, then press Speak again — or type your reply.");
        else if(code==="no-speech")
          finish("No speech was detected. Nothing was captured — please try again, or type your reply.");
        else if(code==="audio-capture")
          finish("No microphone was found. You can type your reply instead.");
        else if(code==="aborted") finish();
        else finish("Speech input could not be completed ("+(code||"unknown")+"). You can still type your reply.");
      };
      recognition.onend=()=>finish(heard?undefined:"I did not catch that. Please try again, or type your reply.");
      try{recognition.start();}catch{finish("Speech recognition could not start. Please try again, or type your reply.");return;}
      // Guards only the "never started" case (permission prompt left pending, or
      // the browser's speech service unavailable). Cleared as soon as onstart fires.
      timer=setTimeout(()=>{
        try{recognition.stop();}catch{}
        finish("The browser's speech service did not respond. Check the microphone permission, try Chrome or Edge, or type your reply.");
      },15000);
    };
    // Confirm the microphone actually opens first, so a blocked or missing mic is
    // reported immediately instead of hanging behind a silent recognition session.
    ensureMic().then(begin).catch((e:any)=>finish(micMessage(e&&e.name,"reply")));
  }
  function navigate(p:Page){setPage(p);setError("");}
  const customer=(id:string)=>{const v=snapshot?.visits.find(x=>x.id===id);return snapshot?.customers.find(x=>x.id===v?.customerId)?.name||id};
  const techName=(id:string)=>snapshot?.technicians.find(t=>t.id===id)?.name||id;
  const reset=()=>run(async()=>{const s=await api<Snapshot>("/runs",{});setSnapshot(s);setSession(null);setResult(null);setSelected(null);setReviewVisits([]);});
  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Icon name="wave" size={27}/></div><div><strong>Repair Desk</strong><small>VOICE OPERATIONS</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{nav.map(([p,i])=><button key={p} className={page===p?"nav active":"nav"} onClick={()=>navigate(p)}><Icon name={i}/>{p}</button>)}</nav>
      <div className="sidebar-bottom"><div className="demo-dot"/> Demo workspace <span>No real customer data</span>
        {syncStatus==="unavailable"&&<span>Document sync pending</span>}
      </div>
    </aside>
    <main>
      <header className="topbar"><div><span className="crumb">Workspace</span><span className="slash">/</span><strong>{page}</strong></div><div className="online"><i/> Demo environment</div>
        {operationsEnabled&&<a href="/?workspace=operations">Booking operations</a>}</header>
      <div className="content">
        {error&&<div className="error" role="alert">{error} <button onClick={()=>setError("")}>Dismiss</button></div>}
        {!ready&&!error&&<div className="panel">Loading workspace…</div>}
        {ready&&snapshot&&<>
        {page==="Overview"&&<>
          <div className="eyebrow">OPERATIONS CONTROL CENTER</div>
          <div className="title-row"><div><h1>Voice operations</h1><p className="sub">Manage tomorrow’s repair visits from one workspace.</p></div><button className="outline" disabled={busy} onClick={reset}>Reset workspace</button></div>
          <section className="hero"><div className="hero-copy"><div className="hero-tag"><Icon name="wave" size={15}/> AGENT WORKSPACE</div><h2>Every call, connected.</h2><p>Simulate a customer conversation, inspect agent decisions and see the schedule update.</p><button className="primary" onClick={()=>navigate("Call simulator")}><Icon name="phone" size={17}/> Open call simulator <Icon name="arrow" size={16}/></button></div><WaveArt/></section>
          <div className="stats">
            {[["calendar","Booked visits",String(snapshot.schedule.length),"Tomorrow’s schedule"],["users","Technicians",String(snapshot.technicians.length),"Available team"],["clock","Waiting list",String(snapshot.waiting.length),"Awaiting a slot"],["alert","Review cases",String(snapshot.visits.filter(v=>v.status==="review").length),"Needs attention"]].map(([i,l,n,d])=><div className="stat" key={l}><div className="stat-icon"><Icon name={i}/></div><div className="stat-label">{l}</div><div className="stat-num">{n}</div><small>{d}</small></div>)}
          </div>
          <div className="section-head"><div><div className="eyebrow">ASSIGNMENT LAB</div><h2>Scenario library</h2><p className="sub">Run a case against a fresh workspace.</p></div><span className="count">{scenarios.length} cases</span></div>
          <div className="scenario-grid">{scenarios.map(c=><button key={c.id} className={"scenario "+(selected===c.id?"selected":"")} disabled={busy} onClick={()=>void scenario(c.id)}><div className="scenario-top"><span className="case-num">CASE {String(c.id).padStart(2,"0")}</span><span className="play"><Icon name="play" size={15}/></span></div><strong>{c.title}</strong><p>{c.description}</p></button>)}</div>
          {result&&selected&&<Inspector result={result}/>}
        </>}
        {page==="Call simulator"&&<>
          <div className="eyebrow">CONVERSATION WORKSPACE</div><h1>Call simulator</h1><p className="sub">Practice a complete call using keypad, text or optional browser speech.</p>
          <div className="two-col"><section className="panel"><h2>Start a call</h2><label>Booked visit<select value={visit} onChange={e=>setVisit(e.target.value)}>{snapshot.schedule.map(b=><option key={b.visitId} value={b.visitId}>{customer(b.visitId)} · {b.slot}</option>)}</select></label>
          <label>Speech language<select value={lang} onChange={e=>setLang(e.target.value)}><option value="en-IN">English (India)</option><option value="hi-IN">Hindi (India)</option></select></label>
          <label className="check"><input type="checkbox" checked={voice} onChange={e=>setVoice(e.target.checked)}/> Read agent replies aloud</label>
          <p className="hint">Use fictional details only. Speech availability depends on your browser. Microphone input may use your browser’s speech service.</p>
          <button className="primary" disabled={busy} onClick={()=>void start()}><Icon name="phone" size={16}/> Start simulated call</button>
          </section><section className="panel"><h2>Conversation</h2>
          {!session?<div className="empty">Start a simulated call to see the agent’s prompts here.</div>:<>
            <Badge value={session.status}/><div className="chat"><div className="bubble agent">{lang==="hi-IN"?"कल की विज़िट की पुष्टि के लिए 1, रद्द करने के लिए 2, समय बदलने के लिए 3 दबाएँ।":"Press 1 to confirm tomorrow’s visit, 2 to cancel, 3 to reschedule."}</div>
            {session.turns.map((t,i)=><React.Fragment key={i}><div className="bubble customer">{t.input.kind==="no_answer"?"No answer":t.input.value}</div><div className="bubble agent">{t.reply}</div></React.Fragment>)}</div>
            {session.status==="active"&&<><div className="keys">{["1","2","3","7"].map(k=><button key={k} disabled={busy} onClick={()=>void send({kind:"key",value:k})}>{k}</button>)}<button disabled={busy} onClick={()=>void send({kind:"no_answer",value:""})}>No answer</button></div>
            <form onSubmit={e=>{e.preventDefault();if(text.trim())void send({kind:"text",value:text.trim()})}}><label>Customer reply<input value={text} onChange={e=>setText(e.target.value)} placeholder="Fictional problem; landmark; preferred time"/></label><div className="actions"><button className="primary" disabled={busy||!text.trim()}>Send reply</button><button type="button" className={"outline"+(listening?" listening":"")} disabled={listening||busy} onClick={listen}><Icon name="mic" size={16}/> {listening?"Listening…":"Speak"}</button></div></form></>}
          </>}
          </section></div>
          {result&&!selected&&<Inspector result={result}/>}
        </>}
        {page==="Schedule"&&<>
          <div className="eyebrow">DISPATCH</div><h1>Technician schedule</h1><p className="sub">Tomorrow · {snapshot.date} · Asia/Kolkata</p>
          <section className="panel"><div className="section-head"><h2>Visit allocation</h2><select value={tech} onChange={e=>setTech(e.target.value)}><option value="all">All technicians</option>{snapshot.technicians.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <div className="table-wrap"><table><thead><tr><th>Technician</th><th>Time</th><th>Customer</th><th>Appliance</th><th>Status</th></tr></thead><tbody>
          {snapshot.schedule.filter(b=>tech==="all"||b.technicianId===tech).sort((a,b)=>a.technicianId.localeCompare(b.technicianId)||a.slot.localeCompare(b.slot)).map(b=><tr key={b.visitId}><td>{techName(b.technicianId)}</td><td>{b.slot}</td><td>{customer(b.visitId)}</td><td>{snapshot.visits.find(v=>v.id===b.visitId)?.appliance}</td><td><Badge value={snapshot.visits.find(v=>v.id===b.visitId)?.status||"booked"}/></td></tr>)}
          {snapshot.schedule.filter(b=>tech==="all"||b.technicianId===tech).length===0&&<tr><td colSpan={5}><div className="empty">No visits scheduled for {snapshot.date}. This workspace starts without seeded records.</div></td></tr>}
          </tbody></table></div></section>
          <section className="panel"><h2>Waiting list</h2>{snapshot.waiting.length?snapshot.waiting.map((id,i)=><div className="list-row" key={id}><span>{i+1}. {customer(id)}</span><span>{snapshot.visits.find(v=>v.id===id)?.appliance}</span></div>):<p className="hint">No customers waiting.</p>}</section>
        </>}
        {page==="Human review"&&<>
          <div className="eyebrow">HUMAN HANDOFF</div><h1>Review queue</h1><p className="sub">Cases requiring a person in this workspace.</p>
          <section className="panel">{snapshot.visits.filter(v=>v.status==="review").length===0?<div className="empty">No cases require review. Run an urgent or unclear scenario to see a handoff.</div>:
          snapshot.visits.filter(v=>v.status==="review").map(v=><div className="list-row" key={v.id}><strong>{customer(v.id)}</strong><span>{reviewVisits.find(s=>s.visitId===v.id)?.reason||"Human review required"}</span><Badge value="review"/></div>)}</section>
          {result?.session.status==="handoff"&&<Inspector result={result}/>}
        </>}
        </>}
        <footer>Repair Desk · Voice operations workspace</footer>
      </div>
    </main>
  </div>
}
function Inspector({result}:{result:Result}){
  const s=result.session;
  return <section className="panel inspector"><div className="section-head"><div><div className="eyebrow">RUN INSPECTOR</div><h2>Agent result</h2></div><Badge value={s.status}/></div>
    <div className="steps">{s.steps.map((x,i)=><span key={i}><b>{i+1}</b>{x}</span>)}</div>
    <p><strong>Decision reason</strong></p><p className="reason">{s.reason||"Awaiting input"}</p>
    <div className="inspect-grid">
      <div><h3>Conversation</h3>{s.turns.length===0?<div className="empty">No turns recorded.</div>:s.turns.map((t,i)=><div className="turn" key={i}>
        <div className="said"><span className="who">Customer</span>{t.input.kind==="no_answer"?"No answer":t.input.value||"—"}</div>
        <div className="said from-agent"><span className="who">Agent</span>{t.reply}</div>
      </div>)}</div>
      <div><h3>Extracted JSON</h3>
        <dl className="fields">
          <div><dt>Appliance problem</dt><dd>{s.details.applianceProblem||"—"}</dd></div>
          <div><dt>Landmark</dt><dd>{s.details.landmark||"—"}</dd></div>
          <div><dt>Preferred slot</dt><dd>{s.details.preferredSlot||"—"}</dd></div>
        </dl>
        {!s.details.applianceProblem&&!s.details.landmark&&!s.details.preferredSlot&&<p className="hint">No details were collected. The customer responded before providing them.</p>}
      </div>
    </div>
  </section>
}
createRoot(document.getElementById("root")!).render(
  new URLSearchParams(window.location.search).get("workspace")==="operations"?<Operations/>:<App/>
);
