"use strict";
/* ============================================================
   Laporan Pemancing: kondisi aktual spot (arus, ombak, air) dan hasil tangkapan + foto.
   Data bersama di Supabase (gratis). Tanpa sinyal: laporan disimpan dulu, terkirim otomatis saat online.
   ============================================================ */
const PMC=window.PM_CONFIG||{};
const SB=String(PMC.supabaseUrl||"").trim().replace(/\/+$/,""),SBK=String(PMC.supabaseKey||"").trim();
const COMM_ON=/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SB)&&SBK.length>20;
const RADIUS_KM=25,HOURS=72,MAX_OUTBOX=5;
const CUR={tenang:"Tenang",sedang:"Sedang",deras:"Deras"};
const WAVE={landai:"Landai",sedang:"Sedang",tinggi:"Tinggi"};
const WATER={jernih:"Jernih",agak_keruh:"Agak keruh",keruh:"Keruh"};
const FISH=["Kakap merah","Kakap putih","Kuwe / GT","Tenggiri","Barakuda","Kerapu","Baronang","Layur","Tongkol","Selar","Bawal","Ekor kuning","Kurisi","Lencam","Belanak","Cumi-cumi","Sotong"];
let COMM={list:[],t:0,offline:false,loading:false,all:false};

const sbHeaders=x=>{const h={apikey:SBK};if(/^eyJ/.test(SBK))h.Authorization="Bearer "+SBK;return Object.assign(h,x||{})};
const commKey=()=>"pm-comm-"+LOC.lat.toFixed(2)+","+LOC.lon.toFixed(2);
function distKm(a,b,c,d){const r=RAD,x=Math.sin((c-a)*r/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin((d-b)*r/2)**2;return 12742*Math.asin(Math.sqrt(x))}
function ago(iso){const m=Math.max(0,Math.round((Date.now()-new Date(iso).getTime())/60000));
  return m<2?"baru saja":m<60?m+" mnt lalu":m<1440?Math.round(m/60)+" jam lalu":Math.round(m/1440)+" hari lalu"}
const DAYS_BACK=30;
const pad2=n=>String(n).padStart(2,"0");
const localDT=d=>d.getFullYear()+"-"+pad2(d.getMonth()+1)+"-"+pad2(d.getDate())+"T"+pad2(d.getHours())+":"+pad2(d.getMinutes());
const HR=["Min","Sen","Sel","Rab","Kam","Jum","Sab"],BL=["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
function when(iso){const d=new Date(iso);return HR[d.getDay()]+", "+d.getDate()+" "+BL[d.getMonth()]+(d.getFullYear()!==new Date().getFullYear()?" "+d.getFullYear():"")+" · "+pad2(d.getHours())+"."+pad2(d.getMinutes())}
function dayLabel(iso){const d=new Date(iso),t=new Date();const k=x=>x.getFullYear()*1e4+x.getMonth()*100+x.getDate();
  const y=new Date(t);y.setDate(t.getDate()-1);
  if(k(d)===k(t))return"Hari ini";if(k(d)===k(y))return"Kemarin";
  return["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"][d.getDay()]+", "+d.getDate()+" "+BL[d.getMonth()]+" "+d.getFullYear()}
function deviceId(){let d=store.get("pm-device",null);if(!d||!/^[a-z0-9]{12,32}$/.test(d)){d=Array.from(crypto.getRandomValues(new Uint8Array(10)),b=>b.toString(36).padStart(2,"0")).join("").slice(0,16);store.set("pm-device",d)}return d}
const flagged=()=>store.get("pm-flagged",[]);
const photoUrl=p=>/^[a-z0-9/_-]+\.jpg$/.test(p||"")?SB+"/storage/v1/object/public/catch/"+p:null;
function toast(msg){let t=document.getElementById("comm-toast");if(!t){t=document.createElement("div");t.id="comm-toast";t.className="toast";t.setAttribute("role","status");document.body.appendChild(t)}
  t.textContent=msg;t.hidden=false;clearTimeout(t._h);t._h=setTimeout(()=>{t.hidden=true},4500)}

/* ---------- ambil laporan di sekitar spot ---------- */
async function commLoad(){
  if(!COMM_ON||COMM.loading)return;COMM.loading=true;
  const dLat=RADIUS_KM/111,dLon=RADIUS_KM/(111*Math.max(.2,Math.cos(LOC.lat*RAD)));
  const since=new Date(Date.now()-HOURS*3600e3).toISOString();
  const q=SB+"/rest/v1/reports?select=*&lat=gte."+(LOC.lat-dLat).toFixed(4)+"&lat=lte."+(LOC.lat+dLat).toFixed(4)+
    "&lon=gte."+(LOC.lon-dLon).toFixed(4)+"&lon=lte."+(LOC.lon+dLon).toFixed(4)+"&observed_at=gte."+encodeURIComponent(since)+"&order=observed_at.desc&limit=80";
  try{
    const r=await fetch(q,{headers:sbHeaders()});if(!r.ok)throw new Error("HTTP "+r.status);
    COMM.list=await r.json();COMM.t=Date.now();COMM.offline=false;store.set(commKey(),{t:COMM.t,list:COMM.list});
  }catch(e){const c=store.get(commKey(),null);COMM.list=c?c.list:[];COMM.t=c?c.t:0;COMM.offline=true}
  COMM.loading=false;
  if(DATA)render();
}
function nearby(){
  const f=flagged();
  return COMM.list.filter(r=>!f.includes(r.id)).map(r=>Object.assign({},r,{km:distKm(LOC.lat,LOC.lon,r.lat,r.lon)})).filter(r=>r.km<=RADIUS_KM)
    .sort((a,b)=>new Date(b.observed_at)-new Date(a.observed_at));
}
function vote(list,key){const c={};list.forEach(r=>{if(r[key])c[r[key]]=(c[r[key]]||0)+1});const k=Object.keys(c).sort((a,b)=>c[b]-c[a])[0];return k||null}
function condText(r){const p=[];if(r.current)p.push("Arus "+CUR[r.current].toLowerCase()+(r.current_dir?" ke "+r.current_dir:""));if(r.wave)p.push("Ombak "+WAVE[r.wave].toLowerCase());if(r.water)p.push("Air "+WATER[r.water].toLowerCase());return p.join(" · ")}

/* ---------- tampilan ---------- */
function commHero(){
  if(!COMM_ON)return"";
  const r=nearby().find(x=>(x.current||x.wave)&&Date.now()-new Date(x.observed_at)<3*3600e3);
  return r?'<p class="comm-hero">👥 Laporan pemancing '+esc(ago(r.observed_at))+': <b>'+esc(condText(r))+'</b></p>':"";
}
function commCard(){
  if(!COMM_ON)return '<section class="card"><h2>Laporan pemancing</h2><p class="muted" style="margin:0;font-size:.9rem">Fitur laporan kondisi spot dan hasil tangkapan belum diaktifkan. Pemilik aplikasi: isi <b>config.js</b> sesuai PANDUAN-KOMUNITAS.md.</p></section>';
  const L=nearby(),recent=L.filter(r=>Date.now()-new Date(r.observed_at)<6*3600e3),out=store.get("pm-outbox",[]);
  const cur=vote(recent,"current"),wav=vote(recent,"wave"),wat=vote(recent,"water");
  const catches=L.filter(r=>r.fish);
  let h='<section class="card" id="comm"><h2>Laporan pemancing <small>radius '+RADIUS_KM+' km · '+HOURS/24+' hari</small></h2>';
  if(cur||wav||wat)h+='<div class="comm-sum"><span class="muted">Kondisi aktual (6 jam terakhir, '+recent.length+' laporan)</span><b>'+[cur&&"Arus "+CUR[cur],wav&&"Ombak "+WAVE[wav],wat&&"Air "+WATER[wat]].filter(Boolean).join(" · ")+'</b></div>';
  else h+='<p class="muted" style="margin:0 0 10px;font-size:.9rem">Belum ada laporan kondisi dalam 6 jam terakhir di sekitar spot ini. Jadilah yang pertama melapor.</p>';
  if(out.length)h+='<p class="status warn" style="margin:0 0 10px">'+out.length+' laporan Anda menunggu sinyal dan akan terkirim otomatis.</p>';
  if(COMM.offline&&COMM.t)h+='<p class="muted" style="font-size:.8rem;margin:0 0 8px">Offline: laporan tersimpan '+esc(ago(new Date(COMM.t).toISOString()))+'.</p>';
  h+='<button class="btn" data-act="comm-new" style="width:100%">+ Lapor kondisi / hasil tangkapan</button>';
  const show=COMM.all?L.slice(0,40):L.slice(0,5);
  if(show.length)h+='<div class="reps">'+show.map(repHTML).join("")+'</div>';
  if(L.length>5)h+='<button class="btn ghost" data-act="comm-all" style="width:100%;margin-top:8px">'+(COMM.all?"Tampilkan lebih sedikit":"Lihat semua ("+L.length+")")+'</button>';
  if(catches.length)h+='<p class="muted" style="font-size:.8rem;margin:10px 0 0">'+catches.length+' laporan tangkapan dalam '+HOURS/24+' hari terakhir.</p>';
  h+='<button class="btn ghost" data-act="comm-history" style="width:100%;margin-top:8px">📅 Riwayat laporan (semua tanggal)</button>';
  return h+'</section>';
}
function repHTML(r){
  const img=photoUrl(r.photo),cond=condText(r);
  let fish="";
  if(r.fish){fish='🎣 <b>'+esc(r.fish)+'</b>'+(r.fish_count?" ×"+esc(r.fish_count):"")+(r.fish_kg?" · "+esc(String(r.fish_kg).replace(".",","))+" kg":"")+(r.bait?" · umpan/teknik: "+esc(r.bait):"")}
  return '<article class="rep">'+
    (img?'<button class="rep-img" data-act="comm-photo" data-src="'+esc(img)+'" aria-label="Lihat foto"><img src="'+esc(img)+'" alt="Foto dari '+esc(r.nickname)+'" loading="lazy"></button>':'')+
    '<div class="rep-body"><div class="rep-head"><b>'+esc(r.nickname)+'</b><span>'+esc(when(r.observed_at))+' ('+esc(ago(r.observed_at))+')</span><span>'+(r.spot?esc(r.spot)+" · ":"")+"±"+Math.max(1,Math.round(r.km))+' km dari spot</span></div>'+
    (cond?'<div class="rep-cond">'+esc(cond)+'</div>':'')+(fish?'<div class="rep-fish">'+fish+'</div>':'')+
    (r.note?'<div class="rep-note">'+esc(r.note)+'</div>':'')+
    '<button class="rep-flag" data-act="comm-flag" data-id="'+esc(r.id)+'">Laporkan tidak pantas</button></div></article>';
}

/* ---------- form laporan ---------- */
const seg=(name,opts)=>'<div class="seg" data-seg="'+name+'">'+Object.entries(opts).map(([k,v])=>'<button type="button" data-v="'+k+'" aria-pressed="false">'+v+'</button>').join("")+'</div>';
function buildSheet(){
  const d=document.createElement("dialog");d.id="rep-sheet";d.setAttribute("aria-labelledby","rep-h");
  d.innerHTML='<form class="sheet" id="rep-form" novalidate>'+
    '<h2 id="rep-h">Lapor kondisi &amp; tangkapan <button type="button" class="x" data-close aria-label="Tutup">×</button></h2>'+
    '<div class="muted" style="font-size:.85rem" id="rep-loc"></div>'+
    '<label class="lab" for="rep-nick">Nama panggilan</label><input id="rep-nick" class="inp" maxlength="30" autocomplete="nickname" placeholder="mis. Andi Merak" required>'+
    '<label class="lab" for="rep-when">Tanggal &amp; jam pengamatan</label><input id="rep-when" class="inp" type="datetime-local" required>'+
    '<div class="lab">Arus</div>'+seg("current",CUR)+
    '<select id="rep-dir" class="inp" aria-label="Arah arus mengalir ke"><option value="">Arah arus (opsional)</option>'+["U","TL","T","TG","S","BD","B","BL"].map(x=>'<option value="'+x+'">Mengalir ke '+DIR[DIRS.indexOf(x)]+'</option>').join("")+'</select>'+
    '<div class="lab">Ombak</div>'+seg("wave",WAVE)+
    '<div class="lab">Air</div>'+seg("water",WATER)+
    '<div class="lab">Hasil tangkapan (opsional)</div>'+
    '<input id="rep-fish" class="inp" list="fish-list" maxlength="60" placeholder="Jenis ikan, mis. Kakap merah"><datalist id="fish-list">'+FISH.map(f=>'<option value="'+f+'">').join("")+'</datalist>'+
    '<div class="field"><input id="rep-count" class="inp" type="number" min="0" max="999" inputmode="numeric" placeholder="Jumlah ekor"><input id="rep-kg" class="inp" type="text" inputmode="decimal" maxlength="6" placeholder="Berat total (kg), mis. 2,5"></div>'+
    '<input id="rep-bait" class="inp" maxlength="60" placeholder="Umpan / teknik, mis. udang hidup, jigging">'+
    '<label class="lab" for="rep-photo">Foto (opsional)</label><input id="rep-photo" type="file" accept="image/*">'+
    '<img id="rep-prev" alt="" hidden class="rep-prev">'+
    '<label class="lab" for="rep-note">Catatan</label><textarea id="rep-note" class="inp" maxlength="300" rows="2" placeholder="mis. ikan naik saat air mulai surut"></textarea>'+
    '<label class="chk"><input type="checkbox" id="rep-gps"> Pakai lokasi GPS saya sekarang</label>'+
    '<label class="chk"><input type="checkbox" id="rep-blur" checked> Samarkan titik persis (±3 km) agar spot rahasia aman</label>'+
    '<p class="muted" style="font-size:.78rem;margin:0">Laporan dan foto bisa dilihat semua pengguna aplikasi. Jangan unggah wajah orang lain tanpa izin.</p>'+
    '<p class="err" id="rep-err" hidden></p>'+
    '<button class="btn" id="rep-send">Kirim laporan</button></form>';
  document.body.appendChild(d);
  const hideErr=()=>{d.querySelector("#rep-err").hidden=true};d.addEventListener("input",hideErr);
  d.addEventListener("click",e=>{
    if(e.target.closest(".seg button"))hideErr();
    if(e.target===d||e.target.closest("[data-close]"))d.close();
    const b=e.target.closest(".seg button");if(b){const on=b.getAttribute("aria-pressed")!=="true";b.parentNode.querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed","false"));b.setAttribute("aria-pressed",String(on))}
  });
  d.querySelector("#rep-photo").addEventListener("change",async e=>{const f=e.target.files[0],p=d.querySelector("#rep-prev");
    if(!f){p.hidden=true;return}try{const b=await shrink(f);p.src=URL.createObjectURL(b);p.hidden=false;p._blob=b}catch(err){p.hidden=true;e.target.value="";showErr("Foto tidak bisa dibaca. Pilih foto JPG atau PNG lain.")}});
  d.querySelector("#rep-form").addEventListener("submit",e=>{e.preventDefault();submitReport(d)});
  return d;
}
function openReport(){
  const d=document.getElementById("rep-sheet")||buildSheet();
  d.querySelector("#rep-form").reset();d.querySelectorAll(".seg button").forEach(x=>x.setAttribute("aria-pressed","false"));
  const p=d.querySelector("#rep-prev");p.hidden=true;p._blob=null;d.querySelector("#rep-err").hidden=true;
  d.querySelector("#rep-nick").value=store.get("pm-nick","");d.querySelector("#rep-blur").checked=true;
  d.querySelector("#rep-loc").textContent="Spot: "+LOC.n;
  const w=d.querySelector("#rep-when");w.value=localDT(new Date());w.max=localDT(new Date(Date.now()+5*60e3));w.min=localDT(new Date(Date.now()-DAYS_BACK*864e5));
  if(d.showModal)d.showModal();else d.setAttribute("open","");
}
function showErr(m){const e=document.getElementById("rep-err");if(e){e.textContent=m;e.hidden=false}}
/* Perkecil foto (maks. 1280 px, JPEG). Menggambar ulang di canvas juga menghapus data EXIF termasuk lokasi GPS foto. */
function shrink(file){return new Promise((ok,no)=>{const img=new Image(),u=URL.createObjectURL(file);
  img.onload=()=>{const s=Math.min(1,1280/Math.max(img.width,img.height)),c=document.createElement("canvas");c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>b?ok(b):no(new Error("encode")),"image/jpeg",.74)};
  img.onerror=()=>{URL.revokeObjectURL(u);no(new Error("decode"))};img.src=u})}
const blobToData=b=>new Promise(ok=>{const r=new FileReader();r.onload=()=>ok(r.result);r.readAsDataURL(b)});
function dataToBlob(u){const [h,b64]=u.split(","),bin=atob(b64),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:(h.match(/data:([^;]+)/)||[])[1]||"image/jpeg"})}
function getGPS(){return new Promise(ok=>{if(!navigator.geolocation)return ok(null);navigator.geolocation.getCurrentPosition(p=>ok({lat:p.coords.latitude,lon:p.coords.longitude}),()=>ok(null),{enableHighAccuracy:true,timeout:12000,maximumAge:120000})})}

async function submitReport(d){
  const v=id=>d.querySelector(id).value.trim(),segv=n=>{const b=d.querySelector('[data-seg="'+n+'"] [aria-pressed="true"]');return b?b.dataset.v:null};
  const nick=v("#rep-nick");
  if(nick.length<2)return showErr("Isi nama panggilan (minimal 2 huruf).");
  const rep={nickname:nick,spot:LOC.n.slice(0,60),current:segv("current"),current_dir:v("#rep-dir")||null,wave:segv("wave"),water:segv("water"),
    fish:v("#rep-fish")||null,fish_count:v("#rep-count")?Math.min(999,Math.max(0,parseInt(v("#rep-count"),10)||0)):null,
    fish_kg:v("#rep-kg")?Math.min(999,Math.max(0,Math.round(parseFloat(v("#rep-kg").replace(",","."))*100)/100||0)):null,
    bait:v("#rep-bait")||null,note:v("#rep-note")||null,observed_at:null,device:deviceId()};
  if(v("#rep-kg")&&!/^\d{1,3}([.,]\d{1,2})?$/.test(v("#rep-kg")))return showErr("Berat ditulis dalam kg, mis. 2,5 atau 12.");
  const when=v("#rep-when")?new Date(v("#rep-when")):null;
  if(!when||isNaN(when))return showErr("Isi tanggal dan jam pengamatan.");
  if(when.getTime()>Date.now()+10*60e3)return showErr("Tanggal dan jam tidak boleh di masa depan.");
  if(when.getTime()<Date.now()-DAYS_BACK*864e5)return showErr("Laporan paling lama "+DAYS_BACK+" hari ke belakang.");
  rep.observed_at=when.toISOString();
  const blob=d.querySelector("#rep-prev")._blob||null;
  if(!rep.current&&!rep.wave&&!rep.water&&!rep.fish&&!blob)return showErr("Pilih minimal satu kondisi (arus, ombak, air) atau isi hasil tangkapan.");
  const btn=d.querySelector("#rep-send");btn.disabled=true;btn.textContent="Mengirim…";
  let pos={lat:LOC.lat,lon:LOC.lon};
  if(d.querySelector("#rep-gps").checked){const g=await getGPS();if(g)pos=g}
  if(d.querySelector("#rep-blur").checked){pos={lat:Math.round(pos.lat/.03)*.03,lon:Math.round(pos.lon/.03)*.03}}
  rep.lat=+pos.lat.toFixed(4);rep.lon=+pos.lon.toFixed(4);
  store.set("pm-nick",nick);
  const item={rep,photo:blob?await blobToData(blob):null,t:Date.now()};
  const res=await sendOne(item);
  btn.disabled=false;btn.textContent="Kirim laporan";
  if(res==="ok"){d.close();toast("Terima kasih! Laporan terkirim.");COMM.all=false;commLoad()}
  else if(res==="net"){const out=store.get("pm-outbox",[]);if(out.length>=MAX_OUTBOX)out.shift();out.push(item);
    if(!trySave("pm-outbox",out)){item.photo=null;out[out.length-1]=item;trySave("pm-outbox",out)}
    d.close();toast("Tidak ada sinyal. Laporan disimpan dan dikirim otomatis saat ada sinyal.");if(DATA)render()}
  else showErr(res);
}
function trySave(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}
/* Kirim satu laporan. Hasil: "ok", "net" (tidak ada sinyal), atau pesan galat. */
async function sendOne(item){
  try{
    const rep=Object.assign({},item.rep);
    if(item.photo){
      const path=new Date().toISOString().slice(0,7).replace("-","/")+"/"+rep.device+"-"+Date.now().toString(36)+".jpg";
      const up=await fetch(SB+"/storage/v1/object/catch/"+path,{method:"POST",headers:sbHeaders({"Content-Type":"image/jpeg","x-upsert":"false","cache-control":"31536000"}),body:dataToBlob(item.photo)});
      if(!up.ok)return up.status>=500?"net":"Foto gagal diunggah ("+up.status+"). Coba foto lain atau kirim tanpa foto.";
      rep.photo=path;
    }
    const r=await fetch(SB+"/rest/v1/reports",{method:"POST",headers:sbHeaders({"Content-Type":"application/json",Prefer:"return=minimal"}),body:JSON.stringify(rep)});
    if(r.ok)return"ok";
    if(r.status>=500)return"net";
    let msg="";try{msg=(await r.json()).message||""}catch(e){}
    if(/Terlalu banyak/i.test(msg))return"Terlalu banyak laporan dari perangkat ini. Coba lagi beberapa menit lagi.";
    if(/permission denied/i.test(msg))return"Server belum memberi izin menyimpan laporan ("+r.status+"). Pemilik aplikasi: jalankan ulang SETUP-KOMUNITAS.sql di Supabase.";
    return"Laporan ditolak server ("+r.status+(msg?": "+msg.slice(0,120):"")+"). Periksa isian lalu coba lagi.";
  }catch(e){return"net"}
}
let FLUSHING=false;
async function flushOutbox(){
  if(!COMM_ON||!navigator.onLine||FLUSHING)return;
  FLUSHING=true;
  try{
    let sent=0,dropped=0;
    for(;;){
      const out=store.get("pm-outbox",[]);if(!out.length)break;
      const res=await sendOne(out[0]);if(res==="net")break;
      // hapus dari antrean setelah terkirim (atau ditolak server, agar tidak macet)
      const now=store.get("pm-outbox",[]);if(now.length&&now[0].t===out[0].t)now.shift();store.set("pm-outbox",now);
      if(res==="ok")sent++;else dropped++;
    }
    if(sent)toast(sent+" laporan tertunda berhasil terkirim.");
    else if(dropped)toast(dropped+" laporan tertunda ditolak server dan dibatalkan.");
    if(sent||dropped)commLoad();
  }finally{FLUSHING=false}
}
async function flag(id){
  if(!confirm("Laporkan laporan/foto ini sebagai tidak pantas? Laporan yang dilaporkan beberapa orang akan disembunyikan."))return;
  const f=flagged();f.push(id);store.set("pm-flagged",f.slice(-200));render();
  try{await fetch(SB+"/rest/v1/rpc/flag_report",{method:"POST",headers:sbHeaders({"Content-Type":"application/json"}),body:JSON.stringify({rid:id})})}catch(e){}
  toast("Terima kasih, laporan disembunyikan dari tampilan Anda.");
}
function photoView(src){
  let d=document.getElementById("photo-view");
  if(!d){d=document.createElement("dialog");d.id="photo-view";d.className="photo-view";d.innerHTML='<button class="x" aria-label="Tutup">×</button><img alt="Foto laporan">';document.body.appendChild(d);d.addEventListener("click",()=>d.close())}
  d.querySelector("img").src=src;if(d.showModal)d.showModal();else d.setAttribute("open","");
}

/* ---------- riwayat laporan (semua tanggal) ---------- */
const HIST={rows:[],cursor:null,done:false,loading:false,again:false};
function buildHistory(){
  const d=document.createElement("dialog");d.id="hist-sheet";d.setAttribute("aria-labelledby","hist-h");
  d.innerHTML='<div class="sheet"><h2 id="hist-h">Riwayat laporan <button type="button" class="x" data-close aria-label="Tutup">×</button></h2>'+
    '<div class="muted" style="font-size:.85rem" id="hist-loc"></div>'+
    '<label class="lab" for="hist-range">Rentang waktu</label><select id="hist-range" class="inp"><option value="7">7 hari terakhir</option><option value="30" selected>30 hari terakhir</option><option value="90">3 bulan terakhir</option><option value="365">1 tahun terakhir</option><option value="0">Semua</option></select>'+
    '<label class="lab" for="hist-date">Atau pilih tanggal tertentu</label><input id="hist-date" class="inp" type="date">'+
    '<label class="chk"><input type="checkbox" id="hist-fish"> Hanya hasil tangkapan</label>'+
    '<div id="hist-list" class="reps"></div><p class="muted" id="hist-msg" style="text-align:center;font-size:.88rem"></p>'+
    '<button class="btn ghost" id="hist-more" hidden>Muat lebih banyak</button></div>';
  document.body.appendChild(d);
  d.addEventListener("click",e=>{
    if(e.target===d||e.target.closest("[data-close]")){d.close();return}
    const b=e.target.closest("[data-act]");if(!b)return;
    if(b.dataset.act==="comm-photo")photoView(b.dataset.src);
    else if(b.dataset.act==="comm-flag")flag(b.dataset.id).then(()=>drawHistory());
  });
  d.querySelector("#hist-range").addEventListener("change",()=>{d.querySelector("#hist-date").value="";loadHistory(true)});
  d.querySelector("#hist-date").addEventListener("change",()=>loadHistory(true));
  d.querySelector("#hist-fish").addEventListener("change",()=>loadHistory(true));
  d.querySelector("#hist-more").addEventListener("click",()=>loadHistory(false));
  return d;
}
function openHistory(){
  const d=document.getElementById("hist-sheet")||buildHistory();
  d.querySelector("#hist-loc").textContent="Radius "+RADIUS_KM+" km dari "+LOC.n;
  d.querySelector("#hist-date").max=localDT(new Date()).slice(0,10);
  if(d.showModal)d.showModal();else d.setAttribute("open","");
  loadHistory(true);
}
async function loadHistory(reset){
  const d=document.getElementById("hist-sheet");if(!d)return;
  // filter diubah saat masih memuat: ulangi dengan filter terbaru setelah selesai
  if(HIST.loading){if(reset)HIST.again=true;return}
  if(reset){HIST.rows=[];HIST.cursor=null;HIST.done=false}
  if(HIST.done)return;
  HIST.loading=true;d.querySelector("#hist-msg").textContent="Memuat…";d.querySelector("#hist-more").hidden=true;
  const dLat=RADIUS_KM/111,dLon=RADIUS_KM/(111*Math.max(.2,Math.cos(LOC.lat*RAD)));
  let q=SB+"/rest/v1/reports?select=*&lat=gte."+(LOC.lat-dLat).toFixed(4)+"&lat=lte."+(LOC.lat+dLat).toFixed(4)+
    "&lon=gte."+(LOC.lon-dLon).toFixed(4)+"&lon=lte."+(LOC.lon+dLon).toFixed(4)+"&order=observed_at.desc&limit=20";
  const day=d.querySelector("#hist-date").value,range=+d.querySelector("#hist-range").value;
  let from=null,to=null;
  if(day){from=new Date(day+"T00:00");to=new Date(from.getTime()+864e5)}
  else if(range)from=new Date(Date.now()-range*864e5);
  if(from)q+="&observed_at=gte."+encodeURIComponent(from.toISOString());
  const upper=HIST.cursor||(to?to.toISOString():null);
  if(upper)q+="&observed_at=lt."+encodeURIComponent(upper);
  if(d.querySelector("#hist-fish").checked)q+="&fish=not.is.null";
  try{
    const r=await fetch(q,{headers:sbHeaders()});if(!r.ok)throw new Error("HTTP "+r.status);
    const rows=await r.json();
    HIST.rows=HIST.rows.concat(rows);HIST.done=rows.length<20;
    if(rows.length)HIST.cursor=rows[rows.length-1].observed_at;
    d.querySelector("#hist-msg").textContent="";
  }catch(e){d.querySelector("#hist-msg").textContent="Riwayat butuh sinyal internet. Coba lagi nanti."}
  HIST.loading=false;
  if(HIST.again){HIST.again=false;return loadHistory(true)}
  drawHistory();
}
function drawHistory(){
  const d=document.getElementById("hist-sheet");if(!d)return;
  const f=flagged(),rows=HIST.rows.filter(r=>!f.includes(r.id)).map(r=>Object.assign({},r,{km:distKm(LOC.lat,LOC.lon,r.lat,r.lon)})).filter(r=>r.km<=RADIUS_KM);
  let h="",last="";
  rows.forEach(r=>{const lbl=dayLabel(r.observed_at);if(lbl!==last){h+='<div class="hist-day">'+esc(lbl)+'</div>';last=lbl}h+=repHTML(r)});
  d.querySelector("#hist-list").innerHTML=h;
  const msg=d.querySelector("#hist-msg");
  if(!rows.length&&!HIST.loading&&!msg.textContent)msg.textContent="Belum ada laporan pada rentang ini.";
  else if(rows.length&&HIST.done&&!msg.textContent)msg.textContent=rows.length+" laporan";
  d.querySelector("#hist-more").hidden=HIST.done||HIST.loading;
}

/* ---------- sambungkan ke aplikasi ---------- */
app.addEventListener("click",e=>{
  const b=e.target.closest("[data-act]");if(!b)return;
  const a=b.dataset.act;
  if(a==="comm-new")openReport();
  else if(a==="comm-all"){COMM.all=!COMM.all;render()}
  else if(a==="comm-history")openHistory();
  else if(a==="comm-flag")flag(b.dataset.id);
  else if(a==="comm-photo")photoView(b.dataset.src);
});
if(COMM_ON){
  addEventListener("online",()=>{flushOutbox();commLoad()});
  setInterval(()=>{if(!document.hidden)commLoad()},5*60*1000);
  commLoad();flushOutbox();
}else if(DATA)render();
