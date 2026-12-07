"use strict";
/* ============================================================
   Pasut Mancing — pasang surut, arus, cuaca, bulan & potensi ikan
   Data: Open-Meteo (gratis, tanpa kunci). Bulan: rumus SunCalc.
   ============================================================ */
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const app=$("#app");

const PRESETS=[
  {n:"Pelabuhan Merak",lat:-5.9286,lon:106.0036,d:"Cilegon, Banten"},
  {n:"Pulau Merak Besar",lat:-5.9180,lon:105.9930,d:"Depan Pelabuhan Merak"},
  {n:"Pantai Anyer",lat:-6.0626,lon:105.8831,d:"Serang, Banten"},
  {n:"Carita",lat:-6.3060,lon:105.8330,d:"Pandeglang, Banten"},
  {n:"Pulau Sangiang",lat:-5.9550,lon:105.8580,d:"Tengah Selat Sunda"},
  {n:"Bakauheni",lat:-5.8683,lon:105.7517,d:"Lampung Selatan"},
  {n:"Karangantu",lat:-6.0300,lon:106.1600,d:"Teluk Banten"}
];
const DEF=PRESETS[0];
const store={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};

let LOC=store.get("pm-loc",DEF);
let DATA=null;        // {wx, mar, t, mlat, mlon}
let DAY=0;            // indeks hari yang dipilih
let loading=false;

/* ===================== ASTRONOMI (SunCalc) ===================== */
const RAD=Math.PI/180,DAYMS=864e5,J1970=2440588,J2000=2451545,OBL=RAD*23.4397;
const toDays=ms=>ms/DAYMS-0.5+J1970-J2000;
const rAsc=(l,b)=>Math.atan2(Math.sin(l)*Math.cos(OBL)-Math.tan(b)*Math.sin(OBL),Math.cos(l));
const decl=(l,b)=>Math.asin(Math.sin(b)*Math.cos(OBL)+Math.cos(b)*Math.sin(OBL)*Math.sin(l));
const sidereal=(d,lw)=>RAD*(280.16+360.9856235*d)-lw;
function moonCoords(d){
  const L=RAD*(218.316+13.176396*d),M=RAD*(134.963+13.064993*d),F=RAD*(93.272+13.229350*d);
  const l=L+RAD*6.289*Math.sin(M),b=RAD*5.128*Math.sin(F);
  return{ra:rAsc(l,b),dec:decl(l,b),dist:385001-20905*Math.cos(M)};
}
function moonAlt(ms,lat,lon){
  const d=toDays(ms),c=moonCoords(d),H=sidereal(d,RAD*-lon)-c.ra,phi=RAD*lat;
  return Math.asin(Math.sin(phi)*Math.sin(c.dec)+Math.cos(phi)*Math.cos(c.dec)*Math.cos(H))/RAD;
}
function moonIllum(ms){
  const d=toDays(ms),M=RAD*(357.5291+0.98560028*d);
  const C=RAD*(1.9148*Math.sin(M)+0.02*Math.sin(2*M)+0.0003*Math.sin(3*M));
  const L=M+C+RAD*102.9372+Math.PI,sd=decl(L,0),sr=rAsc(L,0),m=moonCoords(d),SD=149598000;
  const phi=Math.acos(Math.sin(sd)*Math.sin(m.dec)+Math.cos(sd)*Math.cos(m.dec)*Math.cos(sr-m.ra));
  const inc=Math.atan2(SD*Math.sin(phi),m.dist-SD*Math.cos(phi));
  const ang=Math.atan2(Math.cos(sd)*Math.sin(sr-m.ra),Math.sin(sd)*Math.cos(m.dec)-Math.cos(sd)*Math.sin(m.dec)*Math.cos(sr-m.ra));
  return{frac:(1+Math.cos(inc))/2,phase:0.5+0.5*inc*(ang<0?-1:1)/Math.PI};
}
/* Peristiwa solunar: transit (bulan di atas), underfoot (di bawah kaki), terbit, terbenam */
function solunar(t0,t1,lat,lon){
  const ev=[],step=300;let pa=moonAlt((t0-step)*1000,lat,lon),a=moonAlt(t0*1000,lat,lon);
  for(let t=t0;t<=t1;t+=step){
    const na=moonAlt((t+step)*1000,lat,lon),h0=0.125;
    if(a>pa&&a>=na)ev.push({t,type:"transit",alt:a});
    if(a<pa&&a<=na)ev.push({t,type:"under",alt:a});
    if(a<h0&&na>=h0)ev.push({t:t+step*(h0-a)/(na-a),type:"rise"});
    if(a>=h0&&na<h0)ev.push({t:t+step*(a-h0)/(a-na),type:"set"});
    pa=a;a=na;
  }
  return ev;
}
const PHASES=[[0.033,"Bulan baru"],[0.216,"Sabit awal"],[0.283,"Separuh awal"],[0.466,"Cembung awal"],[0.533,"Purnama"],[0.716,"Cembung akhir"],[0.783,"Separuh akhir"],[0.966,"Sabit akhir"],[1.01,"Bulan baru"]];
const phaseName=p=>PHASES.find(x=>p<x[0])[1];
const springness=p=>1-Math.min(Math.abs(p),Math.abs(p-0.5),Math.abs(p-1))/0.25; // 1 = bulan baru/purnama
function moonSVG(p,r=30){
  const k=Math.cos(2*Math.PI*p),wax=p<0.5,rx=Math.abs(k)*r;
  const inner=wax?(k>0?0:1):(k>0?1:0);
  return '<svg viewBox="-36 -36 72 72" width="72" height="72" aria-hidden="true"><circle r="'+r+'" fill="#24384a"/>'+
    '<path fill="var(--moon)" d="M0,'+(-r)+' A'+r+','+r+' 0 0 '+(wax?1:0)+' 0,'+r+' A'+rx.toFixed(2)+','+r+' 0 0 '+inner+' 0,'+(-r)+'Z"/></svg>';
}

/* ===================== FORMAT ===================== */
const off=()=>DATA&&DATA.wx?DATA.wx.utc_offset_seconds:-new Date().getTimezoneOffset()*60;
const lt=t=>new Date((t+off())*1000);
const hm=t=>{const d=lt(t);return String(d.getUTCHours()).padStart(2,"0")+":"+String(d.getUTCMinutes()).padStart(2,"0")};
const HARI=["Min","Sen","Sel","Rab","Kam","Jum","Sab"],HARIL=["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
const BULAN=["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
const DIR=["Utara","Timur Laut","Timur","Tenggara","Selatan","Barat Daya","Barat","Barat Laut"];
const DIRS=["U","TL","T","TG","S","BD","B","BL"];
const dirName=(d,s)=>(s?DIRS:DIR)[Math.round(((d%360)+360)%360/45)%8];
const f1=(v,u="")=>v==null||isNaN(v)?"—":((Math.round(v*10)/10)||0).toLocaleString("id-ID",{minimumFractionDigits:1,maximumFractionDigits:1})+u;
const f0=(v,u="")=>v==null||isNaN(v)?"—":(Math.round(v)||0).toLocaleString("id-ID")+u;
const WMO={0:"Cerah",1:"Cerah berawan",2:"Berawan",3:"Mendung",45:"Berkabut",48:"Berkabut",51:"Gerimis ringan",53:"Gerimis",55:"Gerimis lebat",56:"Gerimis",57:"Gerimis",61:"Hujan ringan",63:"Hujan sedang",65:"Hujan lebat",66:"Hujan",67:"Hujan lebat",80:"Hujan lokal",81:"Hujan lokal sedang",82:"Hujan deras",95:"Badai petir",96:"Badai petir",99:"Badai petir"};
const arrowSVG=(deg,col)=>'<svg class="arrow" viewBox="-20 -20 40 40" aria-hidden="true"><circle r="18" fill="none" stroke="var(--line)" stroke-width="2"/><g transform="rotate('+Math.round(deg)+')"><path d="M0,-14 L7,6 L0,2 L-7,6Z" fill="'+(col||"var(--accent)")+'"/></g></svg>';

/* ===================== DATA ===================== */
const WXV="temperature_2m,precipitation,precipitation_probability,weather_code,pressure_msl,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m";
const MARV_FULL="wave_height,wave_direction,wave_period,ocean_current_velocity,ocean_current_direction,sea_level_height_msl,sea_surface_temperature";
const MARV_MIN="wave_height,wave_direction,wave_period";
async function getJSON(u){const r=await fetch(u);if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}
const hasVals=a=>Array.isArray(a)&&a.some(v=>v!=null);
async function fetchMarine(lat,lon){
  // Titik pantai kadang jatuh di sel daratan model; coba geser sedikit ke laut terdekat.
  const offs=[[0,0],[0,.06],[0,-.06],[.06,0],[-.06,0],[.06,.06],[-.06,-.06],[.06,-.06],[-.06,.06]];
  let best=null;
  for(const [dy,dx] of offs){
    const la=+(lat+dy).toFixed(4),lo=+(lon+dx).toFixed(4);
    const base="https://marine-api.open-meteo.com/v1/marine?latitude="+la+"&longitude="+lo+"&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=7";
    let j=null;
    try{j=await getJSON(base+"&hourly="+MARV_FULL+"&cell_selection=sea")}
    catch(e){try{j=await getJSON(base+"&hourly="+MARV_FULL)}catch(e2){try{j=await getJSON(base+"&hourly="+MARV_MIN)}catch(e3){j=null}}}
    if(!j||!j.hourly)continue;
    j._lat=la;j._lon=lo;
    if(!best)best=j;
    if(hasVals(j.hourly.sea_level_height_msl)||hasVals(j.hourly.ocean_current_velocity)){return j}
  }
  return best;
}
async function load(force){
  if(loading)return;loading=true;$("#refresh").classList.add("spin");
  const key="pm-data-"+LOC.lat.toFixed(3)+","+LOC.lon.toFixed(3);
  const cached=store.get(key,null);
  if(cached&&!DATA){DATA=cached;render()}
  if(cached&&!force&&Date.now()-cached.t<45*60*1000){DATA=cached;status();render();done();return}
  try{
    const wxu="https://api.open-meteo.com/v1/forecast?latitude="+LOC.lat+"&longitude="+LOC.lon+"&hourly="+WXV+"&daily=sunrise,sunset&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=7&wind_speed_unit=kmh";
    const [wx,mar]=await Promise.all([getJSON(wxu),fetchMarine(LOC.lat,LOC.lon)]);
    DATA={wx,mar,t:Date.now()};store.set(key,DATA);
  }catch(e){
    if(cached)DATA=cached;else DATA={wx:null,mar:null,t:0};
  }
  status();render();done();
  function done(){loading=false;$("#refresh").classList.remove("spin")}
}
function status(){
  const s=$("#status");s.className="status";
  if(!DATA||!DATA.wx){s.hidden=false;s.classList.add("warn");s.textContent="Tidak ada sinyal dan belum ada data tersimpan untuk spot ini. Jadwal bulan & solunar tetap ditampilkan; cuaca, arus, dan pasang surut muncul setelah online.";return}
  const age=(Date.now()-DATA.t)/36e5;
  if(!navigator.onLine||age>3){s.hidden=false;s.classList.add("warn");s.textContent="Mode offline: memakai data tersimpan "+(age<1?"kurang dari 1 jam":Math.round(age)+" jam")+" lalu.";return}
  const m=DATA.mar;
  if(m&&m._lat!=null&&(Math.abs(m._lat-LOC.lat)>.01||Math.abs(m._lon-LOC.lon)>.01)){
    const km=Math.round(Math.hypot((m._lat-LOC.lat)*111,(m._lon-LOC.lon)*111*Math.cos(LOC.lat*RAD)));
    s.hidden=false;s.textContent="Data laut diambil dari titik laut terdekat (±"+km+" km dari spot).";return}
  s.hidden=true;
}

/* ===================== GABUNG DATA PER JAM ===================== */
function build(){
  const now=Date.now()/1000;
  let times=[];
  if(DATA&&DATA.wx){times=DATA.wx.hourly.time}
  else{const s=Math.floor(now/3600)*3600-24*3600;for(let i=0;i<24*8;i++)times.push(s+i*3600)}
  const W=DATA&&DATA.wx?DATA.wx.hourly:{},M=DATA&&DATA.mar?DATA.mar.hourly:{};
  const mi=new Map();(M.time||[]).forEach((t,i)=>mi.set(t,i));
  const g=(o,k,i)=>o[k]&&i!=null?o[k][i]:null;
  const H=times.map((t,i)=>{const j=mi.get(t);return{t,
    temp:g(W,"temperature_2m",i),rain:g(W,"precipitation",i),pop:g(W,"precipitation_probability",i),code:g(W,"weather_code",i),
    p:g(W,"pressure_msl",i),cloud:g(W,"cloud_cover",i),ws:g(W,"wind_speed_10m",i),wd:g(W,"wind_direction_10m",i),wg:g(W,"wind_gusts_10m",i),
    wave:g(M,"wave_height",j),wavd:g(M,"wave_direction",j),wavp:g(M,"wave_period",j),
    cv:g(M,"ocean_current_velocity",j),cd:g(M,"ocean_current_direction",j),sl:g(M,"sea_level_height_msl",j),sst:g(M,"sea_surface_temperature",j)}});
  // laju pasang surut (m/jam)
  H.forEach((h,i)=>{const a=H[i-1],b=H[i+1];h.rate=(a&&b&&a.sl!=null&&b.sl!=null)?(b.sl-a.sl)/2:null;h.dp=(H[i-3]&&h.p!=null&&H[i-3].p!=null)?h.p-H[i-3].p:null});
  // ekstrem pasang surut
  const X=[];
  for(let i=1;i<H.length-1;i++){
    const a=H[i-1].sl,b=H[i].sl,c=H[i+1].sl;if(a==null||b==null||c==null)continue;
    const hi=b>a&&b>=c,lo=b<a&&b<=c;if(!hi&&!lo)continue;
    const den=a-2*b+c,dx=den?0.5*(a-c)/den:0;
    X.push({t:H[i].t+dx*3600,h:b-0.25*(a-c)*dx,type:hi?"high":"low"});
  }
  // hari (tengah malam lokal)
  let days=[];
  if(DATA&&DATA.wx&&DATA.wx.daily)days=DATA.wx.daily.time.map((t,i)=>({t,rise:DATA.wx.daily.sunrise[i],set:DATA.wx.daily.sunset[i]}));
  else{const o=off(),d0=Math.floor((now+o)/86400)*86400-o;for(let i=-1;i<7;i++)days.push({t:d0+i*86400,rise:null,set:null})}
  const ev=solunar(times[0]-6*3600,times[times.length-1]+6*3600,LOC.lat,LOC.lon);
  // skor per jam
  const maxRate={};
  H.forEach(h=>{const d=dayOf(days,h.t);if(h.rate!=null)maxRate[d]=Math.max(maxRate[d]||0,Math.abs(h.rate))});
  H.forEach(h=>{h.d=dayOf(days,h.t);Object.assign(h,score(h,ev,days[h.d],maxRate[h.d]))});
  return{H,X,days,ev,now};
}
const dayOf=(days,t)=>{let k=0;for(let i=0;i<days.length;i++)if(t>=days[i].t)k=i;return k};

/* ===================== SKOR POTENSI IKAN ===================== */
function score(h,ev,day,maxRate){
  const mid=h.t+1800,R=[];
  let dMaj=99,dMin=99;
  for(const e of ev){const dt=Math.abs(e.t-mid)/3600;if(e.type==="transit"||e.type==="under")dMaj=Math.min(dMaj,dt);else dMin=Math.min(dMin,dt)}
  let sol=0;
  if(dMaj<=1){sol=1;R.push("Periode mayor bulan")}else if(dMaj<=2)sol=.5;
  if(dMin<=.75){sol=Math.max(sol,.75);R.push("Periode minor bulan")}else if(dMin<=1.25)sol=Math.max(sol,.4);
  const ph=moonIllum(mid*1000).phase,spr=springness(ph);
  let tide=.5;
  if(h.rate!=null&&maxRate){const r=Math.abs(h.rate)/maxRate;
    if(r<.15)tide=.15;else{tide=Math.min(1,.35+.8*r);if(r>.45)R.push(h.rate>0?"Air sedang pasang":"Air sedang surut")}}
  let light=.55;
  if(day&&day.rise){const dr=Math.abs(mid-day.rise)/3600,ds=Math.abs(mid-day.set)/3600;
    if(dr<=1.5){light=1;R.push("Fajar")}else if(ds<=1.5){light=1;R.push("Senja")}
    else if(mid<day.rise||mid>day.set)light=.65;else light=.45}
  let pres=.6;
  if(h.dp!=null){const d=h.dp;
    if(d<=-.4&&d>=-2.5){pres=1;R.push("Tekanan turun pelan")}else if(d<-2.5)pres=.45;else if(Math.abs(d)<.4)pres=.7;else if(d>1.2)pres=.35;else pres=.55}
  let pen=1;
  if(h.ws!=null&&h.ws>30)pen*=.65;else if(h.ws!=null&&h.ws>22)pen*=.85;
  if(h.wg!=null&&h.wg>45)pen*=.8;
  if(h.rain!=null&&h.rain>5)pen*=.7;else if(h.rain!=null&&h.rain>2)pen*=.88;
  if(h.wave!=null&&h.wave>2.5)pen*=.55;else if(h.wave!=null&&h.wave>1.25)pen*=.82;
  const s=Math.round(Math.max(0,Math.min(100,100*(.30*sol+.25*tide+.15*light+.15*pres+.15*spr)*pen)));
  return{s,R,ph,spr};
}
const level=s=>s>=75?["Sangat baik","good"]:s>=60?["Baik","good"]:s>=40?["Sedang","mid"]:["Kurang","bad"];
const scCol=s=>s>=60?"var(--good)":s>=40?"var(--mid)":"var(--bad)";
function safety(h){
  if(!h||(h.ws==null&&h.wave==null))return null;
  const kn=(h.ws||0)/1.852,w=h.wave||0;
  if(w>=2.5||kn>=25)return["Bahaya untuk perahu kecil","bad"];
  if(w>=1.25||kn>=15)return["Waspada, berisiko untuk perahu nelayan","mid"];
  return["Laut relatif tenang","good"];
}
function windows(hours){
  const out=[];let cur=null;
  hours.forEach(h=>{if(h.s>=60){if(!cur)cur={a:h.t,b:h.t+3600,peak:h.s,R:new Set(h.R)};else{cur.b=h.t+3600;cur.peak=Math.max(cur.peak,h.s);h.R.forEach(r=>cur.R.add(r))}}else if(cur){out.push(cur);cur=null}});
  if(cur)out.push(cur);
  out.sort((x,y)=>y.peak-x.peak);
  if(!out.length&&hours.length){const b=hours.reduce((x,y)=>y.s>x.s?y:x);out.push({a:b.t,b:b.t+3600,peak:b.s,R:new Set(b.R)})}
  return out.slice(0,4).sort((x,y)=>x.a-y.a);
}

/* ===================== GRAFIK ===================== */
function tideChart(hours,X,day,now){
  const pts=hours.filter(h=>h.sl!=null);
  if(pts.length<6)return '<p class="muted">Data pasang surut belum tersedia untuk titik ini. Coba geser spot sedikit ke arah laut.</p>';
  const W=340,Hh=150,top=22,bot=128,t0=day.t,t1=day.t+86400;
  let mn=Math.min(...pts.map(p=>p.sl)),mx=Math.max(...pts.map(p=>p.sl));const pad=(mx-mn)*.25||.1;mn-=pad;mx+=pad;
  const x=t=>(t-t0)/(t1-t0)*W,y=v=>bot-(v-mn)/(mx-mn)*(bot-top);
  const d=pts.map((p,i)=>(i?"L":"M")+x(p.t).toFixed(1)+","+y(p.sl).toFixed(1)).join("");
  let s='<svg class="chart" viewBox="0 0 '+W+' '+Hh+'" role="img" aria-label="Grafik pasang surut">';
  if(day.rise){s+='<rect x="0" y="'+top+'" width="'+x(day.rise).toFixed(1)+'" height="'+(bot-top)+'" fill="var(--night)"/><rect x="'+x(day.set).toFixed(1)+'" y="'+top+'" width="'+(W-x(day.set)).toFixed(1)+'" height="'+(bot-top)+'" fill="var(--night)"/>'}
  s+='<path d="'+d+"L"+x(pts[pts.length-1].t).toFixed(1)+","+bot+"L"+x(pts[0].t).toFixed(1)+","+bot+'Z" fill="var(--sea-fill)"/>';
  s+='<path d="'+d+'" fill="none" stroke="var(--sea)" stroke-width="2.5" stroke-linejoin="round"/>';
  [0,6,12,18,24].forEach(k=>{const xx=k/24*W;s+='<line x1="'+xx+'" x2="'+xx+'" y1="'+bot+'" y2="'+(bot+4)+'" stroke="var(--line)"/><text x="'+Math.min(W-12,Math.max(0,xx-8))+'" y="'+(bot+16)+'">'+String(k).padStart(2,"0")+'.00</text>'});
  X.filter(e=>e.t>=t0&&e.t<t1).forEach(e=>{const xx=x(e.t),yy=y(e.h),up=e.type==="high";
    s+='<circle cx="'+xx.toFixed(1)+'" cy="'+yy.toFixed(1)+'" r="3.5" fill="var(--card)" stroke="var(--sea)" stroke-width="2"/>';
    s+='<text x="'+Math.min(W-30,Math.max(0,xx-16)).toFixed(1)+'" y="'+(up?yy-8:yy+16).toFixed(1)+'">'+hm(e.t)+'</text>'});
  if(now>=t0&&now<t1){const xx=x(now);s+='<line x1="'+xx+'" x2="'+xx+'" y1="'+(top-6)+'" y2="'+bot+'" stroke="var(--bad)" stroke-width="1.5" stroke-dasharray="3 3"/><text x="'+Math.min(W-40,xx+4)+'" y="'+(top-8)+'" style="fill:var(--bad)">sekarang</text>'}
  return s+'</svg>';
}
function fishChart(hours,ev,day,now){
  const W=340,Hh=140,top=8,bot=100,bw=W/24;
  let s='<svg class="chart" viewBox="0 0 '+W+' '+Hh+'" role="img" aria-label="Potensi ikan per jam">';
  [40,60,80].forEach(v=>{const yy=bot-v/100*(bot-top);s+='<line x1="0" x2="'+W+'" y1="'+yy+'" y2="'+yy+'" stroke="var(--line)" stroke-dasharray="2 4"/>'});
  hours.forEach(h=>{const i=Math.floor((h.t-day.t)/3600);if(i<0||i>23)return;const hh=Math.max(2,h.s/100*(bot-top));
    s+='<rect x="'+(i*bw+1.5).toFixed(1)+'" y="'+(bot-hh).toFixed(1)+'" width="'+(bw-3).toFixed(1)+'" height="'+hh.toFixed(1)+'" rx="2.5" fill="'+scCol(h.s)+'" opacity="'+(now>=h.t&&now<h.t+3600?1:.82)+'"/>'});
  const x=t=>(t-day.t)/86400*W;
  ev.filter(e=>e.t>=day.t-7200&&e.t<day.t+86400+7200).forEach(e=>{
    const maj=e.type==="transit"||e.type==="under",half=maj?3600:1800,a=Math.max(0,x(e.t-half)),b=Math.min(W,x(e.t+half));if(b<=0||a>=W)return;
    s+='<rect x="'+a.toFixed(1)+'" y="'+(maj?bot+6:bot+16)+'" width="'+(b-a).toFixed(1)+'" height="7" rx="3.5" fill="'+(maj?"var(--accent)":"var(--sea)")+'" opacity="'+(maj?1:.55)+'"/>'});
  [0,6,12,18,24].forEach(k=>{const xx=k/24*W;s+='<text x="'+Math.min(W-12,Math.max(0,xx-8))+'" y="'+(Hh-4)+'">'+String(k).padStart(2,"0")+'.00</text>'});
  return s+'</svg>';
}
function ring(v){const r=50,c=2*Math.PI*r;return '<div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="'+r+'" fill="none" stroke="var(--line)" stroke-width="11"/><circle cx="60" cy="60" r="'+r+'" fill="none" stroke="'+scCol(v)+'" stroke-width="11" stroke-linecap="round" stroke-dasharray="'+(c*v/100).toFixed(1)+' '+c.toFixed(1)+'"/></svg><div class="v"><b class="num">'+v+'</b><small>dari 100</small></div></div>'}

/* ===================== TAMPILAN ===================== */
function render(){
  const B=build(),{H,X,days,ev,now}=B;
  const o=off(),todayT=Math.floor((now+o)/86400)*86400-o;
  const ti=Math.max(0,days.findIndex(d=>d.t===todayT));
  const list=days.slice(ti,ti+7);
  if(DAY>=list.length)DAY=0;
  $("#days").innerHTML=list.map((d,i)=>{const L=lt(d.t);return '<button class="day" data-day="'+i+'" aria-pressed="'+(i===DAY)+'">'+(i===0?"Hari ini":i===1?"Besok":HARI[L.getUTCDay()])+'<b>'+L.getUTCDate()+' '+BULAN[L.getUTCMonth()]+'</b></button>'}).join("");
  const day=list[DAY]||days[0],hrs=H.filter(h=>h.t>=day.t&&h.t<day.t+86400);
  const isToday=DAY===0,cur=isToday?(H.find(h=>now>=h.t&&now<h.t+3600)||hrs[0]):(hrs.find(h=>lt(h.t).getUTCHours()===6)||hrs[0]);
  if(!cur){app.innerHTML='<div class="card"><p>Data belum tersedia.</p></div>';return}
  const wins=windows(hrs.filter(h=>!isToday||h.t+3600>now)),best=hrs.reduce((a,b)=>b.s>a.s?b:a,hrs[0]);
  const sf=safety(cur);
  let html="";

  /* Hero */
  const hv=isToday?cur.s:best.s,lv=level(hv),nx=wins[0];
  html+='<section class="card"><div class="hero">'+ring(hv)+'<div><p class="muted" style="margin:0;font-size:.82rem">'+(isToday?"Potensi ikan makan sekarang ("+hm(cur.t)+")":"Potensi terbaik "+HARIL[lt(day.t).getUTCDay()]+" ("+hm(best.t)+")")+'</p><h3>'+lv[0]+'</h3>'+
    (nx?'<p>Waktu terbaik berikutnya: <b>'+hm(nx.a)+'–'+hm(nx.b)+'</b></p>':'')+
    (sf?'<span class="badge b-'+sf[1]+'"><span class="dot"></span>'+sf[0]+'</span>':'')+'</div></div>'+
    (isToday&&typeof commHero==="function"?commHero():"")+'</section>';

  /* Laporan pemancing (komunitas) */
  if(isToday&&typeof commCard==="function")html+=commCard();

  /* Waktu terbaik */
  html+='<section class="card"><h2>Waktu terbaik mancing <small>skor ≥ 60</small></h2>'+
    wins.map(w=>'<div class="win"><div class="t num">'+hm(w.a)+'–'+hm(w.b)+'</div><div class="chips">'+[...w.R].slice(0,4).map(r=>'<span class="chip">'+esc(r)+'</span>').join("")+'</div><div class="sc num" style="color:'+scCol(w.peak)+'">'+w.peak+'</div></div>').join("")+'</section>';

  /* Kondisi */
  const tideTxt=cur.rate==null?"—":Math.abs(cur.rate)<.03?"Hampir diam (stau)":cur.rate>0?"Naik (pasang)":"Turun (surut)";
  const nextX=X.find(e=>e.t>(isToday?now:cur.t));
  const cvk=cur.cv!=null?cur.cv/1.852:null;
  html+='<section class="card"><h2>Kondisi laut <small>'+(isToday?"jam "+hm(cur.t):"pukul "+hm(cur.t))+'</small></h2><div class="grid">'+
    stat("Arus",cvk==null?"—":f1(cvk," knot"),cur.cd==null?"Data arus belum tersedia":"Mengalir ke "+dirName(cur.cd)+" · "+f1(cur.cv/3.6," m/s"),cur.cd!=null?arrowSVG(cur.cd):"")+
    stat("Pasang surut",cur.sl==null?"—":f1(cur.sl," m"),tideTxt+(nextX?" · "+(nextX.type==="high"?"pasang":"surut")+" "+hm(nextX.t):""),"")+
    stat("Angin",f0(cur.ws," km/j"),cur.wd==null?"":"Dari "+dirName(cur.wd)+" · hembusan "+f0(cur.wg," km/j"),cur.wd!=null?arrowSVG(cur.wd+180,"var(--muted)"):"")+
    stat("Gelombang",f1(cur.wave," m"),cur.wavp!=null?"Periode "+f0(cur.wavp," detik")+(cur.wavd!=null?" · dari "+dirName(cur.wavd):""):"","")+
    stat("Cuaca",WMO[cur.code]||"—",(cur.temp!=null?f0(cur.temp,"°C"):"")+(cur.pop!=null?" · hujan "+f0(cur.pop,"%"):""),"")+
    stat("Tekanan udara",f0(cur.p," hPa"),cur.dp==null?"":Math.abs(cur.dp)<.4?"Stabil (3 jam)":cur.dp<0?"Turun "+f1(-cur.dp)+" hPa/3 jam":"Naik "+f1(cur.dp)+" hPa/3 jam","")+
    (cur.sst!=null?stat("Suhu air laut",f1(cur.sst,"°C"),"","" ):"")+
    '</div></section>';

  /* Pasang surut */
  const dx=X.filter(e=>e.t>=day.t&&e.t<day.t+86400);
  html+='<section class="card"><h2>Pasang surut <small>tinggi muka laut (m)</small></h2>'+tideChart(H.filter(h=>h.t>=day.t-3600&&h.t<=day.t+90000),X,day,now)+
    (dx.length?'<div class="ext">'+dx.map(e=>'<div><span class="muted">'+(e.type==="high"?"▲ Pasang":"▼ Surut")+'</span><b class="num">'+hm(e.t)+'</b><span class="num">'+f1(e.h," m")+'</span></div>').join("")+'</div>':"")+
    '<div class="legend"><span><i style="background:var(--night)"></i>Malam</span><span><i style="background:var(--sea)"></i>Muka laut</span></div></section>';

  /* Aktivitas ikan */
  html+='<section class="card"><h2>Potensi ikan per jam</h2>'+fishChart(hrs,ev,day,now)+
    '<div class="legend"><span><i style="background:var(--good)"></i>Baik</span><span><i style="background:var(--mid)"></i>Sedang</span><span><i style="background:var(--bad)"></i>Kurang</span><span><i style="background:var(--accent)"></i>Mayor bulan</span><span><i style="background:var(--sea);opacity:.55"></i>Minor bulan</span></div></section>';

  /* Bulan */
  const mid=day.t+43200,mi=moonIllum((isToday?now:mid)*1000),dev=ev.filter(e=>e.t>=day.t&&e.t<day.t+86400);
  const ft=type=>{const e=dev.filter(x=>x.type===type);return e.length?e.map(x=>hm(x.t)).join(", "):"—"};
  const spr=springness(mi.phase);
  html+='<section class="card"><h2>Bulan &amp; solunar</h2><div class="moon">'+moonSVG(mi.phase)+'<div><b>'+phaseName(mi.phase)+'</b> · <span class="num">'+Math.round(mi.frac*100)+'%</span> terang<br><span class="muted" style="font-size:.88rem">'+(spr>.6?"Masa <b>pasang purnama</b> (spring tide): beda pasang–surut besar, arus lebih kencang.":spr<.3?"Masa <b>pasang perbani</b> (neap tide): beda pasang–surut kecil, arus lebih tenang.":"Peralihan antara pasang purnama dan perbani.")+'</span></div></div>'+
    '<dl class="kv" style="margin-top:12px"><dt>Bulan terbit</dt><dd class="num">'+ft("rise")+'</dd><dt>Bulan terbenam</dt><dd class="num">'+ft("set")+'</dd><dt>Mayor (bulan di atas)</dt><dd class="num">'+ft("transit")+'</dd><dt>Mayor (bulan di bawah)</dt><dd class="num">'+ft("under")+'</dd>'+
    (day.rise?'<dt>Matahari terbit / terbenam</dt><dd class="num">'+hm(day.rise)+' / '+hm(day.set)+'</dd>':'')+'</dl></section>';

  /* Tabel per jam */
  html+='<section class="card"><h2>Rincian per jam</h2><div class="tbl"><table><thead><tr><th>Jam</th><th>Skor</th><th>Pasut</th><th>Arus</th><th>Angin</th><th>Gel.</th><th>Cuaca</th></tr></thead><tbody>'+
    hrs.map(h=>'<tr'+(isToday&&now>=h.t&&now<h.t+3600?' class="now"':'')+'><td class="num">'+hm(h.t)+'</td><td class="num" style="color:'+scCol(h.s)+';font-weight:700">'+h.s+'</td><td class="num">'+f1(h.sl)+(h.rate==null?"":h.rate>.03?" ↑":h.rate<-.03?" ↓":" •")+'</td><td class="num">'+(h.cv==null?"—":f1(h.cv/1.852)+" kn "+dirName(h.cd,1))+'</td><td class="num">'+(h.ws==null?"—":f0(h.ws)+" "+dirName(h.wd,1))+'</td><td class="num">'+f1(h.wave)+'</td><td>'+(WMO[h.code]||"—")+'</td></tr>').join("")+
    '</tbody></table></div><p class="muted" style="font-size:.78rem;margin:8px 0 0">Pasut dalam meter; ↑ naik, ↓ turun, • stau. Arus dalam knot, arah = ke mana arus mengalir. Angin dalam km/jam, arah = dari mana angin bertiup.</p></section>';

  /* Tips */
  html+='<section class="card"><h2>Tips untuk kondisi ini</h2><ul class="tips">'+tips(cur,spr,wins).map(t=>"<li>"+t+"</li>").join("")+'</ul>'+
    '<details style="margin-top:12px"><summary>Bagaimana skor dihitung?</summary><ul><li>30% periode solunar: mayor (±1 jam saat bulan di atas atau di bawah kaki) dan minor (±45 menit saat bulan terbit atau terbenam).</li><li>25% gerak air: air yang sedang bergerak (pasang atau surut) lebih baik daripada stau.</li><li>15% cahaya: fajar dan senja ±1,5 jam paling baik.</li><li>15% tekanan udara: turun pelan paling baik, naik cepat kurang baik.</li><li>15% fase bulan: mendekati bulan baru atau purnama lebih baik.</li><li>Skor dikurangi bila angin kencang, hujan lebat, atau gelombang tinggi.</li></ul><p>Ini panduan umum memancing, bukan jaminan. Kebiasaan ikan berbeda per jenis dan spot; catat hasil Anda untuk mengenali pola di spot sendiri.</p></details></section>';

  app.innerHTML=html;
}
function stat(k,v,sub,icon){return '<div class="stat"><small>'+k+'</small><div class="row">'+icon+'<b class="num">'+esc(v)+'</b></div><span>'+esc(sub)+'</span></div>'}
function tips(h,spr,wins){
  const T=[],kn=h.cv!=null?h.cv/1.852:null,sf=safety(h);
  if(sf&&sf[1]==="bad")T.push("<b>Utamakan keselamatan.</b> Gelombang atau angin melewati batas aman BMKG untuk perahu kecil. Sebaiknya mancing dari dermaga atau tunda dulu.");
  else if(sf&&sf[1]==="mid")T.push("Angin atau gelombang mulai tinggi. Pakai pelampung, kabari orang di darat, dan hindari ke tengah selat.");
  if(spr>.6)T.push("Masa pasang purnama: arus di Selat Sunda biasanya deras. Bawa timah lebih berat, dan manfaatkan 1–2 jam menjelang serta sesudah puncak pasang.");
  else if(spr<.3)T.push("Masa perbani: arus lebih lemah. Cocok untuk dasaran dengan umpan ringan dan teknik yang lebih halus.");
  if(kn!=null&&kn>1.5)T.push("Arus sekitar "+f1(kn)+" knot. Cari sisi balik arus (balik karang, pilar dermaga, ujung pemecah ombak), tempat ikan menunggu makanan yang hanyut.");
  if(h.rate!=null&&Math.abs(h.rate)<.03)T.push("Air sedang stau (diam). Biasanya ikan kurang aktif; manfaatkan untuk ganti umpan atau pindah spot.");
  if(h.dp!=null&&h.dp<=-.4&&h.dp>=-2.5)T.push("Tekanan udara turun pelan. Ikan sering lebih aktif menjelang perubahan cuaca, tapi pantau awan gelap di arah barat.");
  if(h.dp!=null&&h.dp<-2.5)T.push("Tekanan turun cepat: tanda cuaca memburuk. Bersiap kembali ke darat.");
  T.push("Ikan predator (kakap, kuwe/GT, tenggiri, barakuda) cenderung aktif saat fajar, senja, dan ketika arus mulai bergerak setelah stau.");
  return T.slice(0,5);
}

/* ===================== LOKASI ===================== */
const sheet=$("#sheet");
function setLoc(l){LOC={n:l.n,lat:+l.lat,lon:+l.lon,d:l.d||""};store.set("pm-loc",LOC);$("#locname").textContent=LOC.n;DATA=null;DAY=0;
  app.innerHTML='<div class="skel"></div><div class="skel"></div>';if(sheet.open)sheet.close();load(false);
  if(typeof commLoad==="function")commLoad()}
function listHTML(arr,kind){return arr.map((p,i)=>'<button data-'+kind+'="'+i+'"><b>'+esc(p.n)+'</b><span>'+esc(p.d||(p.lat.toFixed(3)+", "+p.lon.toFixed(3)))+'</span></button>').join("")}
let RESULTS=[];
function openSheet(){
  $("#presets").innerHTML=listHTML(PRESETS,"preset");
  const sv=store.get("pm-saved",[]);$("#saved").innerHTML=listHTML(sv,"saved");$("#saved-lab").hidden=!sv.length;
  $("#results").innerHTML="";$("#q").value="";
  if(sheet.showModal)sheet.showModal();else sheet.setAttribute("open","");
}
$("#locbtn").addEventListener("click",openSheet);
$("#sheet-x").addEventListener("click",()=>sheet.close());
sheet.addEventListener("click",e=>{if(e.target===sheet)sheet.close();
  const b=e.target.closest("button");if(!b)return;
  if(b.dataset.preset!=null)setLoc(PRESETS[+b.dataset.preset]);
  else if(b.dataset.saved!=null)setLoc(store.get("pm-saved",[])[+b.dataset.saved]);
  else if(b.dataset.res!=null)setLoc(RESULTS[+b.dataset.res]);
});
$("#gps").addEventListener("click",()=>{
  const b=$("#gps");if(!navigator.geolocation){b.textContent="GPS tidak didukung di perangkat ini";return}
  b.textContent="Mencari lokasi…";
  navigator.geolocation.getCurrentPosition(p=>{b.textContent="📍 Pakai lokasi saya sekarang";
    setLoc({n:"Lokasi saya",lat:+p.coords.latitude.toFixed(4),lon:+p.coords.longitude.toFixed(4)})},
    ()=>{b.textContent="Izin lokasi ditolak. Aktifkan di pengaturan browser."},{enableHighAccuracy:true,timeout:15000,maximumAge:60000});
});
async function search(){
  const q=$("#q").value.trim();if(q.length<2)return;const box=$("#results");box.innerHTML='<p class="muted">Mencari…</p>';
  try{const j=await getJSON("https://geocoding-api.open-meteo.com/v1/search?count=8&language=id&format=json&name="+encodeURIComponent(q));
    RESULTS=(j.results||[]).map(r=>({n:r.name,lat:r.latitude,lon:r.longitude,d:[r.admin2,r.admin1,r.country].filter(Boolean).join(", ")}));
    box.innerHTML=RESULTS.length?listHTML(RESULTS,"res"):'<p class="muted">Tidak ditemukan. Coba nama kota/kecamatan terdekat, atau isi koordinat manual.</p>';
  }catch(e){box.innerHTML='<p class="muted">Pencarian butuh internet.</p>'}
}
$("#qgo").addEventListener("click",search);
$("#q").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();search()}});
$("#llgo").addEventListener("click",()=>{
  const m=$("#ll").value.replace(/\s/g,"").match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  if(!m||Math.abs(+m[1])>90||Math.abs(+m[2])>180){$("#ll").value="";$("#ll").placeholder="Format: -5.9286, 106.0036";return}
  setLoc({n:"Spot "+(+m[1]).toFixed(3)+", "+(+m[2]).toFixed(3),lat:+m[1],lon:+m[2]});
});
$("#savespot").addEventListener("click",()=>{
  const sv=store.get("pm-saved",[]);
  if(!sv.some(s=>Math.abs(s.lat-LOC.lat)<1e-4&&Math.abs(s.lon-LOC.lon)<1e-4)){sv.unshift({n:LOC.n,lat:LOC.lat,lon:LOC.lon,d:LOC.d});store.set("pm-saved",sv.slice(0,20))}
  $("#savespot").textContent="★ Tersimpan";setTimeout(()=>{$("#savespot").textContent="☆ Simpan spot saat ini"},1500);openSheet();
});

/* ===================== MULAI ===================== */
$("#days").addEventListener("click",e=>{const b=e.target.closest("[data-day]");if(!b)return;DAY=+b.dataset.day;render();window.scrollTo({top:0})});
$("#refresh").addEventListener("click",()=>{load(true);if(typeof commLoad==="function")commLoad()});
addEventListener("online",()=>load(true));
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&DATA&&Date.now()-DATA.t>45*60*1000)load(false)});
setInterval(()=>{if(!document.hidden)render()},5*60*1000);
$("#locname").textContent=LOC.n;
load(false);
