(() => {
"use strict";
const $=s=>document.querySelector(s), root=$("#app"), modal=$("#modal"), nav=$("#nav"), config=window.JF_CONFIG||{};
const cats=["Jacke","Hose","Helm","Handschuhe","Stiefel","T-Shirt","Pullover","Parka"];
const catIcons=["🧥","👖","⛑️","🧤","🥾","👕","🧶","🧥"];
const rightsMap={add:"Kleidung hinzufügen",edit:"Größe, Zustand und Bemerkung bearbeiten",issue:"Kleidung ausgeben",return:"Kleidung zurücknehmen",retire:"Kleidung ausmustern",photos:"Fotos verwalten",export:"Excel-Export"};
const conditions=["Neu","Gut","Gebraucht","Defekt"], statuses=["Im Lager","Ausgegeben","Defekt","Ausgemustert"];
const cfgURL=String(config.supabaseUrl||"").replace(/\/$/,""), cfgKey=config.publishableKey||"";
function unsafeKey(k){if(String(k).startsWith("sb_secret_"))return true;try{return JSON.parse(atob(String(k).split(".")[1])).role==="service_role";}catch{return false;}}
const configured=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(cfgURL)&&!!cfgKey&&!unsafeKey(cfgKey);
const e=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const initials=name=>String(name).trim().split(/\s+/).slice(0,2).map(s=>s[0]||"").join("").toUpperCase();
const date=v=>v?new Date(v).toLocaleString("de-DE",{timeZone:"Europe/Berlin",dateStyle:"medium",timeStyle:"short"}):"–";
const germanDay=v=>v?new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v)):"";
const contains=(v,q)=>String(v??"").toLocaleLowerCase("de").includes(String(q??"").trim().toLocaleLowerCase("de"));
const match=(arr,q)=>arr.some(v=>contains(v,q));
const option=(v,label=v,sel=false)=>'<option value="'+e(v)+'"'+(sel?" selected":"")+'>'+e(label)+'</option>';
const btn=(a,t,cls="",id="")=>'<button type="button" class="btn '+cls+'" data-action="'+e(a)+'" data-id="'+e(id)+'">'+e(t)+'</button>';
const blank=t=>'<div class="empty">'+e(t)+'</div>';
const table=(heads,rows)=>'<div class="table-wrap"><table><thead><tr>'+heads.map(h=>'<th>'+e(h)+'</th>').join("")+'</tr></thead><tbody>'+(rows.length?rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join(""):'<tr><td colspan="'+heads.length+'" class="empty">Keine Einträge vorhanden.</td></tr>')+'</tbody></table></div>';
const state={demo:false, session:null, roster:[], people:[], accounts:[], inventory:[], assignments:[], history:[], me:null, page:"login",detail:null,origin:"inventory",query:"",category:"Alle",status:"Alle",historyActor:"Alle",historyAction:"Alle",from:"",to:"",loading:false};
let refreshPromise=null,toastTimer,photoURL=null,demoStore=null,lastActivity=Date.now(),generation=0;
function notify(msg,error=false){const t=$("#toast");t.textContent=msg;t.className="show"+(error?" err":"");clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.className="";},5500);}
function can(r){return !!state.me&&(state.me.admin||state.me.rights?.includes(r));}
function person(id){return state.people.find(p=>p.id===id);}
function item(id){return state.inventory.find(i=>i.id===id);}
function active(i){return state.assignments.find(a=>a.item_id===i.id&&!a.returned_at);}
function status(i){return i.retired?"Ausgemustert":active(i)?"Ausgegeben":i.condition==="Defekt"?"Defekt":"Im Lager";}
function holder(i){return person(active(i)?.person_id)?.name||"";}
function pill(s){return '<span class="pill '+({"Im Lager":"lager","Ausgegeben":"ausgabe","Defekt":"defekt","Ausgemustert":"alt"}[s]||"")+'">'+e(s)+'</span>';}
function ownName(){return person(state.me?.person_id)?.name||"Betreuer";}
function demoBanner(){return state.demo?'<div class="demo">Demo-Modus · fiktive Daten, keine Verbindung zu Supabase</div>':"";}
function headline(t,sub=""){return '<div class="heading"><h1>'+e(t)+'</h1>'+(sub?'<p class="muted">'+e(sub)+'</p>':"")+'</div>';}
function top(back="dashboard"){return '<div class="topbar"><button class="back" data-action="'+(back==="logout"?"logout":"back")+'" data-id="'+e(back)+'">← Zurück</button><span class="muted">'+e(ownName())+'</span></div>';}
function layout(html){root.innerHTML=demoBanner()+html;nav.innerHTML=state.me?'<div class="nav"><button data-action="go" data-id="dashboard" class="'+(state.page!=="account"?"on":"")+'"><span>▦</span>Dashboard</button><button data-action="go" data-id="account" class="'+(state.page==="account"?"on":"")+'"><span>👤</span>Konto</button></div>':"";}
function setPage(page,detail=null){state.page=page;state.detail=detail;state.query="";state.category="Alle";state.status="Alle";state.historyActor="Alle";state.historyAction="Alle";state.from="";state.to="";render();window.scrollTo(0,0);}
function openModal(title,body,form="",submit="",data=""){
 closeModal();$("#modal-content").innerHTML='<h2 id="modal-title">'+e(title)+'</h2>'+(form?'<form data-form="'+e(form)+'" data-id="'+e(data)+'">'+body+'<div class="actions">'+btn("close","Abbrechen")+'<button class="btn primary" type="submit">'+e(submit)+'</button></div></form>':body+'<div class="actions">'+btn("close","Schließen")+'</div>')+'<div id="modal-error" role="alert"></div>';modal.showModal();
}
function closeModal(){if(modal.open)modal.close();if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}}
modal.addEventListener("close",()=>{if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}});
function failModal(msg){const x=$("#modal-error");if(x)x.innerHTML='<div class="notice err">'+e(msg)+'</div>';else notify(msg,true);}

async function raw(path,opts={}){
 const headers={apikey:cfgKey,...(opts.headers||{})};
 if(opts.token)headers.Authorization="Bearer "+opts.token;
 if(opts.body!==undefined&&!(opts.body instanceof Blob)&&typeof opts.body!=="string"){headers["Content-Type"]="application/json";opts.body=JSON.stringify(opts.body);}
 const res=await fetch(cfgURL+path,{method:opts.method||"GET",headers,body:opts.body,cache:"no-store"});
 if(!res.ok){let msg;try{const j=await res.json();msg=j.message||j.error_description||j.msg||j.error||j.details;}catch{}let err=new Error(typeof msg==="string"?msg:"Anfrage fehlgeschlagen ("+res.status+")");err.status=res.status;throw err;}
 if(opts.blob)return res.blob();
 const text=await res.text();return text?JSON.parse(text):null;
}
function setSession(s){state.session={...s,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)};}
async function token(){
 if(!state.session)throw new Error("Bitte erneut anmelden.");
 if(state.session.expires_at>Math.floor(Date.now()/1000)+45)return state.session.access_token;
 if(!refreshPromise){const g=generation;refreshPromise=raw("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:state.session.refresh_token}}).then(s=>{if(g!==generation)throw new Error("Sitzung beendet");setSession(s);return s.access_token;}).finally(()=>refreshPromise=null);}
 return refreshPromise;
}
async function auth(path,opts={}){return raw(path,{...opts,token:await token()});}
async function rpc(act,payload={}){if(state.demo)return demoMutate(act,payload);return auth("/rest/v1/rpc/mutate",{method:"POST",body:{act,payload}});}
async function roster(){state.roster=state.demo?demoStore.accounts.filter(a=>a.active&&demoStore.people.find(p=>p.id===a.person_id)?.active).map(a=>({login_label:a.login_label,login_email:a.login_email})):await raw("/rest/v1/rpc/login_directory",{method:"POST",body:{}});}
async function allRows(name,order){
 const results=[];for(let off=0;;off+=500){let data=await auth("/rest/v1/"+name+"?select=*&order="+encodeURIComponent(order)+"&limit=500&offset="+off);results.push(...data);if(data.length<500)return results;}
}
async function loadData(){
 const g=generation;
 if(state.demo){
  const me=demoStore.accounts.find(a=>a.user_id===state.session.user.id);
  if(!me?.active)throw new Error("Zugang gesperrt.");
  state.me=me;state.people=demoStore.people;state.inventory=demoStore.inventory;state.assignments=demoStore.assignments;state.accounts=me.admin?demoStore.accounts:[me];state.history=demoStore.history.filter(h=>me.admin||!h.access_only);return;
 }
 const current=await auth("/rest/v1/staff_accounts?select=*&user_id=eq."+encodeURIComponent(state.session.user.id));
 if(!current.length||!current[0].active)throw new Error("Zugang gesperrt oder nicht eingerichtet.");
 const [p,i,a,h,accounts]=await Promise.all([allRows("people","name.asc,id.asc"),allRows("inventory","inventory_number.asc"),allRows("assignments","issued_at.desc,id.desc"),allRows("history","id.desc"),current[0].admin?allRows("staff_accounts","login_label.asc,user_id.asc"):Promise.resolve(current)]);
 if(g!==generation)throw new Error("Sitzung beendet");
 Object.assign(state,{me:current[0],people:p,inventory:i,assignments:a,history:h,accounts});
}
async function reload(){await loadData();render();}
async function refresh(){try{await reload();notify("Aktualisiert");}catch(err){await logout(false);notify(err.message,true);}}
async function login(email,code){
 if(state.demo){const a=demoStore.accounts.find(x=>x.login_email===email);if(!a||demoStore.codes[email]!==code)throw new Error("Anmeldung fehlgeschlagen.");state.session={user:{id:a.user_id}};}
 else {try{setSession(await raw("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password:code}}));}catch{throw new Error("Anmeldung fehlgeschlagen. Prüfe deinen Zugangscode oder versuche es später erneut.");}}
 try{await loadData();}catch(err){await logout(false);throw err;}
 lastActivity=Date.now();closeModal();setPage("dashboard");
}
async function logout(remote=true){
 const s=state.session, wasDemo=state.demo;generation++;
 Object.assign(state,{session:null,me:null,people:[],accounts:[],inventory:[],assignments:[],history:[],page:"login",query:"",detail:null});
 closeModal();render();
 if(remote&&s&&!wasDemo){try{await raw("/auth/v1/logout?scope=local",{method:"POST",token:s.access_token});}catch{}}
 try{if(wasDemo||configured){await roster();render();}}catch{state.roster=[];render();}
}
async function edge(action,payload){
 if(state.demo)return demoEdge(action,payload);
 const d=await auth("/functions/v1/admin-users",{method:"POST",body:{action,...payload}});if(d?.warning)notify(d.warning,true);return d;
}
function renderLogin(){
 layout('<header class="brand"><h1>INVENTAR<span class="accent">LISTE</span></h1><p class="muted">'+e(config.title||"Jugendfeuerwehr Neuenhagen")+'</p><span class="'+(state.roster.length?"good":"muted")+'"><span class="statusdot"></span>'+(state.loading?"Verbindung wird aufgebaut …":state.demo?"Demo bereit":configured?(state.roster.length?"verbunden":"Keine aktiven Zugänge geladen"):"Einrichtung erforderlich")+'</span></header>'+
 (!configured&&!state.demo?'<div class="notice warn">Trage zuerst deine Supabase-Projektadresse und den öffentlichen Schlüssel in config.js ein. Die Schritt-für-Schritt-Anleitung liegt im Projektpaket.</div>'+btn("demo","Demo ansehen","primary full"):'<h1>Wer bist du?</h1><div class="underline"></div><input id="q" placeholder="Name suchen …" value="'+e(state.query)+'" aria-label="Betreuer suchen"><div id="login-list" class="grid login-list"></div>'+(state.demo?'<p class="muted tiny">Demo-Code für alle Beispielkonten: Demo123456789</p>'+btn("exit-demo","Demo beenden","full"):'<p class="muted tiny">Nur für Betreuer. Zugangscodes werden durch die Administration vergeben.</p>'+btn("roster","Liste aktualisieren","full"))));
 updateLogin();
}
function updateLogin(){const el=$("#login-list");if(!el)return;const list=state.roster.filter(a=>contains(a.login_label,state.query));el.innerHTML=list.map(a=>'<button class="tile" data-action="login" data-id="'+e(a.login_email)+'"><span class="initials">'+e(initials(a.login_label))+'</span><span>'+e(a.login_label)+'</span></button>').join("")||blank("Keine Betreuer gefunden.");}
function stats(){return '<div class="stats">'+[["Aktueller Bestand",state.inventory.filter(i=>!i.retired).length,"", "Bestand"],["Im Lager",state.inventory.filter(i=>status(i)==="Im Lager").length,"good","Im Lager"],["Ausgegeben",state.inventory.filter(i=>status(i)==="Ausgegeben").length,"accent","Ausgegeben"],["Defekt",state.inventory.filter(i=>status(i)==="Defekt").length,"bad","Defekt"]].map(([n,v,c,f])=>'<button class="stat" data-action="stat" data-id="'+f+'"><small>'+n+'</small><strong class="'+c+'">'+v+'</strong></button>').join("")+'</div>';}
function renderDashboard(){
 const menus=[];if(["add","edit","issue","return","retire","photos"].some(can))menus.push(["manage","📦","Inventarverwaltung"]);
 if(state.me.admin)menus.push(["people-manage","👥","Benutzerverwaltung"],["access","🔑","Zugriffsverwaltung"]);
 menus.push(["people","👤","Benutzer"],["inventory","📋","Inventar"],["history","🕒","Historie"]);
 layout(top("logout")+headline("Hallo "+ownName()+" 👋","Was möchtest du verwalten?")+ '<div class="grid">'+menus.map(([p,ic,n])=>'<button class="tile" data-action="go" data-id="'+p+'"><span class="tile-icon">'+ic+'</span>'+n+'</button>').join("")+'</div><h2>Bestand im Überblick</h2>'+stats()+btn("refresh","↻ Aktualisieren","full"));
}
function renderInventory(){
 const manage=state.page==="manage";
 layout(top()+headline(manage?"Inventarverwaltung":"Inventar",manage?"Kleidung anlegen, ausgeben und zurücknehmen.":"Gesamtübersicht der Kleiderkammer")+stats()+
 (manage&&can("add")?btn("add","＋ Kleidungsstück hinzufügen","primary full"):"")+
 '<h2>Kategorien</h2><div class="grid">'+cats.map((c,i)=>'<button class="tile" data-action="category" data-id="'+e(c)+'"><span class="tile-icon">'+catIcons[i]+'</span>'+e(c)+'<span class="count">'+state.inventory.filter(x=>x.category===c&&!x.retired).length+' Stück</span></button>').join("")+'</div>'+
 '<h2 id="inventory-heading">Inventarliste</h2><div class="toolbar"><input id="q" class="search" value="'+e(state.query)+'" placeholder="Inventarnummer, Name, Größe …" aria-label="Inventar suchen"><select id="category" aria-label="Kategorie">'+["Alle",...cats].map(c=>option(c,c==="Alle"?"Alle Kategorien":c,state.category===c)).join("")+'</select><select id="status" aria-label="Status">'+["Alle","Bestand",...statuses].map(s=>option(s,s==="Alle"?"Alle Status":s,state.status===s)).join("")+'</select></div>'+
 '<div class="row wrap">'+btn("refresh","↻ Aktualisieren")+(can("export")?btn("export","↓ Excel-Export","primary"):"")+'</div><div id="inventory-results"></div><h2>Größenübersicht</h2><div id="sizes"></div>');
 updateInventory();
}
function currentItems(){return state.inventory.filter(i=>(state.category==="Alle"||i.category===state.category)&&(state.status==="Alle"||(state.status==="Bestand"?!i.retired:status(i)===state.status))&&match([i.inventory_number,i.category,i.size,i.condition,holder(i)],state.query));}
function sizeRows(items=state.inventory){
 const map=new Map();for(const i of items){if(i.retired)continue;const key=i.category+"|"+i.size;if(!map.has(key))map.set(key,{category:i.category,size:i.size,total:0,"Im Lager":0,"Ausgegeben":0,"Defekt":0});let r=map.get(key);r.total++;r[status(i)]++;}
 return [...map.values()].sort((a,b)=>cats.indexOf(a.category)-cats.indexOf(b.category)||a.size.localeCompare(b.size,"de",{numeric:true}));
}
function updateInventory(){const out=$("#inventory-results");if(!out)return;let list=currentItems();
 out.innerHTML='<p class="muted tiny">'+list.length+' Kleidungsstücke</p><div class="list inventory-list">'+(list.map(i=>'<button class="card card-button" data-action="item" data-id="'+e(i.id)+'"><div class="row between"><span class="card-title">'+e(i.category)+'</span><strong class="accent">'+e(i.inventory_number)+'</strong></div><p class="muted">Größe: '+e(i.size)+' · '+e(i.condition)+'</p><div class="divider"></div><div class="row between">'+pill(status(i))+'<span class="muted tiny">'+e(holder(i))+'</span></div></button>').join("")||blank("Keine Kleidungsstücke gefunden."))+'</div>';
 $("#sizes").innerHTML=table(["Kategorie","Größe","Gesamt","Lager","Ausgegeben","Defekt"],sizeRows(state.category==="Alle"?state.inventory:state.inventory.filter(i=>i.category===state.category)).map(r=>[e(r.category),e(r.size),r.total,r["Im Lager"],r.Ausgegeben,r.Defekt]));
}
function renderItem(){
 const i=item(state.detail);if(!i){setPage(state.origin||"inventory");return;}
 const a=active(i), actions=[];
 if(!i.retired){
  if(can("edit"))actions.push(btn("edit","Bearbeiten","",i.id));
  if(can("issue")&&!a&&i.condition!=="Defekt")actions.push(btn("issue","Ausgeben","primary",i.id));
  if(can("return")&&a)actions.push(btn("return","Zurücknehmen","primary",i.id));
  if(can("retire")&&!a)actions.push(btn("retire","Ausmustern","danger",i.id));
  if(can("photos"))actions.push(btn("photo","Foto verwalten","",i.id));
 }
 if(i.photo_path)actions.push(btn("show-photo","Foto ansehen","",i.id));
 layout(top(state.origin)+headline(i.category+" – "+i.inventory_number)+ '<div class="panel"><div class="row between"><span class="muted">Status</span>'+pill(status(i))+'</div><dl class="details"><dt>Größe</dt><dd>'+e(i.size)+'</dd><dt>Zustand</dt><dd>'+e(i.condition)+'</dd><dt>Ausgegeben an</dt><dd>'+e(holder(i)||"–")+'</dd>'+(a?'<dt>Ausgegeben am</dt><dd>'+e(date(a.issued_at))+'</dd>':"")+'</dl>'+(i.notes?'<div class="divider"></div><p>'+e(i.notes)+'</p>':"")+'<div class="actions">'+actions.join("")+'</div></div><h2>Verlauf</h2><div class="underline"></div>'+historyList(state.history.filter(h=>h.item_id===i.id)));
}
function renderPeople(){
 const manage=state.page==="people-manage";
 layout(top()+headline(manage?"Benutzerverwaltung":"Benutzer",manage?"Jugendfeuerwehrmitglieder und Betreuer verwalten.":"Wähle eine Person aus.")+
 (manage?btn("person-add","＋ Person hinzufügen","primary full"):"")+'<div class="toolbar"><input id="q" class="search" placeholder="Name suchen …" value="'+e(state.query)+'" aria-label="Person suchen"><select id="person-kind" aria-label="Personengruppe">'+["Alle","Mitglied","Betreuer"].map(x=>option(x,x==="Alle"?"Alle Personen":x,state.category===x)).join("")+'</select></div><div id="people-results"></div>');
 updatePeople();
}
function updatePeople(){const out=$("#people-results");if(!out)return;
 const list=state.people.filter(p=>(state.category==="Alle"||p.kind===state.category)&&contains(p.name,state.query));
 out.innerHTML='<p class="muted tiny">'+list.length+' Personen</p><div class="list">'+(list.map(p=>'<button class="card card-button" data-action="person" data-id="'+e(p.id)+'"><div class="row"><span class="initials">'+e(initials(p.name))+'</span><div class="grow"><div class="card-title">'+e(p.name)+'</div><span class="muted tiny">'+e(p.kind)+(p.active?"":" · Inaktiv")+'</span></div><strong class="accent">'+state.assignments.filter(a=>a.person_id===p.id&&!a.returned_at).length+' Stück</strong></div></button>').join("")||blank("Keine Personen gefunden."))+'</div>';
}
function renderPerson(){
 const p=person(state.detail);if(!p){setPage("people");return;}
 const assigned=state.assignments.filter(a=>a.person_id===p.id&&!a.returned_at).map(a=>({a,i:item(a.item_id)})).filter(x=>x.i);
 layout(top(state.origin)+headline(p.name,p.kind+(p.active?"":" · Inaktiv"))+'<div class="panel"><span class="muted">Ausgegebene Kleidungsstücke</span><h1 class="accent" style="margin-top:8px">'+assigned.length+' Stück</h1>'+(state.me.admin?btn("person-edit","Person bearbeiten","",p.id):"")+'</div><h2>Aktuelle Kleidung</h2>'+
 table(["Kategorie","Inventarnr.","Größe","Zustand"],assigned.map(({i})=>[e(i.category),'<button class="table-link" data-action="person-item" data-id="'+e(i.id)+'">'+e(i.inventory_number)+'</button>',e(i.size),e(i.condition)]))+'<h2>Ausgabe- und Rücknahmehistorie</h2>'+historyList(state.history.filter(h=>h.person_id===p.id&&["Ausgabe","Rücknahme"].includes(h.action))));
}
function renderAccess(){
 const unlinked=state.people.filter(p=>p.kind==="Betreuer"&&p.active&&!state.accounts.some(a=>a.person_id===p.id));
 layout(top()+headline("Zugriffsverwaltung","Persönliche Zugangscodes und individuelle Rechte.")+'<div class="notice warn tiny">Die öffentliche Namensauswahl zeigt den Login-Anzeigenamen. Ein Kürzel ist möglich. Mitgliederdaten bleiben geschützt.</div>'+
 (unlinked.length?btn("staff-new","＋ Betreuerzugang anlegen","primary full"):'<p class="muted">Neue Betreuer zuerst in der Benutzerverwaltung anlegen.</p>')+
 '<div class="list">'+(state.accounts.map(a=>'<button class="card card-button" data-action="access-edit" data-id="'+e(a.user_id)+'"><div class="row"><span class="initials">'+e(initials(a.login_label))+'</span><div class="grow"><div class="card-title">'+e(person(a.person_id)?.name||a.login_label)+'</div><span class="muted tiny">'+e(a.login_label)+' · '+(a.admin?"Administrator":a.rights?.length?"Individuelle Rechte":"Leseberechtigung")+'</span></div><span class="'+(a.active?"good":"bad")+' tiny">'+(a.active?"Aktiv":"Gesperrt")+'</span></div></button>').join("")||blank("Keine Zugänge."))+'</div>');
}
function historyList(list){
 return '<div class="list">'+(list.length?list.map(h=>'<article class="card history-card '+(h.action==="Ausgabe"?"issue":h.action==="Rücknahme"?"ret":"")+'"><div class="row between"><strong class="'+(h.action==="Ausgabe"?"accent":h.action==="Rücknahme"?"good":"")+'">'+e(h.action)+'</strong><span class="muted tiny">'+e(date(h.happened_at))+'</span></div>'+(h.inventory_number?'<p><strong>'+e(h.category)+' · '+e(h.inventory_number)+'</strong></p>':"")+(h.person_name?'<p>Person: '+e(h.person_name)+'</p>':"")+'<p class="muted tiny">Durchgeführt von: '+e(h.actor_name)+'</p>'+(h.details?'<p class="muted tiny">'+e(h.details)+'</p>':"")+'</article>').join(""):blank("Keine Aktivitäten vorhanden."))+'</div>';
}
function renderHistory(){
 const actors=[...new Set(state.history.map(h=>h.actor_name))].sort(), acts=[...new Set(state.history.map(h=>h.action))].sort();
 layout(top()+headline("Historie","Ausgaben, Rücknahmen und Änderungen nachvollziehen.")+'<div class="toolbar"><input id="q" class="search" placeholder="Name, Inventarnummer, Aktion …" value="'+e(state.query)+'" aria-label="Historie suchen"><select id="hist-actor" aria-label="Betreuer">'+option("Alle","Alle Betreuer",state.historyActor==="Alle")+actors.map(a=>option(a,a,state.historyActor===a)).join("")+'</select><select id="hist-action" aria-label="Aktion">'+option("Alle","Alle Aktionen",state.historyAction==="Alle")+acts.map(a=>option(a,a,state.historyAction===a)).join("")+'</select></div><div class="field-grid"><div><label for="hist-from">Von</label><input id="hist-from" type="date" value="'+e(state.from)+'"></div><div><label for="hist-to">Bis</label><input id="hist-to" type="date" value="'+e(state.to)+'"></div></div><div class="actions">'+btn("refresh","↻ Aktualisieren")+(can("export")?btn("export-history","↓ Historie exportieren","primary"):"")+'</div><div id="history-results"></div>');
 updateHistory();
}
function filteredHistory(){return state.history.filter(h=>(state.historyActor==="Alle"||h.actor_name===state.historyActor)&&(state.historyAction==="Alle"||h.action===state.historyAction)&&(!state.from||germanDay(h.happened_at)>=state.from)&&(!state.to||germanDay(h.happened_at)<=state.to)&&match([h.action,h.actor_name,h.inventory_number,h.category,h.person_name,h.details],state.query));}
function updateHistory(){const el=$("#history-results");if(el){const list=filteredHistory();el.innerHTML='<p class="muted tiny">'+list.length+' Aktivitäten</p>'+historyList(list);}}
function renderAccount(){layout(top()+headline("Dein Konto")+'<div class="panel"><div class="row"><span class="initials">'+e(initials(ownName()))+'</span><div class="grow"><h3>'+e(ownName())+'</h3><span class="muted">'+(state.me.admin?"Administrator":state.me.rights?.length?"Individuelle Rechte":"Nur Leseberechtigung")+'</span></div></div><div class="divider"></div><p class="muted">Deine zusätzlichen Berechtigungen</p>'+ (state.me.admin?'<p class="good">Vollzugriff</p>':(state.me.rights||[]).map(r=>'<p>✓ '+e(rightsMap[r]||r)+'</p>').join("")||'<p>Keine Schreibrechte</p>')+'</div><div class="actions">'+btn("refresh","↻ Aktualisieren")+btn("logout","Abmelden","primary")+'</div><p class="muted tiny">Aus Sicherheitsgründen erfolgt nach 15 Minuten ohne Aktivität eine Abmeldung. Zugangscode bei der Administration ändern lassen.</p>');}
function render(){
 if(!state.me){renderLogin();return;}
 if((["access","people-manage"].includes(state.page)&&!state.me.admin)||(state.page==="manage"&&!["add","edit","issue","return","retire","photos"].some(can)))state.page="dashboard";
 switch(state.page){
 case"dashboard":renderDashboard();break;case"inventory":case"manage":renderInventory();break;case"item":renderItem();break;case"people":case"people-manage":renderPeople();break;case"person":renderPerson();break;case"access":renderAccess();break;case"history":renderHistory();break;case"account":renderAccount();break;default:renderDashboard();
 }
}
function itemFields(i){
 return (i?"":'<label>Kategorie</label><select name="category" required>'+cats.map(c=>option(c)).join("")+'</select><p class="muted tiny">Inventarnummer wird automatisch vergeben (JF-1001 usw.).</p>')+
 '<label>Größe</label><input name="size" required maxlength="40" placeholder="z. B. 164, M oder 42" value="'+e(i?.size||"")+'"><label>Zustand</label><select name="condition">'+conditions.map(c=>option(c,c,(i?.condition||"Gut")===c)).join("")+'</select><label>Bemerkung (optional)</label><textarea name="notes" maxlength="500" placeholder="Keine persönlichen Zusatzdaten">'+e(i?.notes||"")+'</textarea>';
}
function codeField(){return '<label>Persönlicher Zugangscode</label><input name="code" type="password" minlength="12" maxlength="72" autocomplete="new-password" required placeholder="Mind. 12 Zeichen"><p class="muted tiny">Mindestens ein Buchstabe und eine Zahl. Sicher und persönlich weitergeben.</p>';}
function showAccessEdit(a){
 const current=a.user_id===state.me.user_id;
 openModal("Zugriff bearbeiten",'<p class="muted">'+e(person(a.person_id)?.name)+'</p><label>Öffentlicher Login-Anzeigename</label><input name="login_label" required maxlength="120" value="'+e(a.login_label)+'"><label class="check"><input name="active" type="checkbox" '+(a.active?"checked":"")+(current?" disabled":"")+'> Zugang aktiv</label><label class="check"><input name="admin" type="checkbox" '+(a.admin?"checked":"")+(current?" disabled":"")+'> Administrator · Vollzugriff</label><div class="divider"></div><p class="muted">Alle aktiven Betreuer sehen Inventar, Personen und Inventarhistorie. Weitere Rechte:</p>'+Object.entries(rightsMap).map(([v,n])=>'<label class="check"><input name="rights" type="checkbox" value="'+v+'" '+(a.rights?.includes(v)?"checked":"")+'>'+e(n)+'</label>').join("")+'<div class="divider"></div>'+btn("reset-code","Zugangscode zurücksetzen","full",a.user_id),"access-set","Speichern",a.user_id);
}
function exportData(histOnly=false){
 if(!can("export")){notify("Keine Exportberechtigung.",true);return;}
 const rows=[["Inventarnummer","Kategorie","Größe","Zustand","Status","Ausgegeben an","Ausgegeben am","Bemerkung"],...state.inventory.map(i=>[i.inventory_number,i.category,i.size,i.condition,status(i),holder(i),active(i)?date(active(i).issued_at):"",i.notes])];
 const sizes=[["Kategorie","Größe","Gesamt","Im Lager","Ausgegeben","Defekt"],...sizeRows().map(r=>[r.category,r.size,r.total,r["Im Lager"],r.Ausgegeben,r.Defekt])];
 const people=[["Name","Personengruppe","Inventarnummer","Kategorie","Größe"],...state.people.flatMap(p=>{let a=state.assignments.filter(a=>a.person_id===p.id&&!a.returned_at);return a.length?a.map(a=>{let i=item(a.item_id);return[p.name,p.kind,i?.inventory_number||"",i?.category||"",i?.size||""];}):[[p.name,p.kind,"","",""]];})];
 const h=[["Zeitpunkt","Aktion","Inventarnummer","Kategorie","Person","Betreuer","Details"],...(histOnly?filteredHistory():state.history.filter(x=>!x.access_only)).map(x=>[date(x.happened_at),x.action,x.inventory_number,x.category,x.person_name,x.actor_name,x.details])];
 const sheets=histOnly?[{name:"Historie",rows:h}]:[{name:"Inventar",rows},{name:"Größenübersicht",rows:sizes},{name:"Personen",rows:people},{name:"Historie",rows:h}];
 JFXlsx.download(sheets,"JF-"+(histOnly?"Historie":"Inventar")+"-"+germanDay(new Date())+".xlsx");notify("Excel-Datei erstellt.");
}
async function showPhoto(i){
 openModal("Foto · "+i.inventory_number,'<p class="muted" id="photo-loading">Foto wird geladen …</p>');
 try{
  let blob=state.demo?demoStore.photos[i.photo_path]:await auth("/storage/v1/object/authenticated/inventory-photos/"+i.photo_path.split("/").map(encodeURIComponent).join("/"),{blob:true});
  if(!modal.open||!$("#photo-loading"))return;photoURL=URL.createObjectURL(blob);$("#photo-loading").outerHTML='<img class="photo" alt="Foto des Kleidungsstücks" src="'+e(photoURL)+'">';
 }catch(err){failModal(err.message);}
}
async function uploadPhoto(i,file){
 if(!file||!file.size)throw new Error("Bitte Foto auswählen.");
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5242880)throw new Error("Nur JPG, PNG oder WebP mit maximal 5 MB.");
 const path=i.id+"/"+crypto.randomUUID()+"."+({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type]);
 if(state.demo)demoStore.photos[path]=file;
 else await auth("/storage/v1/object/inventory-photos/"+path.split("/").map(encodeURIComponent).join("/"),{method:"POST",headers:{"Content-Type":file.type,"x-upsert":"false","Cache-Control":"no-store"},body:file});
 await rpc("photo",{id:i.id,photo_path:path});
}

document.addEventListener("click",async ev=>{
 const b=ev.target.closest("[data-action]");if(!b)return;const a=b.dataset.action,id=b.dataset.id;
 try{
  if(a==="demo"){state.demo=true;demoStore=makeDemo();await roster();setPage("login");}
  else if(a==="exit-demo"){state.demo=false;state.roster=[];demoStore=null;setPage("login");}
  else if(a==="roster"){await roster();render();}
  else if(a==="login"){const entry=state.roster.find(x=>x.login_email===id);openModal("Zugangscode eingeben",'<p class="muted">'+e(entry?.login_label)+'</p><input class="pin" aria-label="Persönlicher Zugangscode" name="code" type="password" autocomplete="current-password" required placeholder="••••••••••••">',"login","OK",id);$("#modal-content input").focus();}
  else if(a==="close")closeModal();
  else if(a==="logout")await logout();
  else if(a==="go"||a==="back"){
   if(id==="person-return"){state.origin=state.returnPersonOrigin||"people";setPage("person",state.returnPersonId);}
   else setPage(id||"dashboard");
  }
  else if(a==="refresh")await refresh();
  else if(a==="stat"){if(!["inventory","manage"].includes(state.page))setPage("inventory");state.status=id;$("#status").value=id;updateInventory();$("#inventory-heading").scrollIntoView({block:"start"});}
  else if(a==="category"){state.category=id;$("#category").value=id;updateInventory();$("#inventory-heading").scrollIntoView({block:"start"});}
  else if(a==="item"){state.origin=state.page;setPage("item",id);}
  else if(a==="person-item"){state.returnPersonId=state.detail;state.returnPersonOrigin=state.origin;state.origin="person-return";setPage("item",id);}
  else if(a==="person"){state.origin=state.page;setPage("person",id);}
  else if(a==="add"&&can("add"))openModal("Kleidung hinzufügen",itemFields(null),"add","Speichern");
  else if(a==="edit"&&can("edit"))openModal("Kleidung bearbeiten",'<p class="muted">'+e(item(id).inventory_number)+'</p>'+itemFields(item(id)),"edit","Speichern",id);
  else if(a==="issue"&&can("issue"))openModal("Kleidung ausgeben",'<p>'+e(item(id).category+" · "+item(id).inventory_number)+'</p><label>Empfänger</label><select name="person_id" required><option value="">Bitte auswählen …</option>'+state.people.filter(p=>p.active).map(p=>option(p.id,p.name+" · "+p.kind)).join("")+'</select>',"issue","Ausgeben",id);
  else if(a==="return"&&can("return"))openModal("Kleidung zurücknehmen",'<p>'+e(item(id).inventory_number)+' von '+e(holder(item(id)))+'</p><label>Bemerkung (optional)</label><textarea name="notes" maxlength="500" placeholder="z. B. zu klein"></textarea>',"return","Rücknahme buchen",id);
  else if(a==="retire"&&can("retire"))openModal("Kleidung ausmustern",'<p>Die Inventarnummer bleibt erhalten und wird nicht erneut vergeben. Diese Aktion ist in der App nicht rückgängig zu machen.</p><label>Grund</label><textarea name="notes" required maxlength="500"></textarea>',"retire","Ausmustern",id);
  else if(a==="photo"&&can("photos"))openModal("Foto verwalten",'<p class="muted">Nur das Kleidungsstück fotografieren, keine Personen. JPG, PNG oder WebP, max. 5 MB.</p><label>Foto auswählen</label><input type="file" name="file" required accept="image/jpeg,image/png,image/webp">'+(item(id).photo_path?'<div class="actions">'+btn("photo-remove","Aktuelles Foto entfernen","danger",id)+'</div>':""),"photo","Foto speichern",id);
  else if(a==="photo-remove"&&can("photos"))openModal("Foto entfernen",'<p>Das Foto wird vom Kleidungsstück getrennt. Die Datei bleibt bis zur vorgesehenen Speicherbereinigung in Supabase erhalten.</p>',"photo-remove","Entfernen",id);
  else if(a==="show-photo")await showPhoto(item(id));
  else if(a==="person-add"&&state.me.admin)openModal("Person hinzufügen",'<label>Vor- und Nachname</label><input name="name" required maxlength="120" placeholder="Name"><label>Personengruppe</label><select name="kind">'+["Mitglied","Betreuer"].map(x=>option(x)).join("")+'</select><p class="muted tiny">Jugendmitglieder erhalten keinen eigenen Login.</p>',"person-add","Speichern");
  else if(a==="person-edit"&&state.me.admin){const p=person(id);openModal("Person bearbeiten",'<label>Name</label><input name="name" required maxlength="120" value="'+e(p.name)+'"><label class="check"><input name="active" type="checkbox" '+(p.active?"checked":"")+'> Aktiv</label><p class="muted tiny">Mitglieder mit offener Ausgabe können nicht deaktiviert werden. Betreuerzugänge vorher sperren.</p>',"person-edit","Speichern",id);}
  else if(a==="staff-new"&&state.me.admin){const list=state.people.filter(p=>p.kind==="Betreuer"&&p.active&&!state.accounts.some(a=>a.person_id===p.id));openModal("Betreuerzugang anlegen",'<label>Betreuer</label><select name="person_id" required><option value="">Bitte wählen …</option>'+list.map(p=>option(p.id,p.name)).join("")+'</select><label>Öffentlicher Login-Anzeigename</label><input name="login_label" maxlength="120" required placeholder="Name oder Kürzel">'+codeField()+'<p class="muted tiny">Neue Zugänge besitzen zunächst nur Leserechte.</p>',"staff-new","Zugang erstellen");}
  else if(a==="access-edit"&&state.me.admin)showAccessEdit(state.accounts.find(x=>x.user_id===id));
  else if(a==="reset-code"&&state.me.admin)openModal("Zugangscode zurücksetzen",'<p class="muted">'+e(person(state.accounts.find(x=>x.user_id===id)?.person_id)?.name)+'</p>'+codeField()+"<p class='muted tiny'>Ein bereits ausgestelltes Sitzungstoken kann bis zum Ablauf gültig bleiben. Bei Verdacht auf Missbrauch Zugang sperren.</p>","reset-code","Code ändern",id);
  else if(a==="export")exportData();
  else if(a==="export-history")exportData(true);
 }catch(err){notify(err.message,true);}
});
document.addEventListener("input",ev=>{
 if(ev.target.id==="q"){state.query=ev.target.value;if(state.page==="login")updateLogin();else if(["inventory","manage"].includes(state.page))updateInventory();else if(["people","people-manage"].includes(state.page))updatePeople();else if(state.page==="history")updateHistory();}
});
document.addEventListener("change",ev=>{
 const el=ev.target;
 if(el.id==="category"){state.category=el.value;updateInventory();}
 if(el.id==="status"){state.status=el.value;updateInventory();}
 if(el.id==="person-kind"){state.category=el.value;updatePeople();}
 if(el.id==="hist-actor"){state.historyActor=el.value;updateHistory();}
 if(el.id==="hist-action"){state.historyAction=el.value;updateHistory();}
 if(el.id==="hist-from"){state.from=el.value;updateHistory();}
 if(el.id==="hist-to"){state.to=el.value;updateHistory();}
 if(el.name==="person_id"&&el.closest('form[data-form="staff-new"]')){const p=person(el.value);if(p)el.form.elements.login_label.value=p.name;}
});
document.addEventListener("submit",async ev=>{
 const f=ev.target;if(!f.matches("form[data-form]"))return;ev.preventDefault();
 const kind=f.dataset.form,id=f.dataset.id,d=new FormData(f),p=Object.fromEntries(d.entries()),submit=f.querySelector("[type=submit]");
 if(submit.disabled)return;submit.disabled=true;
 try{
  let msg="Gespeichert";
  if(kind==="login"){await login(id,p.code);return;}
  if(kind==="add"){const result=await rpc("add",p);msg="Angelegt: "+result.inventory_number;}
  else if(["edit","issue","return","retire"].includes(kind)){await rpc(kind,{...p,id});msg=kind==="issue"?"Ausgabe gespeichert":kind==="return"?"Rücknahme gespeichert":"Gespeichert";}
  else if(kind==="person-add"){await rpc("person_add",p);}
  else if(kind==="person-edit"){await rpc("person_edit",{id,name:p.name,active:d.has("active")});}
  else if(kind==="staff-new"){await edge("create",p);msg="Zugang angelegt";}
  else if(kind==="access-set"){const a=state.accounts.find(x=>x.user_id===id);await rpc("access_set",{user_id:id,login_label:p.login_label,active:id===state.me.user_id?a.active:d.has("active"),admin:id===state.me.user_id?a.admin:d.has("admin"),rights:d.getAll("rights")});}
  else if(kind==="reset-code"){await edge("reset",{user_id:id,code:p.code});msg="Zugangscode geändert";}
  else if(kind==="photo"){await uploadPhoto(item(id),p.file);}
  else if(kind==="photo-remove"){await rpc("photo",{id,photo_path:null});}
  closeModal();
  try{await reload();notify(msg);}catch(err){await logout(false);notify(msg+". Aktualisierung fehlgeschlagen: "+err.message,true);}
 }catch(err){failModal(err.message);}finally{submit.disabled=false;}
});
for(const event of ["pointerdown","keydown","touchstart"])document.addEventListener(event,()=>{lastActivity=Date.now();},{passive:true});
setInterval(()=>{if(state.session&&Date.now()-lastActivity>15*60*1000){logout();notify("Aus Sicherheitsgründen abgemeldet.");}},15000);
function makeDemo(){
 const people=[{id:"p1",name:"Alex Beispiel",kind:"Betreuer",active:true},{id:"p2",name:"Sam Muster",kind:"Betreuer",active:true},{id:"p3",name:"Robin Test",kind:"Betreuer",active:true},{id:"p4",name:"Kim Beispiel",kind:"Mitglied",active:true},{id:"p5",name:"Charlie Muster",kind:"Mitglied",active:true}];
 const accounts=people.slice(0,3).map((p,i)=>({user_id:"u"+(i+1),person_id:p.id,login_label:p.name,login_email:"demo"+i+"@jf-inventar.example.com",active:true,admin:i===0,rights:i===1?["issue","return"]:[]}));
 const inventory=[{category:"Jacke",size:"164",condition:"Gut"},{category:"Jacke",size:"152",condition:"Gut"},{category:"Hose",size:"164",condition:"Neu"},{category:"Helm",size:"M",condition:"Gut"},{category:"Handschuhe",size:"8",condition:"Defekt"},{category:"Stiefel",size:"42",condition:"Gut"},{category:"T-Shirt",size:"M",condition:"Neu"},{category:"Pullover",size:"S",condition:"Gut"},{category:"Parka",size:"M",condition:"Gebraucht"}];
 const counters=Object.fromEntries(cats.map(c=>[c,0]));
 inventory.forEach((i,j)=>Object.assign(i,{id:"i"+(j+1),inventory_number:"JF-"+((cats.indexOf(i.category)+1)*1000+(++counters[i.category])),retired:false,notes:"",photo_path:null}));
 const assignments=[{id:"a1",item_id:"i1",person_id:"p4",issued_at:new Date(Date.now()-86400000*5).toISOString(),issued_by:"u2",returned_at:null,returned_by:null},{id:"a2",item_id:"i4",person_id:"p5",issued_at:new Date(Date.now()-86400000*2).toISOString(),issued_by:"u1",returned_at:null,returned_by:null}];
 const history=assignments.map((a,j)=>{let i=inventory.find(i=>i.id===a.item_id);return{id:j+1,happened_at:a.issued_at,actor_name:people.find(p=>p.id===accounts.find(x=>x.user_id===a.issued_by).person_id).name,action:"Ausgabe",item_id:i.id,inventory_number:i.inventory_number,category:i.category,person_id:a.person_id,person_name:people.find(p=>p.id===a.person_id).name,details:"Größe: "+i.size,access_only:false};}).reverse();
 return {people,accounts,inventory,assignments,history,counters,codes:Object.fromEntries(accounts.map(a=>[a.login_email,"Demo123456789"])),photos:{}};
}
function demoLog(action,i,p,details="",access=false){demoStore.history.unshift({id:Date.now(),happened_at:new Date().toISOString(),actor_name:ownName(),actor_id:state.me.user_id,action,item_id:i?.id,inventory_number:i?.inventory_number,category:i?.category,person_id:p?.id,person_name:p?.name,details,access_only:access});}
async function demoMutate(act,p){
 const adminActions=["person_add","person_edit","access_set","staff_link","code_reset"];
 if(adminActions.includes(act)&&!state.me.admin)throw new Error("Nur Administratoren.");
 if(!adminActions.includes(act)&&!can(act==="photo"?"photos":act))throw new Error("Keine Berechtigung.");
 let i=item(p.id),a=i?active(i):null;
 if(act==="add"){const idx=++demoStore.counters[p.category];if(idx>999)throw new Error("Nummernkreis voll");i={id:crypto.randomUUID(),inventory_number:"JF-"+((cats.indexOf(p.category)+1)*1000+idx),category:p.category,size:p.size,condition:p.condition,notes:p.notes,retired:false,photo_path:null};demoStore.inventory.push(i);demoLog("Angelegt",i,null,"Größe: "+i.size);return{id:i.id,inventory_number:i.inventory_number};}
 if(act==="person_add"){const newPerson={id:crypto.randomUUID(),name:p.name,kind:p.kind,active:true};demoStore.people.push(newPerson);demoLog("Person angelegt",null,newPerson);return{};}
 if(act==="person_edit"){let x=person(p.id);if(!p.active&&demoStore.assignments.some(a=>a.person_id===x.id&&!a.returned_at))throw new Error("Zuerst Kleidung zurücknehmen.");if(!p.active&&demoStore.accounts.some(a=>a.person_id===x.id&&a.active))throw new Error("Zugang zuerst sperren.");Object.assign(x,{name:p.name,active:p.active});demoLog("Person geändert",null,x);return{};}
 if(act==="access_set"){let x=demoStore.accounts.find(a=>a.user_id===p.user_id);if(x.user_id===state.me.user_id&&(!p.admin||!p.active))throw new Error("Eigenen Adminzugang nicht sperren.");Object.assign(x,{login_label:p.login_label,active:p.active,admin:p.admin,rights:p.rights});demoLog("Zugriff geändert",null,person(x.person_id),"Berechtigungen aktualisiert",true);return{};}
 if(!i||i.retired)throw new Error("Artikel nicht verfügbar.");
 if(act==="edit"){const notes="Größe: "+i.size+" → "+p.size+"; Zustand: "+i.condition+" → "+p.condition;Object.assign(i,{size:p.size,condition:p.condition,notes:p.notes});demoLog("Bearbeitet",i,person(a?.person_id),notes);}
 if(act==="issue"){if(a||i.condition==="Defekt"||!person(p.person_id)?.active)throw new Error("Ausgabe nicht möglich.");demoStore.assignments.unshift({id:crypto.randomUUID(),item_id:i.id,person_id:p.person_id,issued_at:new Date().toISOString(),issued_by:state.me.user_id,returned_at:null,returned_by:null});demoLog("Ausgabe",i,person(p.person_id),"Größe: "+i.size);}
 if(act==="return"){if(!a)throw new Error("Keine offene Ausgabe.");a.returned_at=new Date().toISOString();a.returned_by=state.me.user_id;a.return_note=p.notes;demoLog("Rücknahme",i,person(a.person_id),p.notes);}
 if(act==="retire"){if(a)throw new Error("Zuerst zurücknehmen.");i.retired=true;demoLog("Ausmusterung",i,null,p.notes);}
 if(act==="photo"){i.photo_path=p.photo_path;demoLog(p.photo_path?"Foto gespeichert":"Foto entfernt",i,null);}
 return{};
}
async function demoEdge(act,p){
 if(!state.me.admin)throw new Error("Nur Administratoren.");
 if(p.code.length<12||!/[a-zA-Z]/.test(p.code)||!/[0-9]/.test(p.code))throw new Error("Code: mindestens 12 Zeichen, Buchstaben und Zahlen.");
 if(act==="create"){let x=person(p.person_id);if(!x||demoStore.accounts.some(a=>a.person_id===x.id))throw new Error("Betreuer bereits verknüpft.");let id=crypto.randomUUID(),email=id+"@jf-inventar.example.com";demoStore.accounts.push({user_id:id,person_id:x.id,login_label:p.login_label,login_email:email,active:true,admin:false,rights:[]});demoStore.codes[email]=p.code;demoLog("Zugang angelegt",null,x,"Nur Leserechte",true);}
 if(act==="reset"){let a=demoStore.accounts.find(a=>a.user_id===p.user_id);demoStore.codes[a.login_email]=p.code;demoLog("Zugangscode zurückgesetzt",null,person(a.person_id),"Kein Code gespeichert",true);}
 return {ok:true};
}
// BEGINN GEMEINSAMES APP-PASSWORT MIT SPERRE

let entryMode = configured ? "checking" : "setup";
let entryCode = null;
let entryRecoveryCode = null;
let entryMessage = "";

const entryRecoveryEmail = "admin-start@jf-inventar.example.com";
const entryOldRoster = roster;
const entryOldRenderLogin = renderLogin;
const entryOldLogout = logout;
const entryOldLogin = login;
const entryOldRenderAccount = renderAccount;

function clearEntry(mode="checking"){
  entryCode=null;
  entryRecoveryCode=null;
  entryMode=mode;
  entryMessage="";
  state.roster=[];
}

async function entryState(){
  const s=await raw("/rest/v1/rpc/app_gate_state",{
    method:"POST",body:{}
  });

  if(typeof s?.configured!=="boolean" ||
     typeof s?.locked!=="boolean")
    throw new Error("App-Passwort-Status konnte nicht geprüft werden.");

  return s;
}

async function entryOpen(code){
  const g=generation;

  const r=await raw("/rest/v1/rpc/app_gate_open",{
    method:"POST",
    body:{p_code:code}
  });

  if(g!==generation)throw new Error("Sitzung beendet.");

  if(!r?.ok||!Array.isArray(r.roster)){
    clearEntry(r?.locked?"blocked":"challenge");
    entryMessage=r?.message||"Anmeldung fehlgeschlagen.";
    return false;
  }

  entryCode=code;
  state.roster=r.roster;
  entryMode="open";
  entryMessage="";
  lastActivity=Date.now();
  return true;
}

roster=async function(){
  if(state.demo||!configured)return entryOldRoster();

  const g=generation;
  const gate=await entryState();

  if(g!==generation)return;

  if(!gate.configured){
    clearEntry("setup");
    return entryOldRoster();
  }

  if(gate.locked){
    clearEntry("blocked");
    return;
  }

  if(!entryCode){
    clearEntry("challenge");
    return;
  }

  await entryOpen(entryCode);
};

function entryHeader(){
  return '<header class="brand"><h1>INVENTAR<span class="accent">LISTE</span></h1><p class="muted">'+
    e(config.title||"Jugendfeuerwehr Neuenhagen")+'</p></header>';
}

function entryForm(kind,title,label,field,action){
  return headline(title)+
    '<div class="panel"><div style="text-align:center;font-size:2.5rem;margin:0 0 15px">🔒</div>'+
    '<form data-form="'+kind+'"><label for="entry-code">'+label+'</label>'+
    '<input id="entry-code" name="'+field+'" type="password" maxlength="72" autocomplete="off" required placeholder="Passwort eingeben">'+
    '<div id="entry-error" role="alert">'+
    (entryMessage?'<p class="bad">'+e(entryMessage)+'</p>':"")+
    '</div><div class="actions"><button type="submit" class="btn primary full">'+action+'</button></div></form>'+
    (kind!=="entry-login"?
      '<div class="actions">'+btn("entry-cancel","Abbrechen","full")+'</div>':"")+
    '</div>';
}

renderLogin=function(){
  if(state.demo||!configured||
     entryMode==="setup"||entryMode==="open"){
    entryOldRenderLogin();
    return;
  }

  let body;

  if(entryMode==="checking"){
    body=headline("Anmelden")+
      '<div class="panel"><p class="muted">Verbindung wird aufgebaut …</p>'+
      btn("entry-retry","Erneut versuchen","full")+'</div>';

  }else if(entryMode==="blocked"){
    body=headline("Anmeldung gesperrt")+
      '<div class="panel"><div style="text-align:center;font-size:2.5rem;margin:0 0 15px">🔒</div>'+
      '<p class="bad">Zu viele falsche Passworteingaben.</p>'+
      '<p>Nur der Hauptadministrator kann die Anmeldung mit beiden Passwörtern wieder freigeben.</p>'+
      (entryMessage?'<p class="bad">'+e(entryMessage)+'</p>':"")+
      btn("entry-recover","Anmeldung entsperren","primary full")+
      '<div class="actions">'+btn("entry-retry","Status aktualisieren","full")+'</div></div>';

  }else if(entryMode==="recovery-code"){
    body=entryForm(
      "entry-recovery-code",
      "Anmeldung entsperren",
      "Gemeinsames App-Passwort",
      "entry_code",
      "Weiter"
    );

  }else if(entryMode==="recovery-personal"){
    body=entryForm(
      "entry-recovery-personal",
      "Hauptadmin bestätigen",
      "Persönliches Passwort",
      "personal_code",
      "Entsperren"
    );

  }else{
    body=entryForm(
      "entry-login",
      "Anmelden",
      "App-Passwort",
      "entry_code",
      "Anmelden"
    );
  }

  layout(entryHeader()+body);
};

logout=async function(...args){
  if(!state.demo&&configured)clearEntry();
  return entryOldLogout(...args);
};

login=async function(email,code){
  if(!state.demo&&configured){
    const gate=await entryState();

    if(gate.locked){
      clearEntry("blocked");
      closeModal();
      render();
      throw new Error("Anmeldung gesperrt.");
    }

    if(gate.configured&&entryMode!=="open"){
      clearEntry("challenge");
      closeModal();
      render();
      throw new Error("Bitte zuerst das gemeinsame App-Passwort eingeben.");
    }
  }

  await entryOldLogin(email,code);

  if(state.me&&!state.demo)entryCode=null;
};

renderAccount=function(){
  entryOldRenderAccount();

  if(state.me?.admin&&configured&&!state.demo){
    root.querySelector(".actions")?.insertAdjacentHTML(
      "afterbegin",
      btn("entry-set","App-Passwort ändern","primary")
    );
  }
};

async function entryUnlock(personalCode){
  if(!entryRecoveryCode)
    throw new Error("Bitte zuerst das App-Passwort eingeben.");

  const g=generation;
  let fresh=null,success=false;

  try{
    fresh=await raw("/auth/v1/token?grant_type=password",{
      method:"POST",
      body:{
        email:entryRecoveryEmail,
        password:personalCode
      }
    });

    if(!fresh?.access_token||g!==generation)
      throw new Error("Anmeldung fehlgeschlagen.");

    await raw("/rest/v1/rpc/app_gate_unlock",{
      method:"POST",
      token:fresh.access_token,
      body:{p_code:entryRecoveryCode}
    });

    success=true;

    if(g!==generation)return;

    clearEntry("challenge");
    setSession(fresh);

    await loadData();

    if(g!==generation)return;

    lastActivity=Date.now();
    closeModal();
    setPage("dashboard");

    notify("Anmeldung für alle Betreuer entsperrt.");

  }catch(err){
    if(g===generation){
      if(success){
        await logout(false);
        notify("Anmeldung entsperrt. Bitte erneut anmelden.",true);
      }else{
        clearEntry("blocked");
        entryMessage="Entsperrung fehlgeschlagen. Bitte beide Passwörter prüfen.";
        render();
      }
    }

  }finally{
    entryRecoveryCode=null;

    if(fresh?.access_token&&(!success||g!==generation)){
      try{
        await raw("/auth/v1/logout?scope=local",{
          method:"POST",
          token:fresh.access_token
        });
      }catch{}
    }
  }
}

document.addEventListener("click",async ev=>{
  const b=ev.target.closest("[data-action]");
  if(!b)return;

  const a=b.dataset.action;

  if(a==="entry-retry"){
    ev.preventDefault();
    ev.stopImmediatePropagation();

    try{
      await roster();
      render();
    }catch(err){
      notify("Verbindung fehlgeschlagen: "+err.message,true);
    }

  }else if(a==="entry-recover"){
    ev.preventDefault();
    ev.stopImmediatePropagation();

    clearEntry("recovery-code");
    lastActivity=Date.now();
    render();

  }else if(a==="entry-cancel"){
    ev.preventDefault();
    ev.stopImmediatePropagation();

    clearEntry("blocked");
    render();

  }else if(a==="entry-set"&&state.me?.admin){
    ev.preventDefault();
    ev.stopImmediatePropagation();

    openModal(
      "Gemeinsames App-Passwort",
      '<p class="muted">Dieses Passwort schützt die Namensauswahl aller Betreuer. Persönliche Zugangscodes bleiben unverändert.</p>'+
      '<label>Neues App-Passwort</label><input name="entry_new" type="password" minlength="6" maxlength="32" autocomplete="new-password" required>'+
      '<label>App-Passwort wiederholen</label><input name="entry_confirm" type="password" minlength="6" maxlength="32" autocomplete="new-password" required>'+
      '<p class="muted tiny">Mindestens 6 Zeichen. Teile das neue Passwort ausschließlich mit den Betreuern.</p>',
      "entry-set",
      "Speichern"
    );
  }
},true);

document.addEventListener("submit",async ev=>{
  const f=ev.target;
  const kind=f.dataset?.form;

  if(![
    "entry-login",
    "entry-set",
    "entry-recovery-code",
    "entry-recovery-personal"
  ].includes(kind))return;

  ev.preventDefault();
  ev.stopImmediatePropagation();

  const submit=f.querySelector("[type=submit]");
  if(!submit||submit.disabled)return;

  const d=Object.fromEntries(new FormData(f).entries());
  const g=generation;

  submit.disabled=true;

  try{
    if(kind==="entry-login"){
      await entryOpen(d.entry_code);
      if(g===generation)render();

    }else if(kind==="entry-recovery-code"){
      entryRecoveryCode=d.entry_code;
      entryMode="recovery-personal";
      entryMessage="";
      lastActivity=Date.now();
      render();

    }else if(kind==="entry-recovery-personal"){
      await entryUnlock(d.personal_code);

    }else{
      if(!state.me?.admin)
        throw new Error("Nur Administratoren.");

      if(d.entry_new!==d.entry_confirm)
        throw new Error("Die App-Passwörter stimmen nicht überein.");

      if(d.entry_new.length<6||
         d.entry_new.length>32||
         new TextEncoder().encode(d.entry_new).length>72||
         d.entry_new!==d.entry_new.trim())
        throw new Error("6–32 Zeichen ohne Leerzeichen am Rand verwenden.");

      await auth("/rest/v1/rpc/app_gate_set",{
        method:"POST",
        body:{p_code:d.entry_new}
      });

      if(g!==generation)return;

      clearEntry("challenge");
      closeModal();
      notify("App-Passwort gespeichert.");
    }

  }catch(err){
    if(g===generation){
      if(kind==="entry-set"){
        failModal(err.message);
      }else{
        clearEntry(kind==="entry-login"?"checking":"blocked");
        entryMessage=err.message;
        render();
        notify(err.message,true);
      }
    }

  }finally{
    submit.disabled=false;
  }
},true);

setInterval(()=>{
  if(!state.demo&&configured&&!state.session&&!state.me&&
     ["open","recovery-code","recovery-personal"].includes(entryMode)&&
     Date.now()-lastActivity>5*60*1000){

    clearEntry(entryMode==="open"?"challenge":"blocked");
    closeModal();
    render();
  }
},15000);

// ENDE GEMEINSAMES APP-PASSWORT MIT SPERRE
 (async function init(){render();if(configured){state.loading=true;render();try{await roster();}catch(err){notify("Verbindung fehlgeschlagen: "+err.message,true);}finally{state.loading=false;render();}}})();

// Rechte-/Sperrstatus auch bei geöffneten Formularen prüfen, ohne die Datenliste ständig neu zu laden.
let accessCheckBusy=false;
async function checkAccess(){
 if(!state.session||state.demo||accessCheckBusy)return;
 const g=generation;accessCheckBusy=true;
 try{
  const current=await auth("/rest/v1/staff_accounts?select=*&user_id=eq."+encodeURIComponent(state.session.user.id));
  if(g!==generation)return;
  if(!current.length||!current[0].active)throw new Error("Zugang gesperrt.");
  if(JSON.stringify(current[0])!==JSON.stringify(state.me)){closeModal();await reload();notify("Berechtigungen aktualisiert.");}
 }catch(err){if(g===generation){await logout(false);notify("Sitzung beendet: "+err.message,true);}}
 finally{accessCheckBusy=false;}
}
setInterval(checkAccess,60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)checkAccess();});
 
// Selbstständiger Passwortwechsel im eigenen Konto
const oldRenderAccount = renderAccount;
renderAccount = function () {
  oldRenderAccount();
  root.querySelector(".actions")?.insertAdjacentHTML(
    "afterbegin",
    btn("own-password", "Passwort ändern", "primary")
  );
};

document.addEventListener("click", ev => {
  if (!ev.target.closest('[data-action="own-password"]') || !state.me) return;
  openModal(
    "Passwort ändern",
    '<label>Bisheriger Zugangscode</label>' +
    '<input type="password" name="old_code" autocomplete="current-password" required>' +
    '<label>Neuer Zugangscode</label>' +
    '<input type="password" name="new_code" autocomplete="new-password" minlength="12" maxlength="72" required>' +
    '<label>Neuen Zugangscode wiederholen</label>' +
    '<input type="password" name="confirm_code" autocomplete="new-password" minlength="12" maxlength="72" required>' +
    '<p class="muted tiny">Mindestens 12 Zeichen, darunter Buchstaben und Zahlen.</p>',
    "own-password", "Passwort ändern"
  );
});

document.addEventListener("submit", async ev => {
  const f = ev.target;
  if (!f.matches('form[data-form="own-password"]')) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();

  const submit = f.querySelector('[type="submit"]');
  if (submit.disabled || !state.me) return;
  const d = Object.fromEntries(new FormData(f).entries());

  if (d.new_code !== d.confirm_code) {
    failModal("Die neuen Zugangscodes stimmen nicht überein.");
    return;
  }
  if (d.new_code === d.old_code) {
    failModal("Bitte einen anderen Zugangscode wählen.");
    return;
  }
  if (d.new_code.length < 12 ||
      new TextEncoder().encode(d.new_code).length > 72 ||
      !/[a-zA-Z]/.test(d.new_code) ||
      !/[0-9]/.test(d.new_code)) {
    failModal("Mindestens 12 Zeichen mit Buchstaben und Zahlen.");
    return;
  }

  submit.disabled = true;
  const g = generation;
  const account = state.me;
  let fresh = null;
  let changed = false;

  try {
    if (state.demo) {
      if (demoStore.codes[account.login_email] !== d.old_code)
        throw new Error("Bisheriger Zugangscode ist falsch.");
      demoStore.codes[account.login_email] = d.new_code;
      changed = true;
    } else {
      try {
        fresh = await raw("/auth/v1/token?grant_type=password", {
          method: "POST",
          body: {
            email: account.login_email,
            password: d.old_code
          }
        });
      } catch {
        throw new Error("Bisheriger Zugangscode falsch oder Anmeldung nicht möglich.");
      }

      if (!fresh?.access_token ||
          fresh.user?.id !== account.user_id ||
          g !== generation)
        throw new Error("Sitzung ungültig. Bitte erneut anmelden.");

      await raw("/auth/v1/user", {
        method: "PUT",
        token: fresh.access_token,
        body: {password: d.new_code}
      });

      changed = true;
    }
  } catch (err) {
    failModal(err.message);
  } finally {
    if (fresh?.access_token) {
      try {
        await raw("/auth/v1/logout?scope=" +
          (changed ? "global" : "local"), {
          method: "POST",
          token: fresh.access_token
        });
      } catch {}
    }
    submit.disabled = false;
  }

  if (changed) {
    if (g === generation) await logout(false);
    notify("Passwort geändert. Bitte mit dem neuen Zugangscode anmelden.");
  }
}, true);
// BEGINN SPINDVERWALTUNG

rightsMap.lockers = "Spinde zuordnen, wechseln und freigeben";
state.lockers = [];
state.lockersError = "";

const lockerFor = pid => state.lockers.find(l => l.person_id === pid);
const lockerById = id => state.lockers.find(l => l.id === id);
const lockerSorted = list => [...list].sort((a,b) => a.label.localeCompare(b.label,"de",{numeric:true,sensitivity:"base"}));
const lockerItems = pid => pid ? state.assignments
  .filter(a => a.person_id === pid && !a.returned_at)
  .map(a => item(a.item_id)).filter(i => i && !i.retired)
  .sort((a,b) => a.inventory_number.localeCompare(b.inventory_number,"de",{numeric:true})) : [];

const lockerOldLoad = loadData;
loadData = async function(){
  const g = generation;
  await lockerOldLoad();
  try {
    let list;
    if(state.demo){
      demoStore.lockers ??= [
        {id:"l1",label:"01",person_id:"p4"},
        {id:"l2",label:"02",person_id:"p5"},
        {id:"l3",label:"03",person_id:null}
      ];
      list = demoStore.lockers;
    }else{
      list = await allRows("lockers","label.asc,id.asc");
    }
    if(g !== generation) throw new Error("Sitzung beendet");
    state.lockers = list;
    state.lockersError = "";
  }catch(err){
    if(g !== generation) throw err;
    state.lockers = [];
    state.lockersError = err.message;
  }
};

const lockerOldLogout = logout;
logout = async function(...args){
  state.lockers = [];
  state.lockersError = "";
  return lockerOldLogout(...args);
};

const lockerOldDashboard = renderDashboard;
renderDashboard = function(){
  lockerOldDashboard();
  root.querySelector(".grid")?.insertAdjacentHTML("beforeend",
    '<button class="tile" data-action="go" data-id="lockers"><span class="tile-icon">🚪</span>Spindverwaltung'+
    (state.lockersError?"":'<span class="muted tiny">'+state.lockers.filter(l=>!l.person_id).length+' frei</span>')+'</button>');
};

const lockerOldPerson = renderPerson;
renderPerson = function(){
  lockerOldPerson();
  const p = person(state.detail);
  if(!p || p.kind !== "Mitglied" || state.page !== "person") return;
  const l = lockerFor(p.id);
  let html = '<div class="panel"><div class="row between"><div><span class="muted tiny">Spind</span><h3>'+
    e(state.lockersError?"Nicht verfügbar":l?"Spind "+l.label:"Nicht zugeordnet")+'</h3></div>'+
    (l?btn("locker-open","Ansehen","",l.id):"")+'</div>';
  if(!state.lockersError && can("lockers") && p.active){
    html += '<div class="actions">'+btn("locker-person",l?"Spind wechseln":"Spind zuordnen","primary",p.id)+
      (l?btn("locker-release","Freigeben","",l.id):"")+'</div>';
  }
  root.querySelector(".heading")?.insertAdjacentHTML("afterend",html+'</div>');
};

function lockerPill(l){
  return '<span class="pill '+(l.person_id?"ausgabe":"lager")+'">'+(l.person_id?"Belegt":"Frei")+'</span>';
}

function renderLockers(){
  if(state.lockersError){
    layout(top()+headline("Spindverwaltung")+'<div class="notice err">Spinde konnten nicht geladen werden: '+e(state.lockersError)+'</div>'+btn("refresh","↻ Erneut versuchen","full"));
    return;
  }
  const total=state.lockers.length, free=state.lockers.filter(l=>!l.person_id).length;
  layout(top()+headline("Spindverwaltung")+
    '<div class="stats">'+[["Spinde gesamt",total,"Alle",""],["Belegt",total-free,"Belegt","accent"],["Frei",free,"Frei","good"]].map(([label,n,filter,color])=>
    '<button class="stat" data-action="locker-filter" data-id="'+filter+'"><small>'+label+'</small><strong class="'+color+'">'+n+'</strong></button>').join("")+'</div>'+
    (state.me.admin?btn("locker-add","＋ Spinde anlegen","primary full"):"")+
    '<div class="toolbar"><input id="locker-search" class="search" value="'+e(state.query)+'" placeholder="Spindnummer oder Name …" aria-label="Spind suchen"><select id="locker-filter" aria-label="Belegung">'+
    ["Alle","Belegt","Frei"].map(v=>option(v,v==="Alle"?"Alle Spinde":v,state.status===v)).join("")+'</select></div>'+
    '<div class="row wrap">'+btn("refresh","↻ Aktualisieren")+(can("export")?btn("locker-export","↓ Excel-Export","primary"):"")+'</div><div id="locker-results"></div>');
  updateLockers();
}

function updateLockers(){
  const out=$("#locker-results");if(!out)return;
  const list=lockerSorted(state.lockers).filter(l=>
    (state.status==="Alle"||state.status===(l.person_id?"Belegt":"Frei")) &&
    match([l.label,"Spind "+l.label,person(l.person_id)?.name],state.query));
  out.innerHTML='<div class="grid">'+(list.map(l=>
    '<button class="tile" data-action="locker-open" data-id="'+e(l.id)+'"><span class="tile-icon">🚪</span><strong>Spind '+e(l.label)+'</strong><span class="muted">'+
    e(l.person_id?(person(l.person_id)?.name||"Person nicht gefunden"):"Nicht zugeordnet")+'</span>'+lockerPill(l)+'</button>').join("")||
    blank(state.lockers.length?"Keine passenden Spinde.":"Noch keine Spinde angelegt."))+'</div>';
}

function renderLocker(){
  const l=lockerById(state.detail);
  if(!l){setPage("lockers");return;}
  const child=person(l.person_id), clothes=lockerItems(l.person_id);
  const buttons=[];
  if(can("lockers")){
    if(l.person_id)buttons.push(btn("locker-release","Spind freigeben","",l.id));
    else buttons.push(btn("locker-assign","Kind zuordnen","primary",l.id));
  }
  if(state.me.admin)buttons.push(btn("locker-rename","Bezeichnung ändern","",l.id));
  layout(top("lockers")+headline("Spind "+l.label)+
    '<div class="panel"><div class="row between"><h3>'+e(child?.name||"Nicht zugeordnet")+'</h3>'+lockerPill(l)+'</div>'+
    (buttons.length?'<div class="actions">'+buttons.join("")+'</div>':"")+'</div><h2>Zugeordnete Ausstattung</h2>'+
    (l.person_id?table(["Kategorie","Inventarnr.","Größe","Zustand"],clothes.map(i=>[e(i.category),e(i.inventory_number),e(i.size),e(i.condition)]))+
    '<p class="muted tiny">'+clothes.length+' ausgegebene Kleidungsstücke</p>':blank("Dieser Spind ist frei."))+
    '<h2>Spindhistorie</h2>'+historyList(state.history.filter(h=>h.locker_id===l.id)));
}

const lockerOldRender = render;
render = function(){
  if(state.me && state.page==="lockers"){renderLockers();return;}
  if(state.me && state.page==="locker"){renderLocker();return;}
  lockerOldRender();
};

async function lockerRPC(act,payload){
  if(!state.demo)return auth("/rest/v1/rpc/locker_mutate",{method:"POST",body:{act,payload}});
  if((["add","rename"].includes(act)&&!state.me.admin)||(["assign","release"].includes(act)&&!can("lockers")))throw new Error("Keine Berechtigung.");
  const log=(action,l,p,details)=>{
    demoLog(action,null,p,details);
    demoStore.history[0].locker_id=l.id;
  };
  if(act==="add"){
    const labels=payload.labels.map(s=>s.trim());
    if(!labels.length||labels.length>200||labels.some(s=>!s||s.length>40))throw new Error("1 bis 200 gültige Spindbezeichnungen eingeben.");
    const keys=labels.map(s=>s.toLowerCase());
    if(new Set(keys).size!==keys.length||keys.some(k=>state.lockers.some(l=>l.label.toLowerCase()===k)))throw new Error("Spindbezeichnung existiert bereits.");
    for(const label of labels){
      const l={id:crypto.randomUUID(),label,person_id:null};
      demoStore.lockers.push(l);
      log("Spind angelegt",l,null,"Spind "+label);
    }
    return {count:labels.length};
  }
  const l=lockerById(payload.id);
  if(!l)throw new Error("Spind nicht gefunden.");
  if(act==="rename"){
    const label=payload.label.trim();
    if(!label||label.length>40||state.lockers.some(x=>x.id!==l.id&&x.label.toLowerCase()===label.toLowerCase()))throw new Error("Ungültige oder bereits vorhandene Bezeichnung.");
    log("Spind umbenannt",l,person(l.person_id),"Spind "+l.label+" → Spind "+label);
    l.label=label;
  }else if(act==="assign"){
    const p=person(payload.person_id), previous=lockerFor(p?.id);
    if(!p?.active||p.kind!=="Mitglied"||l.person_id)throw new Error("Aktives Kind und freier Spind erforderlich.");
    if((previous?.id||null)!==(payload.previous_id||null))throw new Error("Belegung geändert. Bitte aktualisieren.");
    if(previous){
      previous.person_id=null;
      log("Spind freigegeben (Wechsel)",previous,p,"Spind "+previous.label+" → Spind "+l.label);
    }
    l.person_id=p.id;
    log(previous?"Spind gewechselt":"Spind zugeordnet",l,p,previous?"Spind "+previous.label+" → Spind "+l.label:"Spind "+l.label);
  }else if(act==="release"){
    if(!l.person_id||l.person_id!==payload.person_id)throw new Error("Belegung geändert. Bitte aktualisieren.");
    log("Spind freigegeben",l,person(l.person_id),"Spind "+l.label);
    l.person_id=null;
  }else throw new Error("Unbekannte Aktion.");
  return {};
}

const lockerOldDemoMutate = demoMutate;
demoMutate = async function(act,p){
  if(act==="person_edit"&&!p.active&&lockerFor(p.id))throw new Error("Bitte zuerst den Spind des Mitglieds freigeben.");
  return lockerOldDemoMutate(act,p);
};

document.addEventListener("input",ev=>{
  if(ev.target.id==="locker-search"){
    state.query=ev.target.value;
    updateLockers();
  }
});

document.addEventListener("change",ev=>{
  if(ev.target.id==="locker-filter"){
    state.status=ev.target.value;
    updateLockers();
  }
});

document.addEventListener("click",ev=>{
  const b=ev.target.closest("[data-action]"), a=b?.dataset.action, id=b?.dataset.id;
  if(!a?.startsWith("locker-")||!state.me)return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  const l=lockerById(id);
  if(a==="locker-open"&&l){
    setPage("locker",id);
    return;
  }
  if(a==="locker-filter"){
    state.status=id;
    $("#locker-filter").value=id;
    updateLockers();
    return;
  }
  if(state.lockersError){
    notify("Spinddaten nicht verfügbar.",true);
    return;
  }
  if(a==="locker-add"&&state.me.admin){
    openModal("Spinde anlegen",'<label>Spindnummern / Bezeichnungen</label><textarea name="labels" required placeholder="01, 02, 03 …"></textarea><p class="muted tiny">Eine oder mehrere Nummern, durch Komma oder Zeilenumbruch getrennt. Maximal 200 je Vorgang.</p>',a,"Anlegen");
  }else if(a==="locker-rename"&&state.me.admin&&l){
    openModal("Spind umbenennen",'<label>Bezeichnung</label><input name="label" required maxlength="40" value="'+e(l.label)+'">',a,"Speichern",id);
  }else if(a==="locker-assign"&&can("lockers")&&l&&!l.person_id){
    const members=state.people.filter(p=>p.active&&p.kind==="Mitglied");
    if(!members.length){
      notify("Zuerst ein Jugendmitglied anlegen.",true);
      return;
    }
    openModal("Kind zuordnen",'<p>Spind '+e(l.label)+'</p><label>Jugendmitglied</label><select name="person_id" required><option value="">Bitte auswählen …</option>'+
      members.map(p=>option(p.id,p.name+(lockerFor(p.id)?" · bisher Spind "+lockerFor(p.id).label:""))).join("")+
      '</select><p class="muted tiny">Bei einem Spindwechsel wird der bisherige Spind automatisch frei. Alle Kleidungsstücke bleiben dem Kind zugeordnet.</p>',a,"Zuordnen",id);
  }else if(a==="locker-person"&&can("lockers")){
    const p=person(id), free=lockerSorted(state.lockers.filter(x=>!x.person_id));
    if(!p?.active||p.kind!=="Mitglied")return;
    if(!free.length){
      notify("Es ist kein freier Spind vorhanden.",true);
      return;
    }
    openModal(lockerFor(id)?"Spind wechseln":"Spind zuordnen",'<p>'+e(p.name)+'</p><label>Freier Spind</label><select name="locker_id" required><option value="">Bitte auswählen …</option>'+
      free.map(x=>option(x.id,"Spind "+x.label)).join("")+'</select><p class="muted tiny">Der bisherige Spind wird bei einem Wechsel automatisch frei. Kleidung bleibt zugeordnet.</p>',a,"Speichern",id);
  }else if(a==="locker-release"&&can("lockers")&&l?.person_id){
    openModal("Spind freigeben",'<p>Spind '+e(l.label)+' von '+e(person(l.person_id)?.name)+' freigeben?</p><p class="muted tiny">Die Kleidungsstücke bleiben der Person zugeordnet; sie werden nicht automatisch zurückgenommen.</p><input type="hidden" name="person_id" value="'+e(l.person_id)+'">',a,"Freigeben",id);
  }else if(a==="locker-export"&&can("export")){
    const rows=[["Spind","Belegung","Name","Kleidungsstücke"],...lockerSorted(state.lockers).map(x=>[x.label,x.person_id?"Belegt":"Frei",person(x.person_id)?.name||"",lockerItems(x.person_id).length])];
    const clothes=[["Spind","Name","Inventarnummer","Kategorie","Größe","Zustand"],...lockerSorted(state.lockers).flatMap(x=>lockerItems(x.person_id).map(i=>[x.label,person(x.person_id)?.name||"",i.inventory_number,i.category,i.size,i.condition]))];
    JFXlsx.download([{name:"Spindbelegung",rows},{name:"Ausstattung",rows:clothes}],"JF-Spinde-"+germanDay(new Date())+".xlsx");
    notify("Excel-Datei erstellt.");
  }
},true);

document.addEventListener("submit",async ev=>{
  const f=ev.target, kind=f.dataset?.form;
  if(!kind?.startsWith("locker-"))return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  const submit=f.querySelector("[type=submit]");
  if(submit.disabled||!state.me)return;
  const p=Object.fromEntries(new FormData(f).entries()), id=f.dataset.id, g=generation;
  submit.disabled=true;
  let msg="Gespeichert";
  try{
    if(kind==="locker-add"){
      const labels=p.labels.split(/[\r\n,;]+/).map(s=>s.trim()).filter(Boolean);
      const r=await lockerRPC("add",{labels});
      msg=r.count+" Spinde angelegt";
    }else if(kind==="locker-rename"){
      await lockerRPC("rename",{id,label:p.label});
    }else if(kind==="locker-assign"||kind==="locker-person"){
      const pid=kind==="locker-person"?id:p.person_id;
      await lockerRPC("assign",{id:kind==="locker-person"?p.locker_id:id,person_id:pid,previous_id:lockerFor(pid)?.id||null});
      msg="Spindzuordnung gespeichert";
    }else if(kind==="locker-release"){
      await lockerRPC("release",{id,person_id:p.person_id});
      msg="Spind freigegeben";
    }else throw new Error("Unbekannte Spindaktion.");
    if(g!==generation)return;
    closeModal();
    await reload();
    notify(state.lockersError?msg+". Spinddaten konnten nicht aktualisiert werden.":msg,!!state.lockersError);
  }catch(err){
    if(g===generation)failModal(err.message);
  }finally{
    submit.disabled=false;
  }
},true);

// ENDE SPINDVERWALTUNG

// BEGINN EXKLUSIVES LOESCHRECHT

const canDeletePeople = () =>
  !!(state.me?.admin && state.me?.active && state.me?.can_delete_users);

const deleteOldAccessEdit = showAccessEdit;

showAccessEdit = function(a){
  deleteOldAccessEdit(a);

  const form = $('#modal-content form[data-form="access-set"]');
  if(!form || !a)return;

  if(canDeletePeople() && a.user_id===state.me.user_id && a.admin){
    form.querySelector('input[name="admin"]')
      ?.closest("label")
      ?.insertAdjacentHTML("afterend",
        '<div class="divider"></div><p class="muted">Sonderberechtigung</p><label class="check"><input type="checkbox" checked disabled> Benutzer löschen</label><p class="muted tiny">Fest diesem Administratorkonto zugeordnet.</p>');
  }

  if(a.can_delete_users && a.user_id!==state.me.user_id){
    form.querySelector('[data-action="reset-code"]')?.remove();

    for(const field of ["active","admin"]){
      const input=form.querySelector('input[name="'+field+'"]');

      if(input?.checked){
        input.disabled=true;
        form.insertAdjacentHTML("beforeend",
          '<input type="hidden" name="'+field+'" value="on">');
      }
    }
  }
};

const deleteOldRenderPerson = renderPerson;

renderPerson = function(){
  deleteOldRenderPerson();

  const p=person(state.detail);

  if(state.page!=="person" || !p ||
     !canDeletePeople() ||
     p.id===state.me.person_id)return;

  root.querySelector(".heading")?.insertAdjacentHTML(
    "afterend",
    btn("delete-person","Benutzer löschen","danger full",p.id)
  );
};

document.addEventListener("click",ev=>{
  const b=ev.target.closest('[data-action="delete-person"]');

  if(!b)return;

  ev.preventDefault();
  ev.stopImmediatePropagation();

  if(!canDeletePeople())return;

  const p=person(b.dataset.id);

  if(!p||p.id===state.me.person_id)return;

  if(state.assignments.some(a=>a.person_id===p.id&&!a.returned_at)){
    notify("Bitte zuerst alle Kleidungsstücke zurücknehmen.",true);
    return;
  }

  if(state.lockers?.some(l=>l.person_id===p.id)){
    notify("Bitte zuerst den Spind freigeben.",true);
    return;
  }

  openModal(
    "Benutzer löschen",
    '<p><strong>'+e(p.name)+'</strong> aus der Benutzerverwaltung entfernen?</p><p class="muted">Der Benutzer verschwindet aus der Liste und ein vorhandener Zugang wird gesperrt. Die bisherigen Historieneinträge bleiben erhalten. Diese Aktion ist in der App nicht rückgängig zu machen.</p><label class="check"><input type="checkbox" name="confirm" required> Ich möchte diesen Benutzer löschen.</label>',
    "delete-person",
    "Benutzer löschen",
    p.id
  );
},true);

async function deletePersonExclusive(id){
  if(!canDeletePeople())
    throw new Error("Keine Löschberechtigung.");

  if(!state.demo)
    return auth("/rest/v1/rpc/delete_person",{
      method:"POST",
      body:{target_id:id}
    });

  const p=person(id);

  if(!p||p.id===state.me.person_id)
    throw new Error("Benutzer kann nicht gelöscht werden.");

  if(state.assignments.some(a=>a.person_id===id&&!a.returned_at))
    throw new Error("Bitte zuerst Kleidung zurücknehmen.");

  if(state.lockers?.some(l=>l.person_id===id))
    throw new Error("Bitte zuerst den Spind freigeben.");

  demoLog(
    "Benutzer gelöscht",
    null,
    p,
    "Aus Benutzerliste entfernt; Historie bleibt erhalten."
  );

  demoStore.people=demoStore.people.filter(x=>x.id!==id);
  demoStore.accounts=demoStore.accounts.filter(x=>x.person_id!==id);
}

document.addEventListener("submit",async ev=>{
  const f=ev.target;

  if(!f.matches('form[data-form="delete-person"]'))return;

  ev.preventDefault();
  ev.stopImmediatePropagation();

  const submit=f.querySelector("[type=submit]");

  if(submit.disabled||
     !canDeletePeople()||
     !new FormData(f).has("confirm"))return;

  const g=generation;

  submit.disabled=true;

  try{
    await deletePersonExclusive(f.dataset.id);

    if(g!==generation)return;

    closeModal();

    await loadData();

    if(g!==generation)return;

    setPage("people-manage");

    notify("Benutzer gelöscht. Historie bleibt erhalten.");

  }catch(err){
    if(g===generation)failModal(err.message);
  }finally{
    submit.disabled=false;
  }
},true);

const deleteOldMakeDemo=makeDemo;

makeDemo=function(){
  const d=deleteOldMakeDemo();
  const first=d.accounts.find(a=>a.admin);

  if(first)first.can_delete_users=true;

  return d;
};

// ENDE EXKLUSIVES LOESCHRECHT

})();
