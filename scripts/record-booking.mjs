// Records the clips on the home page's scrolling phone (videos/tour/{book,send,booked,change,report,homework,practice,family}) from the app's real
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
// Homework from the Playbook carries the drill's own steps.
const STEPS=await(async()=>{const [m,{noteFor}]=await Promise.all([import('../js/playbook/drillSeedSolo.js'),import('../js/playbook/drillHomework.js')]);return noteFor(Object.values(m).find(Array.isArray).find(d=>d.name==='Cone weave, both feet')).split('\n').slice(0,3).join('\n')})();
const hw=[{id:'h1',data:{coachUid:'coach1',clientUid:'client1',title:'Wall passes, left foot',cadence:'weekly',timesPerWeek:3,dueDate:'2027-06-06',status:'active',note:'Two touches, then one.',skill:'Weak foot',logs:[{date:'2027-06-03',count:40,feel:'okay',at:1}],createdAt:'2027-06-02T20:00:00Z'}},
{id:'h2',data:{coachUid:'coach1',clientUid:'client1',title:'Cone weave, both feet',cadence:'weekly',timesPerWeek:2,dueDate:'2027-06-06',status:'active',note:STEPS,skill:'Dribbling',logs:[],createdAt:'2027-06-02T20:00:00Z'}}];
const log=[{id:'b1_2027-06-02',data:{bookingId:'b1',date:'2027-06-02',coachUid:'coach1',clientUid:'client1',status:'completed',focus:'First touch under pressure',drills:[{name:'Wall passes, left foot',result:'40 reps'},{name:'Receive and turn',result:'20 reps'},{name:'Cone weave, both feet',result:'5 rounds'}],skills:[{skill:'First touch',level:4},{skill:'Weak foot',level:3}],workedOn:'Sharp today. The left foot is catching up.',nextTime:'Turning away from pressure.'}},
{id:'b0_2027-05-27',data:{bookingId:'b0',date:'2027-05-27',coachUid:'coach1',clientUid:'client1',status:'completed',focus:'Passing with both feet',drills:[{name:'Wall passes, both feet',result:'40 reps'}],skills:[{skill:'First touch',level:3},{skill:'Weak foot',level:2}],workedOn:'Good shape on the ball.',nextTime:'First touch.'}}];
async function rec(name,{on,now=NOW,extra={},docs={}},run){
 const b=await chromium.launch();
 const ctx=await newContext(b,390,'client',{viewport:{width:390,height:847},deviceScaleFactor:416/390,isMobile:true,hasTouch:true,timezoneId:'America/Chicago',locale:'en-US',seed:{docs:{'coachAvailability/coach1':avail,'userProfiles/client1':{uid:'client1',role:'client',status:'active',isCoachApproved:false,services:['soccer_1on1','soccer_group'],displayName:'Sam Parker',coachUid:'coach1'},...docs},lists:{...lists(on),...extra}}});
 const p=await ctx.newPage(); await p.clock.install({time:new Date(now)}); p.on('pageerror',e=>console.log(name,'ERR',String(e).slice(0,160)));
 const dir=D+name; fs.rmSync(dir,{recursive:true,force:true}); fs.mkdirSync(dir,{recursive:true}); let n=0,last=null; const put=buf=>{fs.writeFileSync(`${dir}/${String(n++).padStart(4,'0')}.jpg`,buf);last=buf};
 const f=async()=>put(await p.screenshot({type:'jpeg',quality:92})); const hold=k=>{for(let i=0;i<k;i++)put(last)};
 const style=async()=>p.addStyleTag({content:'body{padding-top:'+((await p.evaluate(()=>parseFloat(getComputedStyle(document.body).paddingTop)))+44)+'px!important}#tapdot{position:fixed;z-index:99999;width:44px;height:44px;margin:-22px;border-radius:50%;background:rgba(210,173,98,.55);border:2px solid rgba(255,255,255,.85);pointer-events:none;opacity:0}::-webkit-scrollbar{display:none}'});
 const scroll=async(to,k)=>{const y0=await p.evaluate(()=>scrollY);for(let i=1;i<=k;i++){const t=i/k,e=t*t*(3-2*t);await p.evaluate(y=>scrollTo(0,y),y0+(to-y0)*e);await f()}};
 const dot=sel=>dotAt(p.locator(sel).first());
 const dotAt=async(loc)=>{const r=await loc.boundingBox();await p.evaluate(([x,y])=>{let d=document.getElementById('tapdot');if(!d){d=document.createElement('div');d.id='tapdot';}(document.querySelector('dialog[open]')||document.body).append(d);d.style.left=x+'px';d.style.top=y+'px'},[r.x+r.width/2,r.y+r.height/2]);for(const o of [.4,.8,1,1]){await p.evaluate(o=>{document.getElementById('tapdot').style.opacity=o},o);await f()}};
 const off=()=>p.evaluate(()=>{const d=document.getElementById('tapdot');if(d)d.style.opacity=0});
 const run4=async ms=>{await p.clock.runFor(ms).catch(()=>{});await p.waitForTimeout(150)};
 await run({p,f,hold,scroll,dot,dotAt,off,style,run4}); console.log(name,n); await b.close();
}
const go=async(x,u)=>{await x.p.goto(U+u);await x.p.waitForTimeout(2600);await x.style();await x.p.waitForTimeout(200)};
const LATER='2027-06-03T18:20:00-05:00',TOKEN='riley0example0link0abcdefghijk';
const done={bookingRequests:[booked,past],sessionLogs:log,homework:hw};
const J={
 book:x=>rec('book',{on:false},async x=>{await go(x,'schedule.html');await x.f();x.hold(20);const y=await x.p.evaluate(()=>document.querySelector('#bookGroup').getBoundingClientRect().top+scrollY-110);await x.scroll(y,10);x.hold(24);const y2=await x.p.evaluate(()=>document.querySelector('#bookSolo').getBoundingClientRect().top+scrollY-130);await x.scroll(y2,16);x.hold(22);await x.dot('.bk-time >> text=5:00 PM');x.hold(6);await x.off();await x.f();x.hold(4)}),
 send:async x=>{await rec('send',{on:false},async x=>{await go(x,'schedule.html');const y2=await x.p.evaluate(()=>document.querySelector('#bookSolo').getBoundingClientRect().top+scrollY-130);await x.p.evaluate(y=>scrollTo(0,y),y2);await x.p.locator('.bk-time >> text=5:00 PM').click();await x.run4(400);await x.f();x.hold(34);await x.dot('#bookSubmitBtn');x.hold(5)});
  await rec('send2',{on:'wait'},async x=>{await go(x,'schedule.html');await x.f();x.hold(54)})},
 booked:x=>rec('booked',{on:true},async x=>{await go(x,'schedule.html');await x.f();x.hold(40);await x.dot('#nextCalendar');x.hold(4);await x.off();await x.f();x.hold(26);const y=await x.p.evaluate(()=>document.querySelector('#soccerWeek').getBoundingClientRect().top+scrollY-130);await x.p.evaluate(()=>document.querySelector('[data-day="2027-06-02"]')?.click());await x.scroll(y,16);x.hold(28)}),
 change:x=>rec('change',{on:true},async x=>{const {p,f,hold}=x;await go(x,'schedule.html');await f();hold(14);await x.dot('#reschedBtn');hold(3);await x.off();await p.locator('#reschedBtn').click();await x.run4(500);await f();hold(26);const pick=p.locator('button:visible',{hasText:'Pick a new time'});await x.dotAt(pick);hold(3);await x.off();await pick.click();await x.run4(900);const y=await p.evaluate(()=>document.querySelector('#bookSolo').getBoundingClientRect().top+scrollY-190);await x.scroll(y,14);hold(26);await x.dot('.bk-time >> text=10:00 AM');hold(3);await x.off();await p.locator('.bk-time >> text=10:00 AM').first().click();await x.run4(500);await f();hold(30)}),
 report:x=>rec('report',{on:true,now:LATER,extra:done},async x=>{await go(x,'schedule.html');const y=await x.p.evaluate(()=>document.querySelector('.sched-report').getBoundingClientRect().top+scrollY-120);await x.p.evaluate(y=>scrollTo(0,y),y);await x.f();x.hold(34);await x.scroll(y+250,24);x.hold(40)}),
 homework:async x=>{await rec('homework',{on:true,now:LATER,extra:done},async x=>{await go(x,'schedule.html');const y=await x.p.evaluate(()=>document.querySelector('#hwWrap').getBoundingClientRect().top+scrollY-420);await x.p.evaluate(y=>scrollTo(0,y),y);await x.f();x.hold(30);await x.dot('#hwRows a >> nth=0');x.hold(4)});
  await rec('homework2',{on:true,now:LATER,extra:done},async x=>{await go(x,'homework.html#h2');await x.p.waitForTimeout(600);await x.f();x.hold(34);const y=await x.p.evaluate(()=>document.documentElement.scrollHeight-innerHeight);await x.scroll(Math.min(330,y),20);x.hold(22)})},
 // The finish: its CSS animations are stepped frame by frame, so the recording is smooth however slow the screenshots are.
 practice:x=>rec('practice',{on:true,now:LATER,extra:{...done,homework:hw.map(h=>h.id==='h1'?{...h,data:{...h.data,logs:[{date:'2027-06-03',count:40,feel:'hard',at:1},{date:'2027-06-04',count:40,feel:'okay',at:2}]}}:h)}},async x=>{const {p,f,hold}=x;await p.clock.setFixedTime(new Date('2027-06-05T10:20:00-05:00'));await go(x,'homework.html#h1');await f();hold(12);
  await x.dot('[data-step="1"]');for(let i=0;i<10;i++){await p.evaluate(n=>{const c=document.getElementById('hwCount');c.value=n;c.dispatchEvent(new Event('input',{bubbles:true}))},(i+1)*4);await f()}await x.off();await x.dot('[data-feel] >> nth=0');await x.off();await p.locator('[data-feel]').first().click();await f();hold(5);await x.dot('#hwDone');hold(3);await x.off();
  await p.locator('#hwDone').click();await p.waitForSelector('.hwm');const T=t=>p.evaluate(t=>document.querySelector('.hwm').getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=t}),t);
  for(let t=0;t<=3000;t+=67){await T(t);await f()}hold(26)}),
 family:x=>rec('family',{on:true,now:LATER,docs:{['parentLinks/'+TOKEN]:{firstName:'Riley',coachFirst:'Eddie',updatedAt:null,last:{date:'2027-06-02',focus:'First touch under pressure',workedOn:'Sharp today. The left foot is catching up.',nextTime:'Turning away from pressure.'},homework:'Wall passes, left foot|1 of 3 this week\nCone weave, both feet|0 of 2 this week'}}},async x=>{const {p,f}=x;await go(x,'parent.html?t='+TOKEN);
  // The page, block by block, as it would come up on a phone.
  const n=await p.evaluate(()=>{const e=[...document.querySelectorAll('.pr-page h1,#prSub,#prLast,#prHw,.pr-foot')];e.forEach(x=>{x.dataset.k='1';x.style.opacity=0;x.style.transform='translateY(14px)'});return e.length});
  for(let i=0;i<n;i++){for(let k=1;k<=8;k++){await p.evaluate(([i,t])=>{const e=document.querySelectorAll('[data-k]')[i];e.style.opacity=t;e.style.transform=`translateY(${14*(1-t)}px)`},[i,k/8]);await f()}x.hold(5)}x.hold(30)}),
};
await Promise.all((only?only.split(','):Object.keys(J)).map(k=>J[k]()));
