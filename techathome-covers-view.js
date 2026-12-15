/* Tech@Home Covers View v0.1.1 LAB */
(() => {
const VERSION='0.1.1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v??'').trim().toLowerCase();
const cmp=(a,b)=>a.name.localeCompare(b.name,'pt')||a.id.localeCompare(b.id);
const FEATURES={open:1,close:2,stop:8};
const SERVICES={open:'open_cover',close:'close_cover',stop:'stop_cover'};
const STATE_LABEL={open:'Aberto',closed:'Fechado',opening:'A abrir',closing:'A fechar'};
function model(reg,states){
 const labels=new Set(reg.labels.filter(l=>norm(l.name)==='cover').map(l=>l.label_id));
 const areas=new Map(reg.areas.map(a=>[a.area_id,a])), floors=new Map(reg.floors.map(f=>[f.floor_id,f]));
 const devices=new Map(reg.devices.map(d=>[d.id,d]));
 const seen=new Set(),rows=[];
 for(const e of reg.entities){
  const id=e.entity_id;
  if(!id||seen.has(id)||e.disabled_by!=null||!id.startsWith('cover.')||!(e.labels||[]).some(l=>labels.has(l)))continue;
  seen.add(id);
  const a=areas.get(e.area_id||devices.get(e.device_id)?.area_id),f=a&&floors.get(a.floor_id),s=states[id],attrs=s?.attributes||{};
  const state=Object.hasOwn(STATE_LABEL,s?.state)?s.state:'unavailable';
  const p=attrs.current_position;
  rows.push({id,name:e.name||attrs.friendly_name||e.original_name||id,icon:e.icon||attrs.icon||'mdi:roller-shade',area:a?.area_id??null,areaName:a?.name||'Sem divisão',floor:f?.floor_id??null,floorName:f?.name||'Sem piso',state,features:Number.isInteger(attrs.supported_features)?attrs.supported_features:0,position:state!=='unavailable'&&typeof p==='number'&&Number.isFinite(p)&&p>=0&&p<=100?p:null});
 }
 rows.sort(cmp);
 const group=(list,key,name)=>{const m=new Map();for(const r of list){const id=r[key];if(!m.has(id))m.set(id,{id,name:r[name],rows:[]});m.get(id).rows.push(r);}return [...m.values()].sort((a,b)=>a.id===null?1:b.id===null?-1:a.name.localeCompare(b.name,'pt')||String(a.id).localeCompare(String(b.id)));};
 const groups=group(rows,'area','areaName');
 const floorGroups=group(rows,'floor','floorName').sort((a,b)=>a.id===null?1:b.id===null?-1:(floors.get(a.id)?.level??0)-(floors.get(b.id)?.level??0)||a.name.localeCompare(b.name,'pt'));
 for(const f of floorGroups)f.areas=group(f.rows,'area','areaName');
 return {rows,groups,floorGroups,hasFloors:floors.size>0};
}
function counts(rows){
 const d={open:0,closed:0,opening:0,closing:0,unavailable:0,total:rows.length};
 for(const r of rows)d[r.state]++;
 return d;
}
function eligible(r,command){
 return Object.hasOwn(FEATURES,command)&&r.state!=='unavailable'&&!!(r.features&FEATURES[command]);
}
function targets(m,kind,id,command){
 return [...new Set(m.rows.filter(r=>eligible(r,command)&&(kind==='global'||kind==='entity'&&r.id===id||kind==='area'&&r.area===id||kind==='floor'&&r.floor===id)).map(r=>r.id))];
}
const ico=i=>'<ha-icon icon="'+esc(i)+'"></ha-icon>';
class CoversView extends HTMLElement{
 constructor(){super();this.attachShadow({mode:'open'});this._gen=0;this._req=0;this._off=[];this._busy=false;this._actions=[];}
 static getStubConfig(){return {};}
 static getConfigElement(){return document.createElement('techathome-covers-view-editor');}
 setConfig(c){this._config={...c};this._render();}
 set hass(h){const changed=this._hass?.connection!==h.connection;this._hass=h;if(this.isConnected&&(changed||!this._reg&&!this._loading&&!this._error))this._connect();this._render();}
 connectedCallback(){if(this._hass)this._connect();this._render();}
 disconnectedCallback(){this._gen++;this._reg=null;this._loading=false;this._dirty=true;clearTimeout(this._timer);for(const off of this._off)off();this._off=[];}
 async _connect(){
  const gen=++this._gen;clearTimeout(this._timer);for(const off of this._off)off();this._off=[];this._reg=null;this._dirty=true;this._loading=true;this._error='';this._render();
  const h=this._hass;
  for(const key of ['area','floor','device','entity','label']){
   try{const off=await h.connection.subscribeEvents(()=>{if(gen!==this._gen)return;this._dirty=true;this._req++;this._render();clearTimeout(this._timer);this._timer=setTimeout(()=>this._refresh(gen,h),150);},key+'_registry_updated');if(gen!==this._gen){off();return;}this._off.push(off);}
   catch(e){if(gen!==this._gen)return;this._loading=false;this._error='Não foi possível acompanhar os registos.';this._render();return;}
  }
  await this._refresh(gen,h);
 }
 async _refresh(gen,h){
  const req=++this._req;
  try{const [areas,floors,devices,entities,labels]=await Promise.all(['area','floor','device','entity','label'].map(k=>h.callWS({type:'config/'+k+'_registry/list'})));
   if(gen!==this._gen||req!==this._req)return;
   if(![areas,floors,devices,entities,labels].every(Array.isArray))throw Error('invalid registry');
   this._reg={areas,floors,devices,entities,labels};this._dirty=false;this._error='';
  }catch(e){if(gen!==this._gen||req!==this._req)return;this._reg=null;this._dirty=true;this._error='Não foi possível consultar os registos.';}
  this._loading=false;this._render();
 }
 async _act(action){
  if(action.kind==='retry'){this._connect();return;}
  if(this._busy||this._dirty||!this._reg||!this._config||!Object.hasOwn(SERVICES,action.command))return;
  const ids=targets(model(this._reg,this._hass.states),action.kind,action.id,action.command);
  if(!ids.length)return;
  this._busy=true;this._commandError='';this._render();
  try{await this._hass.callService('cover',SERVICES[action.command],{entity_id:ids});}
  catch(e){this._commandError='Falha no comando. Verifica os estados antes de tentar novamente.';}
  finally{this._busy=false;this._render();}
 }
 _render(){
  if(!this._config||!this.isConnected)return;
  if(!this.shadowRoot.querySelector('ha-card')){
   this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color,#eee)}ha-card{padding:22px 18px;border-radius:24px;background:var(--techathome-room-background,rgba(28,30,34,.43));backdrop-filter:blur(20px);border:1px solid rgba(160,160,160,.19)}header{text-align:center;margin-bottom:24px}header>ha-icon{--mdc-icon-size:30px;color:#ffca76}h1{font-size:21px;font-weight:450;letter-spacing:.09em;margin:10px 0;text-transform:uppercase}strong.count{display:block;font-size:36px;font-weight:350;color:#ffca76}small{opacity:.75;font-size:12px}button{font:inherit;color:inherit;min-height:44px;background:rgba(160,160,160,.07);border:1px solid rgba(160,160,160,.2);border-radius:12px;padding:8px 12px;cursor:pointer}button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid currentColor}.global{display:block;margin:16px auto 0;color:#ffca76}.heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0}.heading h2,.heading h3{margin:0;overflow-wrap:anywhere;font-size:13px;font-weight:550;letter-spacing:.05em}.heading button{font-size:12px;flex-shrink:0}.floor{border-top:1px solid rgba(160,160,160,.2);padding:12px 0}.area{margin:10px 0 18px}.panel{border:1px solid rgba(160,160,160,.19);border-radius:14px;padding:4px 10px;background:rgba(160,160,160,.045)}.light{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(160,160,160,.12)}.light:last-child{border:0}.light>ha-icon{color:#ffca76;flex-shrink:0}.light>span{flex:1;min-width:0;overflow-wrap:anywhere}.light button{color:#ffca76;min-width:44px}.notice{text-align:center;padding:12px;line-height:1.5}.error{color:#ff9696}.count,header>ha-icon{color:#63baff!important}.global{color:#63baff;margin-top:18px}.controls{display:flex;justify-content:flex-end;gap:6px;flex-shrink:0;flex-wrap:wrap}.controls button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:44px;padding:8px;line-height:1.2}.controls ha-icon{--mdc-icon-size:20px}.global .controls{justify-content:center}.global button{padding:9px 13px}.heading{flex-wrap:wrap}.heading>div:first-child{min-width:0}.heading small{display:block;margin-top:3px}.floor>.heading h2{color:#c5b398;font-size:15px}.area{margin-bottom:20px}.cover{border:1px solid rgba(160,160,160,.19);border-radius:15px;background:rgba(160,160,160,.035);padding:11px 12px;margin:8px 0}.cover-line{display:flex;align-items:center;gap:8px;margin-bottom:8px}.cover-line>ha-icon{color:#63baff;flex-shrink:0}.cover-line>span{flex:1;min-width:0;overflow-wrap:anywhere;font-size:14px}.cover-line>small{text-align:right;max-width:45%;overflow-wrap:anywhere}progress{appearance:none;-webkit-appearance:none;display:block;width:100%;height:6px;border:0;border-radius:10px;overflow:hidden;background:rgba(160,160,160,.18);accent-color:#63baff;margin:6px 0 11px}progress::-webkit-progress-bar{background:rgba(160,160,160,.18)}progress::-webkit-progress-value{background:linear-gradient(90deg,#398ad8,#63baff)}progress::-moz-progress-bar{background:#63baff}.diagnostic{font-size:12px;opacity:.8;margin-top:6px}</style><ha-card><div id="body"></div></ha-card>';
   this.shadowRoot.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(b&&!b.disabled){const a=this._actions[Number(b.dataset.action)];if(a)this._act(a);}});
  }
  const actions=[];
  const button=(kind,id,command,label,enabled=true,aria='')=>{
   const i=actions.push({kind,id,command})-1;
   return '<button type="button" data-action="'+i+'" '+(aria?'aria-label="'+esc(aria)+'" title="'+esc(aria)+'" ':'')+(!enabled||kind!=='retry'&&(this._busy||this._dirty)?'disabled':'')+'>'+label+'</button>';
  };
  const controls=(kind,id,rows,name)=>'<div class="controls">'+[['open','mdi:arrow-up','Abrir'],['stop','mdi:stop','Parar'],['close','mdi:arrow-down','Fechar']].map(([cmd,ic,label])=>button(kind,id,cmd,ico(ic)+(kind==='global'?'<span>'+label+'</span>':''),rows.some(r=>eligible(r,cmd)),label+' '+name)).join('')+'</div>';
  const badge=rows=>{const d=counts(rows);return d.open+'/'+d.total+' abertos'+(d.opening||d.closing?' · '+(d.opening+d.closing)+' em movimento':'')+(d.unavailable?' · '+d.unavailable+' indisponíveis':'');};
  let html='<header>'+ico('mdi:blinds')+'<h1>'+esc(this._config.title||'Estores')+'</h1>';
  if(!this._reg||this._dirty){html+='</header><div class="notice">'+esc(this._error||'A atualizar estores…')+(this._error?'<br>'+button('retry',null,null,'Tentar novamente'):'')+'</div>';}
  else{
   const m=model(this._reg,this._hass?.states||{}),d=counts(m.rows);
   html+='<strong class="count">'+d.open+' / '+d.total+'</strong><small>Estores abertos</small>'+
    (d.opening||d.closing||d.unavailable?'<div class="diagnostic">'+esc(badge(m.rows))+'</div>':'')+
    (m.rows.length?'<div class="global">'+controls('global',null,m.rows,'todos os estores')+'</div>':'')+'</header>';
   const panel=r=>'<div class="cover"><div class="cover-line">'+ico(r.icon)+'<span>'+esc(r.name)+'</span><small>'+esc(STATE_LABEL[r.state]||'Indisponível')+(r.position!==null?' · '+r.position.toLocaleString('pt-PT',{maximumFractionDigits:1})+'%':'')+'</small></div>'+
    (r.position!==null?'<progress max="100" value="'+r.position+'" aria-label="Posição de '+esc(r.name)+'"></progress>':'')+
    controls('entity',r.id,[r],r.name)+'</div>';
   const area=g=>'<section class="area"><div class="heading"><div><h3>'+esc(g.name)+'</h3><small>'+esc(badge(g.rows))+'</small></div>'+controls('area',g.id,g.rows,g.name)+'</div>'+g.rows.map(panel).join('')+'</section>';
   if(!m.rows.length)html+='<div class="notice">Sem estores descobertos.</div>';
   else if(m.hasFloors)html+=m.floorGroups.map(f=>'<section class="floor"><div class="heading"><div><h2>'+esc(f.name)+'</h2><small>'+esc(badge(f.rows))+'</small></div>'+controls('floor',f.id,f.rows,f.name)+'</div>'+f.areas.map(area).join('')+'</section>').join('');
   else html+=m.groups.map(area).join('');
  }
  if(this._commandError)html+='<div class="notice error" role="alert">'+esc(this._commandError)+'</div>';
  this._actions=actions;
  const body=this.shadowRoot.querySelector('#body');if(this._last!==html){this._last=html;body.innerHTML=html;}
 }
 getCardSize(){return 6;}
}
function updateEditorConfig(config,key,value){
 if(!['title'].includes(key))return config;
 if(key==='scope'&&!['interior','exterior'].includes(value))return config;
 if((config[key]??'')===value)return config;
 const next={...config};
 if(key==='title'&&!value)delete next.title;else next[key]=value;
 return next;
}
class ViewEditor extends HTMLElement{
 constructor(){super();this.attachShadow({mode:'open'});this._config={};}
 setConfig(c){this._config={...(c||{})};this._draw();}
 set hass(h){this._hass=h;}
 connectedCallback(){this._draw();}
 _change(key,value){
  const next=updateEditorConfig(this._config,key,value);
  if(next===this._config)return;
  this._config=next;this._draw();
  this.dispatchEvent(new CustomEvent('config-changed',{detail:{config:next},bubbles:true,composed:true}));
 }
 _draw(){
  if(!this.isConnected)return;
  if(!this._built){
   this._built=true;
   this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color)}label{display:grid;gap:6px;margin:14px 0;font-size:14px}select,input{font:inherit;color:inherit;background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#888);border-radius:8px;padding:12px;width:100%;min-height:44px;box-sizing:border-box}small{color:var(--secondary-text-color);line-height:1.5}</style><label>Título personalizado<input id="title" type="text" placeholder="Estores"><small>Opcional. Deixa vazio para utilizar o título automático.</small></label><small>Todos os estores com a etiqueta Cover são descobertos automaticamente e agrupados por piso e divisão.</small>';
   for(const key of ['title']){const el=this.shadowRoot.getElementById(key);el.addEventListener('change',()=>this._change(key,el.value));}
  }
  
  const title=this.shadowRoot.getElementById('title');
  if(this.shadowRoot.activeElement!==title&&title.value!==(this._config.title||''))title.value=this._config.title||'';
 }
}
if(!customElements.get('techathome-covers-view-editor'))customElements.define('techathome-covers-view-editor',ViewEditor);
if(!customElements.get('techathome-covers-view'))customElements.define('techathome-covers-view',CoversView);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type==='techathome-covers-view'))window.customCards.push({type:'techathome-covers-view',name:'Tech@Home Covers View',description:'LAB '+VERSION,preview:false});
console.info('TECH@HOME COVERS VIEW V'+VERSION);
})();