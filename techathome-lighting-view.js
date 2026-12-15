/* Tech@Home Lighting View v0.1.1 LAB */
(() => {
const VERSION='0.1.1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v??'').trim().toLowerCase();
const cmp=(a,b)=>a.name.localeCompare(b.name,'pt')||a.id.localeCompare(b.id);
function model(reg,states,scope){
 const labels=new Map(reg.labels.map(l=>[norm(l.name),l.label_id]));
 const illumination=labels.get('iluminação'), exterior=labels.get('exterior');
 const areas=new Map(reg.areas.map(a=>[a.area_id,a])), floors=new Map(reg.floors.map(f=>[f.floor_id,f]));
 const devices=new Map(reg.devices.map(d=>[d.id,d]));
 const seen=new Set(), rows=[];
 for(const e of reg.entities){
  const id=e.entity_id, tags=e.labels||[];
  if(!id||seen.has(id)||e.disabled_by!=null||!['light','switch'].includes(id.split('.')[0])||!illumination||!tags.includes(illumination))continue;
  const outside=!!exterior&&tags.includes(exterior);
  if(outside!==(scope==='exterior'))continue;
  seen.add(id);
  const a=areas.get(e.area_id||devices.get(e.device_id)?.area_id);
  const f=a&&floors.get(a.floor_id);
  const s=states[id];
  rows.push({id,name:e.name||s?.attributes?.friendly_name||e.original_name||id,icon:e.icon||s?.attributes?.icon||'mdi:lightbulb-outline',area:a?.area_id??null,areaName:a?.name||'Sem divisão',floor:f?.floor_id??null,floorName:f?.name||'Sem piso',state:s?.state||'unknown'});
 }
 const on=rows.filter(r=>r.state==='on').sort(cmp);
 const unavailable=rows.filter(r=>!['on','off'].includes(r.state)).length;
 const group=(list,key,name)=>{const m=new Map();for(const r of list){const id=r[key];if(!m.has(id))m.set(id,{id,name:r[name],rows:[]});m.get(id).rows.push(r);}return [...m.values()].sort((a,b)=>a.id===null?1:b.id===null?-1:a.name.localeCompare(b.name,'pt')||String(a.id).localeCompare(String(b.id)));};
 const groups=group(on,'area','areaName');
 const floorGroups=group(on,'floor','floorName').sort((a,b)=>a.id===null?1:b.id===null?-1:(floors.get(a.id)?.level??0)-(floors.get(b.id)?.level??0)||a.name.localeCompare(b.name,'pt'));
 for(const f of floorGroups)f.areas=group(f.rows,'area','areaName');
 return {rows,on,unavailable,groups,floorGroups,hasFloors:floors.size>0};
}
function targets(m,kind,id){
 return [...new Set(m.on.filter(r=>kind==='global'||kind==='entity'&&r.id===id||kind==='area'&&r.area===id||kind==='floor'&&r.floor===id).map(r=>r.id))];
}
const ico=i=>'<ha-icon icon="'+esc(i)+'"></ha-icon>';
class LightingView extends HTMLElement{
 constructor(){super();this.attachShadow({mode:'open'});this._gen=0;this._req=0;this._off=[];this._busy=false;this._actions=[];}
 static getStubConfig(){return {scope:'interior'};}
 static getConfigElement(){return document.createElement('techathome-lighting-view-editor');}
 setConfig(c){if(!['interior','exterior'].includes(c.scope))throw Error('scope: interior ou exterior');this._config={...c};this._render();}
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
  if(this._busy||this._dirty||!this._reg||!this._config)return;
  const scope=this._config.scope;
  const ids=targets(model(this._reg,this._hass.states,scope),action.kind,action.id);
  if(!ids.length)return;
  this._busy=true;this._commandError='';this._render();
  try{await this._hass.callService('homeassistant','turn_off',{entity_id:ids});}
  catch(e){this._commandError='Falha no comando. Verifica os estados antes de tentar novamente.';}
  finally{this._busy=false;this._render();}
 }
 _render(){
  if(!this._config||!this.isConnected)return;
  if(!this.shadowRoot.querySelector('ha-card')){
   this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color,#eee)}ha-card{padding:22px 18px;border-radius:24px;background:var(--techathome-room-background,rgba(28,30,34,.43));backdrop-filter:blur(20px);border:1px solid rgba(160,160,160,.19)}header{text-align:center;margin-bottom:24px}header>ha-icon{--mdc-icon-size:30px;color:#ffca76}h1{font-size:21px;font-weight:450;letter-spacing:.09em;margin:10px 0;text-transform:uppercase}strong.count{display:block;font-size:36px;font-weight:350;color:#ffca76}small{opacity:.75;font-size:12px}button{font:inherit;color:inherit;min-height:44px;background:rgba(160,160,160,.07);border:1px solid rgba(160,160,160,.2);border-radius:12px;padding:8px 12px;cursor:pointer}button:disabled{opacity:.45;cursor:default}button:focus-visible{outline:2px solid currentColor}.global{display:block;margin:16px auto 0;color:#ffca76}.heading{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:12px 0}.heading h2,.heading h3{margin:0;overflow-wrap:anywhere;font-size:13px;font-weight:550;letter-spacing:.05em}.heading button{font-size:12px;flex-shrink:0}.floor{border-top:1px solid rgba(160,160,160,.2);padding:12px 0}.area{margin:10px 0 18px}.panel{border:1px solid rgba(160,160,160,.19);border-radius:14px;padding:4px 10px;background:rgba(160,160,160,.045)}.light{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid rgba(160,160,160,.12)}.light:last-child{border:0}.light>ha-icon{color:#ffca76;flex-shrink:0}.light>span{flex:1;min-width:0;overflow-wrap:anywhere}.light button{color:#ffca76;min-width:44px}.notice{text-align:center;padding:12px;line-height:1.5}.error{color:#ff9696}</style><ha-card><div id="body"></div></ha-card>';
   this.shadowRoot.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(b&&!b.disabled){const a=this._actions[Number(b.dataset.action)];if(a)this._act(a);}});
  }
  const actions=[];const button=(kind,id,label,cls='',aria='')=>{const i=actions.push({kind,id})-1;return '<button type="button" class="'+cls+'" data-action="'+i+'" '+(aria?'aria-label="'+esc(aria)+'" ':'')+((kind!=='retry'&&(this._busy||this._dirty))?'disabled':'')+'>'+label+'</button>';};
  const scope=this._config.scope;
  let html='<header>'+ico(scope==='interior'?'mdi:lightbulb-group-outline':'mdi:outdoor-lamp')+'<h1>'+esc(this._config.title||('Iluminação '+scope))+'</h1>';
  if(!this._reg||this._dirty){html+='</header><div class="notice">'+esc(this._error||'A atualizar iluminação…')+(this._error?'<br>'+button('retry',null,'Tentar novamente'):'')+'</div>';}
  else{
   const m=model(this._reg,this._hass?.states||{},scope);
   html+='<strong class="count">'+m.on.length+'</strong><small>'+ (m.on.length===1?'Luz ligada':'Luzes ligadas')+'</small>'+(m.on.length?button('global',null,'Desligar tudo','global'):'')+'</header>';
   const panel=rows=>'<div class="panel">'+rows.map(r=>'<div class="light">'+ico(r.icon)+'<span>'+esc(r.name)+'</span>'+button('entity',r.id,ico('mdi:power'),'','Desligar '+r.name)+'</div>').join('')+'</div>';
   const area=a=>'<section class="area"><div class="heading"><h3>'+esc(a.name)+' · '+a.rows.length+'</h3>'+button('area',a.id,'Desligar divisão')+'</div>'+panel(a.rows)+'</section>';
   if(m.on.length){
    if(scope==='exterior')html+=panel(m.on);
    else if(m.hasFloors)html+=m.floorGroups.map(f=>'<section class="floor"><div class="heading"><h2>'+esc(f.name)+' · '+f.rows.length+'</h2>'+button('floor',f.id,f.id===null?'Desligar sem piso':'Desligar piso')+'</div>'+f.areas.map(area).join('')+'</section>').join('');
    else html+=m.groups.map(area).join('');
   }else html+='<div class="notice">'+(m.unavailable?'Sem iluminação ligada confirmada.':m.rows.length?'Toda a iluminação '+scope+' está desligada.':'Sem equipamentos de iluminação '+scope+' descobertos.')+'</div>';
   if(m.unavailable)html+='<div class="notice">'+m.unavailable+' equipamento(s) indisponível(is).</div>';
  }
  if(this._commandError)html+='<div class="notice error" role="alert">'+esc(this._commandError)+'</div>';
  this._actions=actions;
  const body=this.shadowRoot.querySelector('#body');if(this._last!==html){this._last=html;body.innerHTML=html;}
 }
 getCardSize(){return 6;}
}
function updateEditorConfig(config,key,value){
 if(!['scope','title'].includes(key))return config;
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
   this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color)}label{display:grid;gap:6px;margin:14px 0;font-size:14px}select,input{font:inherit;color:inherit;background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#888);border-radius:8px;padding:12px;width:100%;min-height:44px;box-sizing:border-box}small{color:var(--secondary-text-color);line-height:1.5}</style><label>Âmbito da iluminação<select id="scope"><option value="interior">Interior</option><option value="exterior">Exterior</option></select></label><label>Título personalizado<input id="title" type="text" placeholder="Iluminação interior / exterior"><small>Opcional. Deixa vazio para utilizar o título automático.</small></label><small>As luzes ligadas são descobertas automaticamente através das etiquetas Iluminação e Exterior. A vista interior agrupa por piso e divisão.</small>';
   for(const key of ['scope','title']){const el=this.shadowRoot.getElementById(key);el.addEventListener('change',()=>this._change(key,el.value));}
  }
  const scope=this.shadowRoot.getElementById('scope');scope.value=this._config.scope||'interior';
  const title=this.shadowRoot.getElementById('title');
  if(this.shadowRoot.activeElement!==title&&title.value!==(this._config.title||''))title.value=this._config.title||'';
 }
}
if(!customElements.get('techathome-lighting-view-editor'))customElements.define('techathome-lighting-view-editor',ViewEditor);
if(!customElements.get('techathome-lighting-view'))customElements.define('techathome-lighting-view',LightingView);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type==='techathome-lighting-view'))window.customCards.push({type:'techathome-lighting-view',name:'Tech@Home Lighting View',description:'LAB '+VERSION,preview:false});
console.info('TECH@HOME LIGHTING VIEW V'+VERSION);
})();