"use strict";
/* Pemasangan aplikasi, mode offline, dan pembaruan otomatis */
(function(){
  const $=id=>document.getElementById(id);
  const bar=$("pwa-install"),txt=$("pwa-text"),go=$("pwa-go"),x=$("pwa-x");
  const KEY="pm-install-dismissed";
  const standalone=matchMedia("(display-mode: standalone)").matches||navigator.standalone===true;
  const dismissed=()=>{try{return localStorage.getItem(KEY)==="1"}catch(e){return false}};
  let deferred=null;

  /* Minta browser menjaga data belajar agar tidak terhapus otomatis */
  if(navigator.storage&&navigator.storage.persist){navigator.storage.persisted().then(p=>{if(!p)navigator.storage.persist()}).catch(()=>{})}

  /* Android / Chrome / Edge: tombol Pasang */
  addEventListener("beforeinstallprompt",e=>{
    e.preventDefault();deferred=e;
    if(!standalone&&!dismissed())bar.hidden=false;
  });
  go.addEventListener("click",async()=>{
    if(!deferred){bar.hidden=true;return}
    deferred.prompt();
    try{await deferred.userChoice}catch(e){}
    deferred=null;bar.hidden=true;
  });
  x.addEventListener("click",()=>{bar.hidden=true;try{localStorage.setItem(KEY,"1")}catch(e){}});
  addEventListener("appinstalled",()=>{bar.hidden=true});

  /* iPhone / iPad: Safari tidak punya tombol pasang, beri petunjuk */
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
  if(ios&&!standalone&&!dismissed()){
    txt.textContent="Pasang di iPhone: ketuk tombol Bagikan (kotak dengan panah ke atas), lalu pilih “Tambah ke Layar Utama”.";
    go.hidden=true;bar.hidden=false;
  }

  /* Service worker: offline + pembaruan */
  if(!("serviceWorker" in navigator)||location.protocol==="file:")return;
  const toast=$("pwa-update");let reloading=false;
  const hadController=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange",()=>{if(reloading||!hadController)return;reloading=true;location.reload()});
  addEventListener("load",()=>{
    navigator.serviceWorker.register("sw.js",{scope:"./"}).then(reg=>{
      const offer=w=>{toast.hidden=false;$("pwa-reload").onclick=()=>{w.postMessage("skip")}};
      if(reg.waiting&&navigator.serviceWorker.controller)offer(reg.waiting);
      reg.addEventListener("updatefound",()=>{
        const w=reg.installing;if(!w)return;
        w.addEventListener("statechange",()=>{if(w.state==="installed"&&navigator.serviceWorker.controller)offer(w)});
      });
      setInterval(()=>reg.update().catch(()=>{}),60*60*1000);
    }).catch(()=>{});
  });
})();
