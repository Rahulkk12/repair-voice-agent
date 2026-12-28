import React,{useEffect,useState} from "react";
import {speakText,micMessage,ensureMic,canRecognise} from "./speech";

type Technician={id:string;name:string};
type Booking={id:string;technicianId:string;visitDate:string;slot:string;appliance:string;status:string;confirmedAt:string|null};
type Data={technicians:Technician[];bookings:Booking[]};
const times=["09:00","11:00","14:00","16:00"];
async function request<T>(path:string,body?:unknown):Promise<T>{
  const r=await fetch("/api/operations"+path,{
    method:body===undefined?"GET":"POST",
    headers:{"Content-Type":"application/json"},
    body:body===undefined?undefined:JSON.stringify(body)
  });
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||"Operation failed");
  return data as T;
}
export function Operations(){
  const [data,setData]=useState<Data|null>(null);
  const [name,setName]=useState("");
  const [tech,setTech]=useState("");
  const [date,setDate]=useState("");
  const [slot,setSlot]=useState(times[0]);
  const [appliance,setAppliance]=useState("");
  const [editing,setEditing]=useState<string|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [voiceStep,setVoiceStep]=useState<"technician"|"date"|"time"|"appliance"|"review"|null>(null);
  const [voiceError,setVoiceError]=useState("");
  const refresh=()=>request<Data>("").then(setData);
  useEffect(()=>{void refresh().catch(e=>setMessage(e.message));},[]);
  async function run(work:()=>Promise<unknown>){
    setBusy(true);setMessage("");
    try{await work();await refresh();setMessage("Saved.");}
    catch(e){setMessage(e instanceof Error?e.message:"Operation failed");}
    finally{setBusy(false);}
  }
  function speak(){
    if(!canRecognise()){setMessage("Speech input is unavailable in this browser. You can type the appliance instead.");return;}
    const w=window as any, Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
    setMessage("");
    let settled=false;
    let heard="";
    let timer:any=null;
    const finish=(msg?:string)=>{
      if(settled)return;
      settled=true;
      if(timer)clearTimeout(timer);
      if(msg)setMessage(msg);
    };
    const begin=()=>{
      if(settled)return;
      const recognition=new Recognition();
      recognition.lang="en-IN";
      recognition.interimResults=false;
      recognition.maxAlternatives=1;
      recognition.onstart=()=>{if(timer)clearTimeout(timer);timer=null;};
      recognition.onresult=(e:any)=>{
        heard=String(e?.results?.[0]?.[0]?.transcript||"").trim();
        if(heard)setAppliance(heard);
        finish(heard?undefined:"I could not hear that clearly. Please try again, or type the appliance.");
      };
      recognition.onerror=(e:any)=>{
        const code=e?.error;
        if(code==="not-allowed"||code==="service-not-allowed")
          finish("Microphone access was blocked. Allow the microphone for this site, then try again — or type the appliance.");
        else if(code==="no-speech") finish("No speech was detected. Please try again, or type the appliance.");
        else if(code==="audio-capture") finish("No microphone was found. You can type the appliance instead.");
        else if(code==="aborted") finish();
        else finish("Speech input failed ("+(code||"unknown")+"). You can type the appliance instead.");
      };
      recognition.onend=()=>finish(heard?undefined:"I did not catch that. Please try again, or type the appliance.");
      try{recognition.start();}catch{finish("Speech recognition could not start. You can type the appliance instead.");return;}
      timer=setTimeout(()=>{
        try{recognition.stop();}catch{}
        finish("The browser's speech service did not respond. Check the microphone permission, try Chrome or Edge, or type the appliance.");
      },15000);
    };
    ensureMic().then(begin).catch(e=>finish(micMessage(e&&e.name,"appliance")));
  }
  function promptVoice(step:NonNullable<typeof voiceStep>){
    const prompts={
      technician:"Say the technician name.",
      date:"Say the visit date as year, month and day, using numbers.",
      time:"Say the time, 9 AM, 11 AM, 2 PM or 4 PM.",
      appliance:"Say the appliance name.",
      review:"Review the appointment on screen and save it when ready."
    };
    if("speechSynthesis" in window){
      window.speechSynthesis.cancel();
      speakText(prompts[step],"en-IN");
    }
  }
  function listenStep(){
    if(!voiceStep||voiceStep==="review")return;
    if(!canRecognise()){setVoiceError("Speech recognition is unavailable in this browser. Use the booking form.");return;}
    const w=window as any,Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
    setVoiceError("");
    let settled=false;
    let heard="";
    let timer:any=null;
    const finish=(msg?:string)=>{
      if(settled)return;
      settled=true;
      if(timer)clearTimeout(timer);
      if(msg)setVoiceError(msg);
    };
    const begin=()=>{
      if(settled)return;
      const recognition=new Recognition();recognition.lang="en-IN";recognition.interimResults=false;recognition.maxAlternatives=1;
      recognition.onstart=()=>{if(timer)clearTimeout(timer);timer=null;};
      recognition.onresult=(e:any)=>{
        heard=String(e?.results?.[0]?.[0]?.transcript||"").trim();
        const answer=heard.toLowerCase();
        let next:NonNullable<typeof voiceStep>|null=null;
        if(voiceStep==="technician"){
          const match=data?.technicians.find(t=>answer.includes(t.name.toLowerCase()));
          if(match){setTech(match.id);next="date";}
        }else if(voiceStep==="date"){
          const match=answer.match(/\d{4}-\d{2}-\d{2}/);
          if(match){setDate(match[0]);next="time";}
        }else if(voiceStep==="time"){
          const index=[/\b(9|nine)\b/,/\b(11|eleven)\b/,/\b(2|two|14)\b/,/\b(4|four|16)\b/].findIndex(r=>r.test(answer));
          if(index>=0){setSlot(times[index]);next="appliance";}
        }else if(voiceStep==="appliance"&&answer){setAppliance(answer);next="review";}
        if(next){setVoiceError("");setVoiceStep(next);promptVoice(next);finish();}
        else finish("That answer could not be matched. Try again or use the form.");
      };
      recognition.onerror=(e:any)=>{
        const code=e?.error;
        if(code==="not-allowed"||code==="service-not-allowed")
          finish("Microphone access was blocked. Allow the microphone for this site, then try again — or use the booking form.");
        else if(code==="no-speech") finish("No speech was detected. Please try again, or use the booking form.");
        else if(code==="audio-capture") finish("No microphone was found. You can use the booking form instead.");
        else if(code==="aborted") finish();
        else finish("Speech input failed ("+(code||"unknown")+"). You can use the booking form instead.");
      };
      recognition.onend=()=>finish(heard?undefined:"I did not catch that. Please try again, or use the booking form.");
      try{recognition.start();}catch{finish("Speech recognition could not start. You can use the booking form instead.");return;}
      timer=setTimeout(()=>{
        try{recognition.stop();}catch{}
        finish("The browser's speech service did not respond. Check the microphone permission, try Chrome or Edge, or use the booking form.");
      },15000);
    };
    ensureMic().then(begin).catch(e=>finish(micMessage(e&&e.name)));
  }
  return <main style={{maxWidth:1050,margin:"0 auto",padding:32}}>
    <div className="eyebrow">REPAIR DESK</div><h1>Booking operations</h1>
    <p className="sub">Manage persistent technician appointments.</p>
    <section className="panel">
      <h2>Voice booking guide</h2>
      <p>Speech recognition may use your browser vendor’s service. Review all details before saving.</p>
      {!voiceStep?<button className="outline" disabled={!data?.technicians.length||!!editing} onClick={()=>{
        setVoiceStep("technician");setVoiceError("");promptVoice("technician");
      }}>Start voice guide</button>:<>
        <p role="status">{voiceStep==="review"?"Review the form below and select Save booking.":"Current step · "+voiceStep}</p>
        {voiceError&&<p role="alert">{voiceError}</p>}
        <div className="actions">
          {voiceStep!=="review"&&<button className="primary" onClick={listenStep}>Speak answer</button>}
          <button className="outline" onClick={()=>setVoiceStep(null)}>Close guide</button>
        </div>
      </>}
    </section>
    {message&&<p role="status" className="panel">{message}</p>}
    <div className="two-col">
      <section className="panel"><h2>Technicians</h2>
        <form onSubmit={e=>{e.preventDefault();void run(async()=>{await request("/technicians",{name});setName("");});}}>
          <label>Technician name<input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
          <button className="primary" disabled={busy}>Add technician</button>
        </form>
        {data?.technicians.map(t=><div className="list-row" key={t.id}>{t.name}</div>)}
      </section>
      <section className="panel"><h2>{editing?"Reschedule booking":"Create booking"}</h2>
        <form onSubmit={e=>{e.preventDefault();void run(async()=>{
          const allocation={technicianId:tech,visitDate:date,slot};
          if(editing)await request("/bookings/"+editing+"/reschedule",allocation);
          else await request("/bookings",{...allocation,appliance});
          setEditing(null);setAppliance("");setVoiceStep(null);
        });}}>
          <label>Technician<select required value={tech} onChange={e=>setTech(e.target.value)}>
            <option value="">Select technician</option>{data?.technicians.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
          <label>Visit date<input type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
          <label>Time<select value={slot} onChange={e=>setSlot(e.target.value)}>{times.map(t=><option key={t}>{t}</option>)}</select></label>
          {!editing&&<><label>Appliance<input required maxLength={120} value={appliance} onChange={e=>setAppliance(e.target.value)}/></label>
            <button type="button" className="outline" onClick={speak}>Speak appliance</button></>}
          <div className="actions"><button className="primary" disabled={busy}>Save booking</button>
            {editing&&<button type="button" className="outline" onClick={()=>setEditing(null)}>Stop editing</button>}</div>
        </form>
      </section>
    </div>
    <section className="panel"><h2>Appointments</h2>
      {!data?.bookings.length&&<p>No bookings yet.</p>}
      {data?.bookings.map(b=><div className="list-row" key={b.id}>
        <span>{b.visitDate} · {b.slot} · {data.technicians.find(t=>t.id===b.technicianId)?.name} · {b.appliance} · {b.confirmedAt&&b.status==="booked"?"confirmed":b.status} · {b.id}</span>
        {b.status==="booked"&&<div className="actions">
          {!b.confirmedAt&&<button className="outline" disabled={busy} onClick={()=>void run(()=>request("/bookings/"+b.id+"/confirm",{}))}>Confirm</button>}
          <button className="outline" onClick={()=>{setEditing(b.id);setTech(b.technicianId);setDate(b.visitDate);setSlot(b.slot);}}>Reschedule</button>
          <button className="outline" disabled={busy} onClick={()=>{if(window.confirm("Cancel this booking?"))void run(()=>request("/bookings/"+b.id+"/cancel",{}));}}>Cancel</button>
        </div>}
      </div>)}
    </section>
  </main>;
}
