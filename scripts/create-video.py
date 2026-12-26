"""Build a three-minute narrated walkthrough from the captured demo screens.
Requires Pillow, imageio-ffmpeg and Windows System.Speech.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import imageio_ffmpeg, subprocess, wave, textwrap
ROOT=Path(__file__).resolve().parents[1]
TEMP=ROOT/"demo-build"
TEMP.mkdir(exist_ok=True)
SCENES=[
 ("01","Repair Desk","A voice operations workspace for tomorrow’s repair visits.","01-overview.jpg",(235,0,1099,670),
  "Welcome to Repair Desk. This dashboard manages tomorrow's ten fictional repair visits across three technicians. The waiting list contains four customers. Each scenario runs in its own workspace so reviewers can explore safely."),
 ("02","Call simulation","Choose a visit, language and input method.","04-simulator.jpg",(240,0,1264,720),
  "Open the call simulator to select a booked visit. The agent offers confirmation, cancellation and rescheduling. A reviewer can use keypad buttons, type a reply, or optionally use browser speech in Hindi or English."),
 ("03","Collect details","The detail agent produces validated JSON.","05-confirmation.jpg",(240,630,1264,1100),
  "After pressing one, the customer shares the appliance problem, landmark and preferred time. The detail agent converts the reply into structured fields. The inspector shows the graph steps, conversation and scheduling reason."),
 ("04","Correct a response","A later correction overrides confirmation.","02-retraction.jpg",(240,1055,1264,1465),
  "In case three, the customer first confirms, then says they will be away. The decision agent honors the correction, cancels the visit and releases the technician slot. The first waiting customer is promoted."),
 ("05","Dispatch schedule","Each technician has distinct time slots.","03-schedule.jpg",(240,0,1264,1120),
  "The schedule view shows the technician, time, customer, appliance and current status. PostgreSQL owns the allocation. A unique technician and slot combination prevents duplicate bookings, and changes are made inside a transaction."),
 ("06","Urgent handoff","A burning smell requires human review.","06-urgent.jpg",(240,1055,1264,1480),
  "In case six, a burning smell stops routine scheduling and routes the conversation to human review. The inspector explains the decision. The original booking remains available for the service team to assess."),
 ("07","Review queue","Unknown and unclear requests reach a person.","07-review.jpg",(240,0,1264,790),
  "The review queue displays cases needing a person. Unclear timing, a full slot, and unknown repair prices also require review. The FAQ answers only supported questions. An opt out stops further simulated calls."),
 ("08","Data and workflow","Graph state connects decisions to persistent records.","05-confirmation.jpg",(240,640,1264,1100),
  "LangGraph routes the calling, detail and decision agents. LangChain handles structured extraction, with optional model providers. PostgreSQL stores visits and schedules. MongoDB receives conversation documents and decision history through a pending write mechanism."),
 ("09","Deployment","The hosted demo uses persistent cloud databases.","01-overview.jpg",(235,0,1099,670),
  "The deployment plan uses a free web service, hosted PostgreSQL and MongoDB Atlas. The default demo runs without paid model calls. LangSmith traces require an account. Real telephone calls remain a future integration.")
]
def font(size,bold=False):
 return ImageFont.truetype("C:/Windows/Fonts/"+("segoeuib.ttf" if bold else "segoeui.ttf"),size)
def wrap(draw,text,f,width):
 lines=[]
 for word in text.split():
  if not lines or draw.textlength(lines[-1]+" "+word,font=f)>width:lines.append(word)
  else:lines[-1]+=" "+word
 return lines
for i,(num,title,sub,screen,crop,voice) in enumerate(SCENES):
 im=Image.new("RGB",(1280,720),"#102a31")
 d=ImageDraw.Draw(im)
 d.rounded_rectangle((28,28,78,78),radius=14,fill="#65e0bb")
 d.line([(36,53),(43,53),(48,40),(55,66),(62,46),(68,55),(73,55)],fill="#123b35",width=3)
 d.text((92,34),"Repair Desk",font=font(25,True),fill="#ffffff")
 d.text((93,63),"VOICE OPERATIONS",font=font(11,True),fill="#8eb5af")
 d.text((34,150),"WALKTHROUGH  /  "+num,font=font(15,True),fill="#80e2bc")
 y=196
 for line in wrap(d,title,font(42,True),410):
  d.text((32,y),line,font=font(42,True),fill="#ffffff");y+=54
 y+=18
 for line in wrap(d,sub,font(24),400):
  d.text((34,y),line,font=font(24),fill="#bfd5d0");y+=34
 d.text((34,635),"MOCK DATA  •  PRODUCT DEMO",font=font(13,True),fill="#83a7a1")
 for j in range(len(SCENES)):
  d.rounded_rectangle((34+j*43,665,69+j*43,670),radius=2,fill="#65e0bb" if j<=i else "#345158")
 shot=Image.open(ROOT/"docs/screens"/screen).convert("RGB").crop(crop)
 shot.thumbnail((795,590),Image.Resampling.LANCZOS)
 x=455+(795-shot.width)//2;y=65+(590-shot.height)//2
 d.rounded_rectangle((x-4,y-4,x+shot.width+4,y+shot.height+4),radius=10,fill="#c8dfd4")
 im.paste(shot,(x,y))
 im.save(TEMP/("frame-"+num+".png"))
 text=TEMP/("voice-"+num+".txt");text.write_text(voice,encoding="utf-8")
 audio=TEMP/("voice-"+num+".wav")
 subprocess.run(["powershell","-NoProfile","-File",str(ROOT/"scripts/narrate.ps1"),"-TextFile",str(text),"-OutputFile",str(audio)],check=True)
# Normalize all narration to one WAV format and pad each scene to 20 seconds.
with wave.open(str(TEMP/"voice-01.wav"),"rb") as first:
 params=first.getparams()
rate=params.framerate;framebytes=params.sampwidth*params.nchannels
with wave.open(str(TEMP/"narration.wav"),"wb") as out:
 out.setnchannels(params.nchannels);out.setsampwidth(params.sampwidth);out.setframerate(rate)
 for num,*_ in SCENES:
  with wave.open(str(TEMP/("voice-"+num+".wav")),"rb") as inp:
   assert (inp.getnchannels(),inp.getsampwidth(),inp.getframerate())==(params.nchannels,params.sampwidth,rate)
   data=inp.readframes(inp.getnframes())
  target=20*rate*framebytes
  if len(data)>target:raise ValueError("Narration exceeds scene duration: "+num)
  out.writeframes(data+b"\0"*(target-len(data)))
concat=TEMP/"frames.txt"
concat.write_text("".join("file '"+str((TEMP/("frame-"+s[0]+".png")).as_posix())+"'\nduration 20\n" for s in SCENES)+"file '"+str((TEMP/"frame-09.png").as_posix())+"'\n")
subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),"-y","-f","concat","-safe","0","-i",str(concat),"-i",str(TEMP/"narration.wav"),
 "-t","180","-r","24","-c:v","libx264","-preset","veryfast","-tune","stillimage","-crf","23","-pix_fmt","yuv420p",
 "-c:a","aac","-b:a","128k","-movflags","+faststart",str(ROOT/"docs/demo-walkthrough.mp4")],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
print("Created docs/demo-walkthrough.mp4")
