// Records the four booking clips on the home page's scrolling phone (videos/tour/{book,send,booked,homework}) from the app's real
// screens, with a made-up player and dates. No account and no network: Firebase is faked (scripts/fakeBrowser.mjs).
//   python3 -m http.server 8951 &        (from the repo, on a version that has the booking screens)
//   node scripts/record-booking.mjs /tmp/booking     frames, 15 a second
//   python3 scripts/frame-booking.py /tmp/booking     phone frame + mp4, scrub mp4 and poster (needs Pillow and ffmpeg)
//   npm run manifest
import fs from "node:fs";
import { chromium, newContext } from "./fakeBrowser.mjs";
const D = `${process.argv[2] || "/tmp/booking"}/`, U = "http://127.0.0.1:8951/", only = process.argv[3];
const NOW='2027-06-01T09:41:00-05:00';
const S=(id,day,a,b)=>({id,dayOfWeek:day,startTime:a,endTime:b,capacity:1,active:true,sessionType:'soccer',label:'',place:'Main field'});
const avail={slots:[S('w1',3,'16:00','17:00'),S('w2',3,'17:00','18:00'),S('w3',3,'18:00','19:00'),S('w4',4,'16:30','17:30'),S('w5',4,'17:30','18:30'),S('w6',6,'09:00','10:00'),S('w7',6,'10:00','11:00')],
 events:[{id:'g1',date:'2027-06-05',dayOfWeek:6,startTime:'09:00',endTime:'10:30',capacity:8,active:true,sessionType:'soccer',label:'Small group session',place:'Main field',ages:'10 to 13',price:'',bring:'Ball, cleats, water',isPublic:true}],
 bookedCounts:{g1:{'2027-06-05':3}},fullDates:{w6:['2027-06-05']},blackoutDates:[]};
const link=[{id:'l1',data:{coachUid:'coach1',coachName:'Eddie',clientUid:'client1',clientName:'Sam'}}];
const past={id:'b0',data:{coachUid:'coach1',coachName:'Eddie',clientUid:'client1',clientName:'Sam',playerName:'Riley',playerAge:12,slotId:'w5',dates:['2027-05-27'],dayOfWeek:4,startTime:'17:30',endTime:'18:30',status:'approved',sessionType:'soccer',label:'',place:'Main field',capacity:1,createdAt:'2027-05-20'}};
const booked={id:'b1',data:{...past.data,slotId:'w2',dates:['2027-06-02'],dayOfWeek:3,startTime:'17:00',endTime:'18:00',bring:'Ball, cleats, water'}};
const lists=(on)=>({coachLinks:link,bookingRequests:on==='wait'?[past,{id:'b1',data:{...booked.data,status:'requested'}}]:on?[booked]:[past],homework:[]});
const hw=[{id:'h1',data:{coachUid:'coach1',clientUid:'client1',title:'Wall passes, left foot',cadence:'weekly',timesPerWeek:3,dueDate:'2027-06-06',status:'active',note:'Two touches, then one.',skill:'Weak foot',logs:[{date:'2027-06-03',count:40,feel:'okay',at:1}],createdAt:'2027-06-02T20:00:00Z'}},
{id:'h2',data:{coachUid:'coach1',clientUid:'client1',title:'Cone dribble',cadence:'weekly',timesPerWeek:2,dueDate:'2027-06-06',status:'active',note:'',skill:'Dribbling',logs:[],createdAt:'2027-06-02T20:00:00Z'}}];
const log=[{id:'b1_2027-06-02',data:{bookingId:'b1',date:'2027-06-02',coachUid:'coach1',clientUid:'client1',status:'completed',focus:'First touch under pressure',drills:[{name:'Wall passes, left foot',result:'40 reps'},{name:'Receive and turn',result:'20 reps'},{name:'Cone dribble',result:'5 rounds'}],skills:[{skill:'First touch',level:4},{skill:'Weak foot',level:3}],workedOn:'Sharp today. The left foot is catching up.',nextTime:'Turning away from pressure.'}}];
async function rec(name,{on,now=NOW,extra={}},run){
 const b=await chromium.launch();
 const ctx=await newContext(b,390,'client',{viewport:{width:390,height:847},deviceScaleFactor:416/390,isMobile:true,hasTouch:true,timezoneId:'America/Chicago',locale:'en-US',seed:{docs:{'coachAvailability/coach1':avail,'userProfiles/client1':{uid:'client1',role:'client',status:'active',isCoachApproved:false,services:['soccer_1on1','soccer_group'],displayName:'Sam Parker',coachUid:'coach1'}},lists:{...lists(on),...extra}}});
 const p=await ctx.newPage(); await p.clock.install({time:new Date(now)}); p.on('pageerror',e=>console.log(name,'ERR',String(e).slice(0,160)));
 const dir=D+name; fs.rmSync(dir,{recursive:true,force:true}); fs.mkdirSync(dir,{recursive:true}); let n=0,last=null; const put=buf=>{fs.writeFileSync(`${dir}/${String(n++).padStart(4,'0')}.jpg`,buf);last=buf};
 const f=async()=>put(await p.screenshot({type:'jpeg',quality:92})); const hold=k=>{for(let i=0;i<k;i++)put(last)};
 const style=async()=>p.addStyleTag({content:'body{padding-top:'+((await p.evaluate(()=>parseFloat(getComputedStyle(document.body).paddingTop)))+44)+'px!important}#tapdot{position:fixed;z-index:99999;width:44px;height:44px;margin:-22px;border-radius:50%;background:rgba(210,173,98,.55);border:2px solid rgba(255,255,255,.85);pointer-events:none;opacity:0}::-webkit-scrollbar{display:none}'});
 const scroll=async(to,k)=>{const y0=await p.evaluate(()=>scrollY);for(let i=1;i<=k;i++){const t=i/k,e=t*t*(3-2*t);await p.evaluate(y=>scrollTo(0,y),y0+(to-y0)*e);await f()}};
 const dot=async(sel)=>{const r=await p.locator(sel).first().boundingBox();await p.evaluate(([x,y])=>{let d=document.getElementById('tapdot');if(!d){d=document.createElement('div');d.id='tapdot';}(document.querySelector('dialog[open]')||document.body).append(d);d.style.left=x+'px';d.style.top=y+'px'},[r.x+r.width/2,r.y+r.height/2]);for(const o of [.4,.8,1,1]){await p.evaluate(o=>{document.getElementById('tapdot').style.opacity=o},o);await f()}};
 const off=()=>p.evaluate(()=>{const d=document.getElementById('tapdot');if(d)d.style.opacity=0});
 const run4=async ms=>{await p.clock.runFor(ms).catch(()=>{});await p.waitForTimeout(150)};
 await run({p,f,hold,scroll,dot,off,style,run4}); console.log(name,n); await b.close();
}
const go=async(x,u)=>{await x.p.goto(U+u);await x.p.waitForTimeout(2600);await x.style();await x.p.waitForTimeout(200)};
const J={
 book:x=>rec('book',{on:false},async x=>{await go(x,'schedule.html');await x.f();x.hold(20);const y=await x.p.evaluate(()=>document.querySelector('#bookGroup').getBoundingClientRect().top+scrollY-110);await x.scroll(y,10);x.hold(24);const y2=await x.p.evaluate(()=>document.querySelector('#bookSolo').getBoundingClientRect().top+scrollY-130);await x.scroll(y2,16);x.hold(22);await x.dot('.bk-time >> text=5:00 PM');x.hold(6);await x.off();await x.f();x.hold(4)}),
 send:async x=>{await rec('send',{on:false},async x=>{await go(x,'schedule.html');const y2=await x.p.evaluate(()=>document.querySelector('#bookSolo').getBoundingClientRect().top+scrollY-130);await x.p.evaluate(y=>scrollTo(0,y),y2);await x.p.locator('.bk-time >> text=5:00 PM').click();await x.run4(400);await x.f();x.hold(34);await x.dot('#bookSubmitBtn');x.hold(5)});
  await rec('send2',{on:'wait'},async x=>{await go(x,'schedule.html');await x.f();x.hold(54)})},
 booked:x=>rec('booked',{on:true},async x=>{await go(x,'schedule.html');await x.f();x.hold(40);await x.dot('#nextCalendar');x.hold(4);await x.off();await x.f();x.hold(26);const y=await x.p.evaluate(()=>document.querySelector('#soccerWeek').getBoundingClientRect().top+scrollY-130);await x.p.evaluate(()=>document.querySelector('[data-day="2027-06-02"]')?.click());await x.scroll(y,16);x.hold(28)}),
 homework:x=>rec('homework',{on:true,now:'2027-06-03T18:20:00-05:00',extra:{sessionLogs:log,homework:hw}},async x=>{await go(x,'schedule.html');const at=(q,o)=>x.p.evaluate(([q,o])=>{const e=document.querySelector(q);return e.getBoundingClientRect().top+scrollY-o},[q,o]);const y=await at('.sched-report',110);await x.p.evaluate(y=>scrollTo(0,y),y);await x.f();x.hold(56);await x.scroll(await at('#hwWrap',230),18);x.hold(44)}),
};
await Promise.all((only?only.split(','):Object.keys(J)).map(k=>J[k]()));
