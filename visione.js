// Lettore di Il Regno: il flusso del canale aperto (nativo o hls.js), attese e codici, caduta e riconnessione, pausa, tracce audio,
// comandi del tempo. Si carica dopo la prima schermata (dopoPrimaSchermata, `carica`), come hls.js: la prima schermata non lo aspetta.
// Il primo clic e la chiusura sono già nella pagina. Un «Riprova» dopo un'attesa scaduta può fare
// arrivare due copie dello script. Comandi, eventi e stato del flusso si installano una volta sola.
// hls resta visibile ad archivio.js anche quando si cambia istanza. Gli altri nomi sono esportati in fondo.
var hls;
(()=>{
if(window.riproduci)return;
const opzioni=window.canaliTV||{guida:programma,preferiti:true,archivio:true};
const testi=opzioni.testi||{
  pausa:"Pausa",riprendi:"Riprendi",fermo:"In pausa",riconnessione:"Riconnessione…",lenta:"Linea lenta, sto caricando…",
  audio:"Audio",ricomincia:"Ricomincia",diretta:"In diretta",vivo:"● in diretta",ritardo:t=>t+" dalla diretta",
  riprova:"Riprova",chiudi:"Chiudi",errore:(nome,cod)=>nome+" non disponibile ora (codice "+cod+")",
  caduta:nome=>nome+" non risponde",tentativi:"Ho riprovato 3 volte (codice V05)",lingua:"it-IT",fuso:"Europe/Rome",live:"Live"
};
// Note di index.html, spostate qui perché la pagina sta sotto i 16.384 byte gzip:
//  - palco: continua() è sincrono; dati di Muflone solo con esc() (K1).
//  - copertina: sotto c'è la targa; nell'HTML solo la sua identità (lunghezza e coda), l'indirizzo in COPS e in `src` dopo la prima schermata.
//  - #miei: preferiti, poi 3 canali partiti (ilregno.rc e i canali di ilregno.recenti); si rifà da solo, le schede sotto restano.
//  - sostituisci(): si riscrive solo ciò che è cambiato, così il fuoco ripristinato da pagina.js (che osserva i figli di #gruppi) vale ancora.
//  - recente al primo fotogramma: il canale entra nei recenti all'evento `playing`, non al clic.
//  - dopoPrimaSchermata(): il resto parte dopo un fotogramma vero (requestAnimationFrame, poi un compito).
//  - storia in caricamento (Muflone.storiaPronta() false): si aspetta al più 1 s senza niente da premere.
//  - lettore e scorrimento: alla chiusura la scheda da cui si era partiti resta ferma sullo schermo. Chrome ancora la pagina da solo quando
//    «I tuoi canali» nasce sopra la scheda: perciò il compenso si misura dopo il disegno (S11@98: due compensi sommati sposterebbero la scheda di 114 px).
// Lo strato del lettore sta qui e non in index.html, che tiene solo il nero, il titolo e la ✕ (il primo clic su un canale è subito): stile,
// comandi, errore, barra che sparisce, programma in onda. Arriva dopo la prima schermata, prima del resto di questo file.
// Aspetto: Marea, approvata da Lorenzo il 14/12 (tavola tasks/2026-12-08-design/tavole/marea/canale.png, TV 960×540). Ogni comando
// ha l'area da premere alta 64 px (prove TV-puntatore e A17); la forma che si vede (capsula 40, disco 56, tondo 40) la disegna il
// suo ::before. A riposo nessun contenitore; scelto (frecce o puntatore) avorio pieno e scala 1,05; premuto avorio scuro e 0,97.
// Veli fermi in alto e in basso che spariscono con i comandi (solo opacità: niente si ridisegna sotto il video). Niente caratteri,
// immagini o file da fuori: le icone sono SVG scritti qui, il logo del canale è la stessa immagine già caricata nella sua scheda.
const stile=document.head.appendChild(document.createElement("style"));
stile.textContent=`#modal{--avorio:#f4ede4;--avorio-giu:#ddd0c2;--inchiostro:#1b0b12;--testo-2:rgba(244,237,228,.7);--vetro:rgba(244,237,228,.11);--vetro-2:rgba(244,237,228,.17);
  --scuro:rgba(14,7,11,.74);--rosso:#ff3048;--basso:20px;color:var(--avorio);font-family:Roboto,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
#modal [hidden]{display:none!important}
#modal .ic{display:block;flex:none;width:20px;height:20px;overflow:visible}
#modal .barra{z-index:1;align-items:flex-start;gap:12px;padding:22px var(--margine-lato) 0;transition:opacity .2s}
#modal .barra::before{content:"";position:absolute;z-index:-1;left:0;right:0;top:0;height:190px;pointer-events:none;
  background:linear-gradient(180deg,rgba(8,4,6,.94),rgba(8,4,6,.86) 38%,rgba(8,4,6,.4) 70%,rgba(8,4,6,0))}
#modal .nome{display:flex;align-items:flex-start;gap:14px;flex:1 1 0;min-width:0;padding:10px 0 0}
#canaleLogo{display:flex;flex:none;align-items:center;justify-content:center;width:44px;height:44px;margin-top:-2px;border-radius:50%;background:#f7f3ef;overflow:hidden}
#canaleLogo img{display:block;width:32px;height:32px;object-fit:contain}
#canaleTesti{flex:1 1 auto;min-width:0}
#canaleNome{display:flex;align-items:center;gap:10px;min-width:0}
#modal #titolo{display:block;min-width:0;font-size:19px;line-height:24px;font-weight:500;letter-spacing:-.01em;text-shadow:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#dalvivo{display:flex;flex:none;align-items:center;gap:5px;font-size:12px;line-height:16px;font-weight:500;letter-spacing:.06em;text-transform:uppercase;color:var(--rosso)}
#dalvivo::before{content:"";width:5px;height:5px;border-radius:50%;background:currentColor}
#inonda{margin-top:2px;font-size:14px;line-height:20px;font-weight:400;color:var(--testo-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
#inonda .tp::before{content:"\\00b7";margin:0 6px 0 2px}
#avanza{width:200px;max-width:100%;height:2px;margin-top:8px;border-radius:1px;background:rgba(244,237,228,.2);overflow:hidden}
#avanza i{display:block;height:100%;width:0;background:var(--rosso)}
#modal .cmd{position:relative;isolation:isolate;flex:none;display:inline-flex;align-items:center;justify-content:center;gap:9px;height:64px;max-width:100%;margin:0;
  padding:0 16px 0 13px;border:0;border-radius:0;background:none;color:var(--avorio);font:500 14px/20px Roboto,system-ui,sans-serif;letter-spacing:.005em;
  white-space:nowrap;text-align:left;pointer-events:auto;transform-origin:50% 50%;transition:opacity .2s,transform .12s}
#modal .cmd::before{content:"";position:absolute;z-index:-1;left:0;right:0;top:12px;bottom:12px;border-radius:999px;transition:background-color .12s}
#modal .cmd>span{min-width:0;overflow:hidden;text-overflow:ellipsis}
#modal .disco{width:64px;padding:0}
#modal .disco::before{top:4px;right:4px;bottom:4px;left:4px;border-radius:50%;background:rgba(14,7,11,.46)}
#modal .disco .ic{width:24px;height:24px}
#modal:not(.inpausa) #pausa .i-riprendi,#modal.inpausa #pausa .i-pausa{display:none}
#modal .tondo{width:64px;padding:0}
#modal .tondo::before{left:12px;right:12px}
#modal .vela{justify-content:flex-end;padding-right:10px}
#modal .vela::before{left:auto;right:0;width:40px;background:rgba(14,7,11,.46)}
#modal .sx{padding-left:0}
#modal .sx::before{left:-13px}
#modal .dx{padding-right:0;--punto:var(--rosso)}
#modal .dx::before{right:-16px}
#modal #audio{margin-right:-12px}
#audio .k{font-weight:400;opacity:.7}
#modal #audio[aria-expanded=true]::before{background:var(--vetro-2)}
#modal .sec{padding:0 22px 0 18px;gap:10px;font-size:16px}
#modal .sec::before{top:8px;bottom:8px;background:var(--vetro)}
#modal .pri::before{background:var(--vetro-2)}
#modal .voce{justify-content:flex-start;gap:10px;width:100%;padding:0 14px;font-size:16px;color:var(--testo-2)}
#modal .voce::before{top:10px;bottom:10px;border-radius:12px}
#modal .voce[aria-pressed=true]{color:var(--avorio)}
#modal .voce .ic,#modal .voce .posto{width:18px;height:18px;flex:none}
#modal .voce .ic{color:var(--rosso)}
#modal :focus{outline:none}
#modal .cmd.cmd:focus-visible{color:var(--inchiostro);transform:scale(1.05);--punto:#d0122c}
#modal .cmd.cmd:focus-visible::before{background:var(--avorio)}
#modal .voce.voce.voce:focus-visible{transform:none}
@media not all and (pointer:coarse){
  #modal .cmd.cmd:hover{color:var(--inchiostro);transform:scale(1.05);--punto:#d0122c}
  #modal .cmd.cmd:hover::before{background:var(--avorio)}
  #modal .voce.voce.voce:hover{transform:none}
  #modal #linea:hover .binario{background:rgba(244,237,228,.36)}
  #modal #linea:hover #punto{transform:scale(1.6)}
}
#modal .cmd.cmd:active{color:var(--inchiostro);transform:none;--punto:#d0122c}
#modal .cmd.cmd:active::before{background:var(--avorio-giu);transform:scale(.97)}
#modal .voce.voce.voce:active{transform:none}
#modal .cmd,#modal #tempo,#modal #audioScelte{transition:opacity .2s,transform .12s}
#modal.nasc:not(.errore) .barra,#modal.nasc:not(.errore) .cmd,#modal.nasc:not(.errore) #tempo,#modal.nasc:not(.errore) #audioScelte{opacity:0}
#modal.nasc:not(.errore) #closePlayer,#modal.nasc:not(.errore) .cmd,#modal.nasc:not(.errore) #linea{pointer-events:none}
#modal.nasc.inpausa:not(.errore) #diretta{opacity:1;pointer-events:auto}
#modal.nasc.inpausa:not(.errore) #diretta::before{background:var(--scuro)}
#modal #audioScelte{position:absolute;top:86px;right:var(--margine-lato);z-index:3;display:flex;flex-direction:column;width:248px;max-width:calc(100% - 2*var(--margine-lato));
  padding:4px 8px 8px;border-radius:20px;background:#1a0d13;box-shadow:0 0 0 1px rgba(244,237,228,.08)}
#audioScelte .capo{padding:10px 14px 2px;font-size:12px;line-height:16px;font-weight:500;letter-spacing:.08em;text-transform:uppercase;color:var(--testo-2)}
#modal #basso{position:absolute;left:var(--margine-lato);right:var(--margine-lato);bottom:var(--basso);z-index:2;display:flex;flex-direction:column;pointer-events:none}
#modal #basso::before{content:"";position:absolute;z-index:-1;left:calc(-1*var(--margine-lato));right:calc(-1*var(--margine-lato));top:-90px;bottom:calc(-1*var(--basso));
  pointer-events:none;background:linear-gradient(180deg,rgba(8,4,6,0),rgba(8,4,6,.5) 40%,rgba(8,4,6,.9));transition:opacity .2s}
#modal.nasc:not(.errore) #basso::before,#modal.errore #basso::before,#modal.errore .barra::before{opacity:0}
#modal .riga{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;column-gap:10px}
#modal .ala{display:flex;align-items:center;gap:4px;min-width:0}
#modal .destra{justify-content:flex-end}
#modal #indietro30{margin-left:auto}
#modal #avanti30{margin-right:auto}
#modal #tempo{display:flex;align-items:flex-end;gap:16px;font-variant-numeric:tabular-nums}
#modal #lineaInizio,#modal #lineaFine{flex:none;padding-bottom:8px;font-size:14px;line-height:20px;font-weight:500;text-shadow:none}
#modal #lineaFine{color:var(--testo-2)}
#modal #linea{position:relative;flex:1 1 0;min-width:0;height:64px;cursor:pointer;pointer-events:auto}
#modal #linea .binario{position:absolute;left:0;right:0;top:44px;height:4px;border-radius:2px;background:rgba(244,237,228,.22);transition:background-color .12s}
#modal #linea i{position:absolute;top:0;bottom:0;border-radius:2px}
#modal #rivedibile{background:rgba(244,237,228,.42)}
#modal #visto{background:var(--rosso)}
#modal .binario #vivo{top:-4px;bottom:auto;width:2px;height:12px;margin-left:-1px;border-radius:1px;background:var(--rosso)}
#modal .binario #punto{top:50%;bottom:auto;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:var(--avorio);transition:transform .12s}
#modal #ritardo{position:absolute;top:4px;display:flex;align-items:center;height:26px;padding:0 10px;border-radius:13px;background:rgba(14,7,11,.8);color:var(--avorio);
  font-size:13px;line-height:16px;font-weight:500;white-space:nowrap;text-shadow:none;transform:translateX(-50%)}
#modal #ritardo.vivo{color:#ff8593}
#modal #inpausa,#modal #riconnessione,#modal #lenta{z-index:3}
#modal #inpausa{position:absolute;left:var(--margine-lato);bottom:calc(var(--basso) + 76px + var(--su-tempo,0px) + var(--su-righe,0px));display:flex;align-items:center;gap:8px;
  height:32px;padding:0 14px 0 10px;border-radius:16px;background:var(--scuro);font-size:14px;line-height:20px;font-weight:500;white-space:nowrap;pointer-events:none}
#modal #inpausa .ic{width:16px;height:16px}
#modal #riconnessione,#modal #lenta{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;gap:12px;max-width:calc(100% - 2*var(--margine-lato));
  height:48px;padding:0 20px 0 14px;border-radius:24px;background:var(--scuro);color:rgba(244,237,228,.86);font-size:16px;line-height:22px;font-weight:400;white-space:nowrap;
  overflow:hidden;pointer-events:none}
#modal #riconnessione::before,#modal #lenta::before{content:"";flex:none;width:24px;height:24px;animation:mufloneRuota 1s linear infinite;
  background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='10.9' fill='none' stroke='rgba(244,237,228,.16)' stroke-width='2.2'/%3E%3Cpath d='M12 1.1a10.9 10.9 0 0 1 10.9 10.9' fill='none' stroke='%23ff3048' stroke-width='2.2'/%3E%3C/svg%3E") center/24px 24px no-repeat}
@keyframes mufloneRuota{to{transform:rotate(360deg)}}
#modal #err{display:none;position:absolute;top:0;right:0;bottom:0;left:0;flex-direction:column;align-items:flex-start;justify-content:center;gap:0;padding:0 var(--margine-lato);text-align:left;
  background:radial-gradient(90% 80% at 0 0,#3a0f1d,rgba(58,15,29,.3) 45%,rgba(14,7,11,0) 75%),#0e070b}
#modal.errore #err{display:flex}
#modal.errore #video{visibility:hidden}
#modal.manca #basso{display:none}
#modal #err p{margin:0}
#modal #errmsg{max-width:640px;font-size:30px;line-height:34px;font-weight:500;letter-spacing:-.02em}
#modal #errcod{margin-top:10px;max-width:560px;font-size:16px;line-height:22px;font-weight:400;color:var(--testo-2)}
#modal #errcod:empty{display:none}
#modal #err div{display:flex;flex-wrap:wrap;gap:12px;margin-top:22px}
#modal.errore #pausa,#modal.errore #audio,#modal.errore #audioScelte,#modal.errore #diretta,#modal.errore #inpausa,#modal.errore #riconnessione,#modal.errore #lenta,
#modal.errore #tempo,#modal.errore #ricomincia,#modal.errore #indietro30,#modal.errore #avanti30,#modal.errore #dalvivo,#modal.manca #dalvivo{display:none}
@media(max-width:720px){
  #modal{--margine-lato:20px;--basso:16px;--su-righe:64px}
  #modal #canaleLogo,#audio .k{display:none!important}
  #modal .barra{padding-top:12px}
  #modal #audioScelte{top:76px}
  #modal .riga{display:flex;flex-wrap:wrap;justify-content:center;column-gap:4px}
  #modal .riga::after{content:"";flex-basis:100%;order:4}
  #modal .ala{display:contents}
  #modal #ricomincia{order:1;margin-right:auto}
  #modal #stella{order:2;margin-left:auto}
  #modal #diretta{order:3;margin-left:auto}
  #modal #stella+#diretta{margin-left:0}
  #modal #indietro30{order:5;margin:0}
  #modal #pausa{order:6}
  #modal #avanti30{order:7;margin:0}
  #modal #errmsg{font-size:24px;line-height:28px}
}`;
// Icone di Marea (tasks/2026-12-08-design/tavole/marea/icone.js): griglia 24, tratto 2. Le cifre dentro ±30 sono tracciati, non testo:
// un <text> conterebbe come scritta sotto i 12 px (S1).
const ICO=(d,c)=>'<svg class="ic'+(c?" "+c:"")+'" viewBox="0 0 24 24" aria-hidden="true">'+d+"</svg>";
const TR='fill="none" stroke="currentColor" stroke-width="2"', PI='fill="currentColor"';
const TRENTA='<path d="M7.8 10.4C8.2 9.95 8.8 9.7 9.45 9.7c.95 0 1.6.55 1.6 1.4 0 .9-.7 1.75-1.85 1.75 1.25 0 2 .65 2 1.6S10.45 16 9.4 16c-.7 0-1.3-.25-1.7-.75" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="14.35" cy="12.85" rx="1.75" ry="3.15" fill="none" stroke="currentColor" stroke-width="1.5"/>';
const IC={
  inizio:ICO('<rect x="5" y="5" width="2.4" height="14" rx=".6" '+PI+'/><path d="M19 6.1v11.8c0 .78-.85 1.26-1.52.86L8.9 13.7a.95.95 0 010-1.62l8.58-5.15c.67-.4 1.52.08 1.52.86z" '+PI+'/>'),
  meno30:ICO('<path d="M5.07 8.9A8 8 0 1 0 13.39 5.02" '+TR+'/><path d="M8.3 4.9L12.9 2V7.8Z" '+PI+'/>'+TRENTA),
  piu30:ICO('<path d="M18.93 8.9A8 8 0 1 1 10.61 5.02" '+TR+'/><path d="M15.7 4.9L11.1 2V7.8Z" '+PI+'/>'+TRENTA),
  pausa:c=>ICO('<rect x="6.5" y="5" width="3.6" height="14" rx="1" '+PI+'/><rect x="13.9" y="5" width="3.6" height="14" rx="1" '+PI+'/>',c),
  play:ICO('<path d="M8 5.2v13.6c0 .8.86 1.28 1.54.86l10.6-6.8a1 1 0 000-1.72L9.54 4.34C8.86 3.92 8 4.4 8 5.2z" '+PI+'/>',"i-riprendi"),
  diretta:ICO('<circle cx="12" cy="12" r="2.6" fill="var(--punto,currentColor)"/><path d="M15.96 8.04a5.6 5.6 0 010 7.92M8.04 8.04a5.6 5.6 0 000 7.92M18.29 5.02a9.4 9.4 0 010 13.96M5.71 5.02a9.4 9.4 0 000 13.96" '+TR+'/>'),
  audio:ICO('<rect x="3.5" y="10" width="2" height="4" rx="1" '+PI+'/><rect x="7.5" y="6.5" width="2" height="11" rx="1" '+PI+'/><rect x="11.5" y="3.5" width="2" height="17" rx="1" '+PI+'/><rect x="15.5" y="7.5" width="2" height="9" rx="1" '+PI+'/><rect x="19.5" y="10.5" width="2" height="3" rx="1" '+PI+'/>'),
  chiudi:ICO('<path d="M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7" '+TR+'/>'),
  riprova:ICO('<path d="M18.58 8.8A7.6 7.6 0 1 1 10.68 5.12" '+TR+'/><path d="M15.7 5L11.1 2.1V7.9Z" '+PI+'/>'),
  spunta:ICO('<path d="M4.8 12.6l4.6 4.4 9.8-10" '+TR+'/>')
};
// Nome del canale: logo (se la sua scheda l'ha già caricato), nome, LIVE; sotto, se c'è la guida, il programma in onda e la barretta.
$(".nome").insertAdjacentHTML("afterbegin",'<span id="canaleLogo" hidden><img alt=""></span><div id="canaleTesti"><div id="canaleNome"></div></div>');
$("#canaleNome").append($("#titolo"));
$("#canaleNome").insertAdjacentHTML("beforeend",'<span id="dalvivo"></span>');
$("#dalvivo").textContent=testi.live||"Live";
if(opzioni.guida)$("#canaleTesti").insertAdjacentHTML("beforeend",'<div id="inonda" hidden><span></span> <span class="tp"></span></div><div id="avanza" hidden><i></i></div>');
const X=$("#closePlayer");
X.classList.add("cmd","tondo","vela"); X.innerHTML=IC.chiudi;
if(!X.getAttribute("aria-label"))X.setAttribute("aria-label",testi.chiudi);
X.insertAdjacentHTML("beforebegin",'<button class="cmd" id="audio" aria-expanded="false" hidden>'+IC.audio+'<span><span class="k"></span> <span class="v"></span></span></button>');
$("#audio .k").textContent=testi.audio+":";
M.insertAdjacentHTML("beforeend",`<div id="audioScelte" hidden></div><div id="inpausa" hidden>${IC.pausa()}<span>${testi.fermo}</span></div><div id="riconnessione" hidden>${testi.riconnessione}</div><div id="lenta" hidden>${testi.lenta}</div><div id="basso"><div id="tempo" hidden><span id="lineaInizio"></span><div id="linea"><span id="ritardo"></span><div class="binario"><i id="rivedibile"></i><i id="visto"></i><i id="vivo"></i><i id="punto"></i></div></div><span id="lineaFine"></span></div><div class="riga"><div class="ala"><button class="cmd sx" id="ricomincia" aria-label="${testi.ricomincia}" hidden>${IC.inizio}<span>${testi.ricomincia}</span></button><button class="cmd" id="indietro30" hidden>${IC.meno30}<span>&minus;30 s</span></button></div><button class="cmd disco" id="pausa" aria-label="${testi.pausa}">${IC.pausa("i-pausa")}${IC.play}</button><div class="ala destra"><button class="cmd" id="avanti30" hidden>${IC.piu30}<span>+30 s</span></button><button class="cmd dx" id="diretta" hidden>${IC.diretta}<span>${testi.diretta}</span></button></div></div></div><div id="err"><p id="errmsg"></p><p id="errcod"></p><div><button class="cmd sec pri" id="riprova">${IC.riprova}<span>${testi.riprova}</span></button><button class="cmd sec" id="chiudi"><span>${testi.chiudi}</span></button></div></div>`);
// il logo nel lettore è quello della scheda da cui si parte, se l'ha già mostrato: stesso indirizzo, nessuna richiesta nuova
function logoCanale(c){
  const box=$("#canaleLogo"), img=box.firstChild;
  let s=null;
  try{s=document.querySelector('[data-t="canale"][data-i="'+CSS.escape(String(c.id))+'"] .ok img')}catch(e){}
  const u=s&&(s.currentSrc||s.src);
  box.hidden=!u;
  if(!u)return;
  if(img.getAttribute("src")!==u)img.src=u;
  box.style.backgroundColor=getComputedStyle(s.parentNode).backgroundColor;
}
let tocco=false;
const nascosti=()=>M.classList.contains("nasc")&&!M.classList.contains("errore");
M.addEventListener("pointerdown",()=>{tocco=nascosti()},true);
M.addEventListener("click",e=>{if(tocco&&e.isTrusted){e.stopPropagation();e.preventDefault()} tocco=false},true);
function inOnda(c){
  const p=opzioni.guida(c), ok=!!p;
  $("#inonda").hidden=$("#avanza").hidden=!ok;
  if(!ok)return;
  const i=Date.parse(p.i), f=Date.parse(p.f), r=$("#inonda");
  r.firstChild.textContent=p.i.slice(11,16)+" – "+p.f.slice(11,16); r.lastChild.textContent=p.t;   // il «·» fra i due lo disegna lo stile
  $("#avanza i").style.width=Math.max(0,Math.min(100,(Date.now()-i)/(f-i)*100)).toFixed(1)+"%";
}
function mostraBarra(forza){
  if(!forza&&(!M.classList.contains("open")||M.classList.contains("manca")))return;
  const nasc=M.classList.contains("nasc");
  M.classList.remove("nasc"); clearTimeout(tb);
  if(nasc&&window.aggiornaTempo)aggiornaTempo();
  tb=setTimeout(()=>M.classList.add("nasc"),3000);
}
["mousemove","pointermove","pointerdown","click"].forEach(t=>M.addEventListener(t,()=>mostraBarra()));
// Le frecce di Muflone inviano già mousemove e consumano il primo OK. Anche senza quel ponte,
// un tasto sulla barra nascosta deve solo mostrarla. Indietro usa invece closePlayer.click().
document.addEventListener("keydown",e=>{
  if(e.defaultPrevented||!M.classList.contains("open")||!/^(Enter|ArrowUp|ArrowDown|ArrowLeft|ArrowRight| )$/.test(e.key))return;
  if(nascosti())e.preventDefault();
  mostraBarra();
});
const CONFIG_HLS={backBufferLength:90,maxBufferLength:30,maxMaxBufferLength:30,maxBufferSize:30*1000*1000,startLevel:0,
  xhrSetup:(x,u)=>x.addEventListener("progress",()=>{if(x.status>199&&x.status<300&&!/\.m3u8/.test(x.responseURL||u))dato=Date.now()})};

const V=$("#video");
hls=null;
let tok=0, tm=[], rai=null, nrai=0;
// Il ponte può rispondere nella stessa finestra dopo una ricarica, anche a orologio fermo.
const documentoRai=crypto.getRandomValues(new Uint32Array(3)).join("-");
// cosa si sa del canale aperto (si azzera a ogni apertura, cambio e chiusura): avviato = ha mostrato la prima immagine,
// ricon = sta riconnettendosi, lunga = la pausa è durata 30 s
let avviato=false, ricon=false, lunga=false, trc=[], tp=0, vg=0;
// riconnessione: finiti = passati i 15 s dei tentativi, provv = istante del video da cui l'immagine va di nuovo (provvisorio finché non passano 10 s);
// vigilato e fermi = ultimo istante visto dal controllo di ogni secondo e quanti secondi di fila è uguale
let finiti=false, provv=null, vigilato=null, fermi=0;
// daHls = il canale suona con hls.js (Rai, o nativo non riuscito): i tentativi usano lo stesso lettore; traccia = audio scelto dallo spettatore
let daHls=false, traccia="";
// ultimi pezzi ricevuti: qualsiasi, e di video
let dato=0, pezzo=0;
// voluta = ultima cosa vista sul video è una pausa data da qualcuno (non un errore né la fine): gli errori durante la pausa non sono cadute
let voluta=false;
const entro=(f,ms)=>tm.push(setTimeout(f,ms));
// ferma il flusso (lo fa anche ogni tentativo di riconnessione)
function fermaFlusso(){
  tok++; tm.forEach(clearTimeout); tm=[]; rai=null;
  V.onerror=V.onplaying=null;
  if(hls){hls.destroy();hls=null}
  V.pause(); V.removeAttribute("src"); V.load();
  if(window.__mufloneLastVideo===V)window.__mufloneLastVideo=null;
  vigilato=ultimo=null; fermi=0;
  aggiornaAudio();
}
// ferma tutto del canale aperto: flusso, riconnessione, pausa
function ferma(){
  fermaFlusso();
  avviato=ricon=lunga=finiti=daHls=voluta=false; provv=null; traccia="";
  fineTentativi(); clearTimeout(tp); clearInterval(vg);
  $("#riconnessione").hidden=$("#diretta").hidden=$("#lenta").hidden=true; aggiornaPausa();
  clearInterval(tt); senzaTempo();
}
// V01 manca l'indirizzo o hls.js non parte, V02 8 s senza pezzi o errore del video, V03 indirizzo Rai non ottenuto,
// V04 indirizzo Sky non ottenuto, V05 partito ma caduto e tre riconnessioni riuscite a vuoto
function fallito(k,cod){
  if(k!==tok||ricon)return;   // durante la riconnessione il fallimento di un tentativo non si mostra
  ferma(); console.warn("lettore",cur.id,cod);
  $("#errmsg").textContent=cod==="V05"?testi.caduta(cur.nome):testi.errore(cur.nome,cod);
  $("#errcod").textContent=cod==="V05"?testi.tentativi:"";
  M.classList.add("errore"); $("#riprova").focus();
}
function riproduci(c){
  if(!M.classList.contains("open"))pos=scrollY;
  ferma(); cur=c;
  M.className="open"; document.body.classList.add("pl"); document.documentElement.classList.add("pl"); mostraBarra(true);
  $("#titolo").textContent=c.nome; logoCanale(c);
  if(opzioni.guida){inOnda(c); clearInterval(ti); ti=setInterval(()=>inOnda(c),60000)}
  tt=setInterval(()=>{if(!M.classList.contains("nasc")||M.classList.contains("inpausa"))aggiornaTempo()},1000);   // la linea si ridisegna solo se si vede, o in pausa per «In diretta»
  if(opzioni.preferiti)aggiornaStella();
  apriFlusso(c);
}
// chiede il flusso del canale e aspetta la prima immagine
function apriFlusso(c){
  const k=tok;
  V.onplaying=()=>{if(k===tok){V.onplaying=null;ricon?ripreso(k):partito(k)}};   // solo la prima partenza, non dopo ogni scatto
  if(c.sky)return chiediSky(c,k);
  if(!c.url)return fallito(k,"V01");
  if(c.rai)return chiediRai(c,k);
  aspettaDati(k);
  if(c.soloHls||SEMPRE_HLS.includes(c.id)||MS.test(c.url))return suHls(c.url,k);
  suona(c.url,k);
}
// V02 dopo 8 s senza pezzi (40 in tutto), «Linea lenta…» dopo 10 s senza immagine
function aspettaDati(k){
  const t0=Date.now(); dato=0;
  (function giro(){
    const ora=Date.now(), n=ora-t0;
    if(ora-(dato||t0)>=8e3||n>=4e4)return fallito(k,"V02");
    if(testi.caricamento)$("#lenta").textContent=n<1e4?testi.caricamento:testi.lenta;
    $("#lenta").hidden=ricon||(!testi.caricamento&&n<1e4);
    entro(giro,500);
  })();
}
// canale normale: prima il lettore nativo, se non sa leggere il flusso o non avanza si riprova una volta con hls.js
function suona(url,k){
  if(daHls)return suHls(url,k);   // una riapertura resta sul lettore che suonava: il nativo potrebbe non leggerlo
  let usato=false;
  const conHls=()=>{if(usato||k!==tok)return;usato=true;V.removeAttribute("src");V.load();suHls(url,k)};
  V.onerror=conHls;
  entro(conHls,6000);
  V.src=url; V.play().catch(()=>{});
}
// Sky: l'indirizzo ha un gettone di 5 minuti: lo si chiede all'API pubblica di Sky a ogni apertura e si suona come un canale normale
function chiediSky(c,k){
  fetch("https://video.sky.it/api/v1/getLivestream?id="+encodeURIComponent(c.sky)+"&isMobile=false",{signal:scade(15000)})
    .then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{
      if(k!==tok)return;
      if(!(j&&typeof j.streaming_url==="string"&&j.streaming_url))throw 0;
      aspettaDati(k); suona(j.streaming_url,k);
    }).catch(()=>fallito(k,"V04"));
}
// il video è partito: si fermano i controlli di tempo dell'apertura
function partito(k){
  tm.forEach(clearTimeout); tm=[]; $("#lenta").hidden=true;
  avviato=true; V.onerror=()=>erroreVideo(k); vigila(); aggiornaPausa(); aggiornaTempo();
}
// pausa: «In pausa» resta sullo schermo finché dura, chiunque l'abbia data (anche il tasto Play/Pausa di Muflone, che ferma il video);
// dopo 30 s compare «In diretta» e resta fino a che non si usa, si cambia canale o si chiude. Non è una pausa mentre il canale
// si apre, si cambia o si riconnette, né alla fine di un video.
function aggiornaPausa(){
  const p=avviato&&(!ricon||provv!==null)&&V.paused&&!V.ended&&!V.error;
  if(p===M.classList.contains("inpausa"))return;
  M.classList.toggle("inpausa",p); $("#inpausa").hidden=!p;
  $("#pausa").setAttribute("aria-label",p?testi.riprendi:testi.pausa);
  clearTimeout(tp);
  if(ricon){
    if(p)sospendiTentativi();
    else riprendiTentativi();
  }
  if(p)tp=setTimeout(()=>{lunga=true; $("#diretta").hidden=false},30000);
}
["play","pause","playing","ended"].forEach(t=>V.addEventListener(t,aggiornaPausa));
V.addEventListener("play",()=>voluta=false);
V.addEventListener("pause",()=>voluta=M.classList.contains("inpausa"));
// Un canale dal vivo che smette di rispondere congela l'immagine senza errore. Dopo la prima immagine, ogni secondo si guarda se il
// video non in pausa avanza; fermo per 6 s è una caduta, come un errore del video o di hls.js.
function vigila(){
  clearInterval(vg);
  vg=setInterval(()=>{
    const t=V.currentTime, prima=vigilato;
    vigilato=t;
    // uno spostamento nel tempo non è una caduta, fino a 15 s
    if(opzioni.controllaDiretta&&V.ended){voluta=false; cade(tok); return}
    if(V.paused||V.ended||prima===null||V.seeking&&Date.now()-salto<15000){fermi=0; return}
    if(t!==prima){fermi=0; if(ricon)provvisorio(t); return}
    if(++fermi>=6&&(Date.now()-pezzo>3000||opzioni.controllaDiretta&&fermi>=12)){fermi=0; cade(tok)}
  },1000);
}
function erroreVideo(k){
  if(k!==tok)return;
  if(opzioni.recuperaHls)daHls=true; // anche dopo la prima immagine, riapri con hls.js
  guasto(k);
}
const guasto=k=>avviato?cade(k):fallito(k,"V02");
// caduta: «Riconnessione…» e il flusso riaperto da capo a 0, 5 e 10 s (per Rai un indirizzo nuovo ogni volta: il gettone scade).
// Una riapertura riuscita non basta: si conferma solo se il video avanza di 10 s senza fermarsi (un canale bloccato a monte rimette
// in onda per pochi secondi i pezzi che ha). Dopo 15 s, o appena si ferma di nuovo, senza conferma: pannello V05; in ogni caso entro 35 s.
// Una pausa voluta non è una caduta, nemmeno se hls.js dà errore mentre si è in pausa.
function cade(k){
  if(k!==tok||!avviato||voluta)return;
  if(ricon){
    provv=null;
    if(finiti)nonRisponde(); else $("#riconnessione").hidden=false;
    return;
  }
  ricon=true; finiti=false; provv=null; aggiornaPausa();
  $("#riconnessione").hidden=false;
  trc=[0,5000,10000].map(ms=>({resto:ms,azione:()=>{
    if(provv===null&&!(ms&&dato&&Date.now()-dato<8000)){fermaFlusso(); apriFlusso(cur)}
  }}));
  trc.push({resto:15000,azione:()=>{finiti=true; if(provv===null)nonRisponde()}},{resto:35000,azione:nonRisponde});
  riprendiTentativi();
}
// Durante i 10 s di conferma si può mettere in pausa. Anche il limite di 35 s conta solo il tempo fuori pausa.
function sospendiTentativi(){
  for(const t of trc){
    clearTimeout(t.id);
    t.resto=Math.max(0,t.scadenza-Date.now());
  }
}
function riprendiTentativi(){
  for(const t of trc){
    t.scadenza=Date.now()+t.resto;
    t.id=setTimeout(()=>{trc.splice(trc.indexOf(t),1); t.azione()},t.resto);
  }
}
function fineTentativi(){
  trc.forEach(t=>clearTimeout(t.id)); trc=[];
}
const nonRisponde=()=>{ricon=false; fallito(tok,"V05")};
// l'immagine va di nuovo: «Riconnessione…» se ne va, la riuscita si conferma dopo 10 s di video
function provvisorio(t){
  if(provv===null){provv=t; $("#riconnessione").hidden=true}
  else if(t-provv>=10){fineTentativi(); ricon=false; provv=null; aggiornaPausa()}
}
// un tentativo ha dato di nuovo l'immagine
function ripreso(k){
  tm.forEach(clearTimeout); tm=[]; V.onerror=()=>erroreVideo(k);
  provvisorio(V.currentTime);
  if(opzioni.controllaDiretta)aggiornaPausa();
}
function suHls(url,k){
  daHls=true;
  const pronto=()=>{
    if(k!==tok)return;
    if(!Hls.isSupported())return fallito(k,"V01");
    hls=new Hls(CONFIG_HLS);
    hls.on(Hls.Events.FRAG_LOADED,(e,d)=>{dato=Date.now(); if(d.frag.type=="main")pezzo=dato});
    let rete=false, media=false;
    hls.on(Hls.Events.ERROR,(e,d)=>{
      if(k!==tok||!d.fatal)return;
      if(opzioni.recuperaHls&&!avviato){
        if(!rete&&d.type===Hls.ErrorTypes.NETWORK_ERROR){rete=true; hls.startLoad(); return}
        if(!media&&d.type===Hls.ErrorTypes.MEDIA_ERROR){media=true; hls.recoverMediaError(); return}
      }
      guasto(k);
    });
    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED,riapplicaAudio);
    hls.on(Hls.Events.AUDIO_TRACK_SWITCHED,aggiornaAudio);
    V.onerror=()=>guasto(k);
    hls.attachMedia(V); hls.loadSource(url);
    V.play().catch(()=>{});
  };
  carica("hls.min.js").then(ok=>{
    if(k!==tok)return;
    if(!ok)return fallito(k,"V01");
    if(opzioni.archivio&&MS.test(url))return carica("archivio.js").then(pronto);
    pronto();
  });
}
V.onprogress=()=>{if(!hls)dato=pezzo=Date.now()};
// tracce audio: se il flusso ne offre più d'una (Rai: Italiano, Lingua Originale, Audiodescrizione) «Audio: …» apre la scelta
const scelteAudio=on=>{$("#audioScelte").hidden=!on; $("#audio").setAttribute("aria-expanded",on)};
function aggiornaAudio(){
  const t=hls?hls.audioTracks:[], vari=t.length>1;
  $("#audio").hidden=!vari;
  if(!vari)return void scelteAudio(false);
  const i=hls.audioTrack>=0?hls.audioTrack:Math.max(0,t.findIndex(a=>a.default));
  $("#audio .v").textContent=t[i].name;
  const elenco=$("#audioScelte"); elenco.innerHTML='<div class="capo"></div>'; elenco.firstChild.textContent=testi.audio;
  t.forEach((a,n)=>{
    const b=document.createElement("button"); b.className="cmd voce"; b.dataset.a=n;
    b.setAttribute("aria-pressed",n===i); b.innerHTML=n===i?IC.spunta:'<span class="posto"></span>';
    b.appendChild(document.createTextNode(a.name)); elenco.appendChild(b);   // il nome viene dal flusso: solo come testo
  });
}
// dopo una riconnessione l'istanza di hls.js riparte dalla traccia predefinita: si rimette quella scelta
function riapplicaAudio(){
  const n=hls.audioTracks.findIndex(a=>a.name===traccia);
  if(n>=0&&n!==hls.audioTrack)hls.audioTrack=n;
  aggiornaAudio();
}
function scegliAudio(n){
  if(hls){hls.audioTrack=n; traccia=hls.audioTracks[n].name}
  scelteAudio(false);
}
// Rai: l'indirizzo con gettone lo chiede Muflone al momento (risposta in ilRegnoRai); poi lo legge hls.js
function chiediRai(c,k){
  if(!(window.Muflone&&Muflone.risolviRai))return fallito(k,"V03");
  rai=u=>{rai=null;if(u){aspettaDati(k);suHls(u,k)}else fallito(k,"V03")};
  rai.id=documentoRai+"-"+(++nrai);
  entro(()=>{if(rai)fallito(k,"V03")},15000);
  try{Muflone.risolviRai(rai.id,c.url)}catch(e){fallito(k,"V03")}
}
window.ilRegnoRai=(id,u)=>{if(rai&&rai.id===String(id))rai(u)};

// ---------- tempo (V5): indietro e avanti nel programma in onda (misure e trappole in prova-tempo.md) ----------
// Solo con 60 s di spazio vero. Il nativo della chiavetta ignora gli spostamenti: La7, SuperTennis, Radio Italia e Mediaset
// suonano con hls.js. Inizio = primo pezzo + 3 pezzi (seekable parte da 0 e vicino all'inizio hls.js torna in diretta); ritardo da
// liveSyncPosition; ora da PROGRAM-DATE-TIME o, senza (SuperTennis), da adesso. Mai prima dell'inizio del programma che si guarda.
const SEMPRE_HLS=["la7","supertennis","radioitaliatv"], MS=/\.mediaset\.net\/live\//;
let tt=0, salto=0, tempo=null, ultimo=null;   // tempo = capi della linea, mentre i comandi ci sono; ultimo = dove si guardava prima di un salto
V.addEventListener("timeupdate",()=>{if(!V.seeking)ultimo=V.currentTime});
// Un salto che non viene dalla pagina (i tasti ±10 s di Muflone scrivono currentTime) non esce dal programma che si guardava
V.addEventListener("seeking",()=>{
  salto=Date.now(); fermi=0;
  const w=avviato&&!ricon&&ultimo!==null&&finestra(), rif=w&&w.ora(ultimo)+1000;   // +1 s: dopo un salto al limite l'ora cade un soffio prima
  if(w&&V.currentTime<limiti(w,rif).da-0.5)vaiA(-Infinity,0,rif);
});
function finestra(){
  const l=hls&&hls.levels&&hls.levels[hls.currentLevel>=0?hls.currentLevel:0], d=l&&l.details;
  if(!d||!d.live||!d.fragments.length)return null;
  const f=d.fragments.slice(d.vero-d.startSN||0), da=f[0].start, a=f[f.length-1].start+f[f.length-1].duration, g=f[0].programDateTime||0;
  return {f,da,a,min:da+3*d.targetduration,vivo:hls.liveSyncPosition||a-3*d.targetduration,
    ora:p=>g?g+(p-da)*1000:Date.now()-(a-p)*1000, pos:ms=>g?da+(ms-g)/1000:a-(Date.now()-ms)/1000};
}
function limiti(w,ora=w.ora(V.currentTime)){
  const p=opzioni.guida&&opzioni.guida(cur,ora);
  return {p,da:p?Math.max(w.min,w.pos(Date.parse(p.i))):w.min};
}
function vaiA(t,a,rif){
  const w=finestra(); if(!w)return;
  const da=limiti(w,rif).da, f=a&&w.f.find(x=>x.start+x.duration/2>t);
  t=f&&f.start>=da&&f.start<w.vivo?f.start+.1:Math.min(w.vivo,Math.max(da,t));
  if(Math.abs(t-V.currentTime)>.5)V.currentTime=t; aggiornaTempo();
}
// --su-tempo alza «In pausa» sopra la linea quando la linea c'è
function senzaTempo(){tempo=null; M.style.removeProperty("--su-tempo"); ["#tempo","#ricomincia","#indietro30","#avanti30"].forEach(x=>$(x).hidden=true)}
const oraMin=ms=>new Date(ms).toLocaleTimeString(testi.lingua,{hour:"2-digit",minute:"2-digit",timeZone:testi.fuso});
const scrivi=(el,t)=>{if(el.textContent!==t)el.textContent=t};
const metti=(s,k,v)=>{const e=$(s).style; if(e[k]!==v)e[k]=v};
function aggiornaTempo(){
  const w=avviato&&!ricon&&finestra();
  if(!w||w.vivo-w.min<60){if(tempo){senzaTempo(); if(!lunga)$("#diretta").hidden=true} return}
  const l=limiti(w), t=V.currentTime, dietro=Math.max(0,w.vivo-t), indietro=dietro>=15, ora=w.ora(t), adesso=Date.now();
  // senza guida la linea va dal punto più vecchio alla diretta
  const i=l.p?Date.parse(l.p.i):w.ora(w.min), f=l.p?Date.parse(l.p.f):adesso;
  if(!tempo){mostraBarra(); M.style.setProperty("--su-tempo","64px")}   // arrivano con l'immagine: si vedono 3 s anche dopo un'apertura lenta
  tempo={i,f,w};
  const x=ms=>Math.max(0,Math.min(1,(ms-i)/(f-i||1))), pc=v=>(v*100).toFixed(1)+"%", r=x(Math.max(i,w.ora(w.min))), v=x(adesso), q=x(ora);
  scrivi($("#lineaInizio"),l.p?l.p.i.slice(11,16):oraMin(i)); scrivi($("#lineaFine"),l.p?l.p.f.slice(11,16):oraMin(f));
  metti("#rivedibile","left",pc(r)); metti("#rivedibile","width",pc(v-r));
  metti("#visto","left",pc(r)); metti("#visto","width",pc(Math.max(0,q-r)));
  metti("#vivo","left",pc(v)); metti("#punto","left",pc(q));
  const rit=$("#ritardo");
  scrivi(rit,indietro?testi.ritardo(`${oraMin(ora)} \u2212${dietro>=60?Math.floor(dietro/60)+" min":Math.round(dietro)+" s"}`):testi.vivo);
  rit.classList.toggle("vivo",!indietro);
  $("#tempo").hidden=$("#indietro30").hidden=false;
  // la scritta segue il pomello ma non esce dalla linea
  const L=$("#linea").clientWidth, m=rit.offsetWidth/2;
  metti("#ritardo","left",Math.max(m,Math.min(L-m,q*L)).toFixed(1)+"px");
  $("#ricomincia").hidden=!(l.p&&w.pos(i)>=w.min);
  $("#avanti30").hidden=$("#diretta").hidden=!indietro;
}
$("#linea").addEventListener("click",e=>{
  if(!tempo)return;
  const r=$("#linea").getBoundingClientRect();
  vaiA(tempo.w.pos(tempo.i+(e.clientX-r.left)/r.width*(tempo.f-tempo.i)));
});

// comandi del lettore (la X, «Chiudi» e «Riprova» li gestisce la pagina, che li ha già prima di questo file)
document.addEventListener("click",e=>{
  const b=e.target.closest("button"); if(!b)return;
  if(b.dataset.a)return scegliAudio(+b.dataset.a);
  switch(b.id){
    // «In diretta»: sui canali col tempo (V5) ci si sposta al vivo; sugli altri si riapre da capo, come Riprova
    case "diretta": if(tempo){vaiA(Infinity); if(V.paused)V.play().catch(()=>{}); return} return riproduci(cur);
    case "ricomincia": return vaiA(-Infinity);
    case "indietro30": return vaiA(V.currentTime-30,1);
    case "avanti30": return vaiA(V.currentTime+30,1);
    case "pausa": if(avviato)V.paused?V.play().catch(()=>{}):V.pause(); return;
    case "audio": return scelteAudio($("#audioScelte").hidden);
  }
});

// ---------- preferiti: la stella nella fila dei comandi ----------
// Vuota o piena (rossa) secondo il canale aperto; un tocco mette o toglie il canale da «ilregno.preferiti» e per 2 s dice cosa è successo.
// Dietro al lettore non si ridisegna nulla (fermerebbe hls.js): il gruppo «Preferiti» in cima si ridisegna alla chiusura.
(()=>{
  if(!opzioni.preferiti)return;
  const st=document.createElement("button"), pa=document.createElement("div");
  st.id="stella"; st.className="cmd tondo"; pa.id="avvisoPref"; pa.hidden=true;
  pa.style.cssText="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);display:flex;align-items:center;height:44px;padding:0 20px;border-radius:22px;background:rgba(14,7,11,.8);font-size:15px;line-height:20px;font-weight:500;white-space:nowrap;pointer-events:none";
  st.innerHTML='<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.47 5.29 5.8.7-4.28 3.97 1.12 5.73L12 16.43l-5.11 2.86 1.12-5.73L3.73 9.59l5.8-.7z" stroke-width="2" stroke-linejoin="round"/></svg>';
  $("#diretta").parentNode.insertBefore(st,$("#diretta")); M.appendChild(pa);
  const st2=document.createElement("style");
  st2.textContent="#modal.errore #stella,#modal.errore #avvisoPref{display:none}";
  document.head.appendChild(st2);
  let tpa=0, sporco=false;
  const piena=()=>!!cur&&jx("ilregno.preferiti",[]).includes(cur.id);
  window.aggiornaStella=()=>{
    const p=piena(), v=st.firstElementChild;
    v.style.fill=p?"#ff3048":"none"; v.style.stroke=p?"#ff3048":"currentColor";   // currentColor: inchiostro quando la stella è scelta (avorio)
    st.setAttribute("aria-label",p?"Togli dai preferiti":"Aggiungi ai preferiti"); st.setAttribute("aria-pressed",p);
  };
  st.addEventListener("click",()=>{
    if(!cur)return;
    const l=jx("ilregno.preferiti",[]), p=l.includes(cur.id);
    const j=JSON.stringify(p?l.filter(x=>x!==cur.id):[...l,cur.id]);
    mem.set("ilregno.preferiti",j);
    const ok=mem.get("ilregno.preferiti")===j;   // mem.set tace sugli errori: si conferma solo ciò che si rilegge
    if(ok)sporco=true;
    aggiornaStella();
    pa.textContent=ok?p?"Tolto dai preferiti":"Aggiunto ai preferiti":"Non riesco a salvarlo"; pa.hidden=false;
    clearTimeout(tpa); tpa=setTimeout(()=>pa.hidden=true,2000);
  });
  const chiudi0=chiudiLettore;
  chiudiLettore=function(){
    if(sporco){sporco=false; rinvio=1}   // la casa si rifà dentro chiudiLettore, che sa tenere ferma la scheda guardata (un solo compenso dello scorrimento)
    chiudi0(); pa.hidden=true; clearTimeout(tpa);
  };
})();
Object.assign(window,{riproduci,ferma,MS,CONFIG_HLS,V,aggiornaTempo,inOnda,mostraBarra,finestra,limiti});
})();
