/* Tech@Home Adaptive Room View — 0.1.0 LAB
 * Independent of the production Room Card 2.2.3.
 */
(() => {
const VERSION = '0.1.0';
const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const domain = id => id.split('.')[0];
const available = s => !!s && !['unknown','unavailable'].includes(s.state);
const numeric = v => typeof v === 'number' && Number.isFinite(v);
const normalize = v => String(v??'').trim().toLocaleLowerCase('pt-PT');
function discover(reg, states, areaId) {
  const area = reg.areas.find(a=>a.area_id===areaId);
  const devices = new Map(reg.devices.map(d=>[d.id,d]));
  const labels = name => new Set(reg.labels.filter(l=>normalize(l.name)===normalize(name)).map(l=>l.label_id));
  const lightLabels=labels('Iluminação'), coverLabels=labels('Cover');
  const systems=new Map(), conflicts=new Set();
  for(const [id,s] of Object.entries(states)) {
    const a=s.attributes||{};
    if(!id.startsWith('sensor.techathome_climate_')||!available(s)||!a.system_id||a.scope!=='system:'+a.system_id||a.label_missing||!Array.isArray(a.members))continue;
    for(const member of a.conflicts||[])conflicts.add(member);
    for(const member of a.members){
      if(!systems.has(member))systems.set(member,new Map());
      systems.get(member).set(a.system_id,{name:a.system_name,icon:a.icon,order:a.order??0});
    }
  }
  const out={area,lights:[],covers:[],climates:[],temperature:[],humidity:[]};
  if(!area)return out;
  for(const e of reg.entities){
    const id=e.entity_id;
    if(!id||e.disabled_by||e.hidden_by||(e.area_id??devices.get(e.device_id)?.area_id)!==areaId)continue;
    const s=states[id], a=s?.attributes||{}, d=domain(id);
    const item={id,s,name:e.name||a.friendly_name||e.original_name||id,icon:e.icon||a.icon};
    const has=ids=>(e.labels||[]).some(l=>ids.has(l));
    if(['light','switch'].includes(d)&&has(lightLabels))out.lights.push(item);
    if(d==='cover'&&has(coverLabels))out.covers.push(item);
    if(d==='climate'&&!conflicts.has(id)&&systems.get(id)?.size===1)out.climates.push({...item,system:[...systems.get(id).values()][0]});
    if(d==='sensor'&&a.device_class==='temperature')out.temperature.push(item);
    if(d==='sensor'&&a.device_class==='humidity')out.humidity.push(item);
  }
  for(const k of ['lights','covers','climates','temperature','humidity'])out[k].sort((a,b)=>(a.system?.order??0)-(b.system?.order??0)||a.name.localeCompare(b.name,'pt')||a.id.localeCompare(b.id));
  return out;
}
const icon = i=>'<ha-icon icon="'+esc(i)+'"></ha-icon>';
const status = s=>({heating:'A aquecer',cooling:'A arrefecer',idle:'Em espera',off:'Desligado',drying:'A desumidificar',fan:'Ventilação',defrosting:'Descongelamento',preheating:'Pré-aquecimento'}[s]||'—');
const coverStatus=s=>({open:'Aberto',closed:'Fechado',opening:'A abrir',closing:'A fechar'}[s]||'—');
const button=(id,action,text,disabled=false,cls='')=>'<button class="'+esc(cls)+'" data-id="'+esc(id)+'" data-action="'+esc(action)+'" '+(disabled?'disabled':'')+'>'+text+'</button>';
function supports(s,bit){return !!((s?.attributes?.supported_features||0)&bit)}
class TechAtHomeAdaptiveRoomView extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});this._generation=0;this._pending=new Set();this._last='';}
  static getStubConfig(){return {area_id:''};}
  setConfig(c){if(!c||typeof c.area_id!=='string')throw Error('Define area_id');this._config={...c};this._render();}
  set hass(h){const changed=this._hass?.connection!==h.connection;this._hass=h;if(this.isConnected&&(changed||!this._reg&&!this._loading))this._connect();this._render();}
  connectedCallback(){if(this._hass)this._connect();}
  disconnectedCallback(){this._generation++;this._loading=false;this._reg=null;clearTimeout(this._refreshTimer);for(const off of this._off||[])off();this._off=[];}
  async _connect(){
    const gen=++this._generation;for(const off of this._off||[])off();this._off=[];this._reg=null;this._loading=true;
    const h=this._hass;
    for(const event of ['area_registry_updated','device_registry_updated','entity_registry_updated','label_registry_updated']){
      try{const off=await h.connection.subscribeEvents(()=>{clearTimeout(this._refreshTimer);this._refreshTimer=setTimeout(()=>this._refresh(gen),200);},event);
      if(gen!==this._generation){off();return;}this._off.push(off);}catch(e){if(gen!==this._generation)return;}
    }
    await this._refresh(gen);
  }
  async _refresh(gen){
    const request=(this._request||0)+1;this._request=request;
    try{
      const [areas,devices,entities,labels]=await Promise.all(['area','device','entity','label'].map(k=>this._hass.callWS({type:'config/'+k+'_registry/list'})));
      if(gen!==this._generation||request!==this._request)return;
      this._reg={areas,devices,entities,labels};this._error='';
    }catch(e){if(gen!==this._generation||request!==this._request)return;this._reg=null;this._error='Não foi possível consultar os registos do Home Assistant.';}
    this._loading=false;this._render();
  }
  _more(id){this.dispatchEvent(new CustomEvent('hass-more-info',{detail:{entityId:id},bubbles:true,composed:true}));}
  async _act(id,action){
    if(action==='retry'){this._connect();return;}
    if(!this._reg||!this._config)return;
    const m=discover(this._reg,this._hass.states,this._config.area_id);
    const item=[...m.lights,...m.covers,...m.climates,...m.temperature,...m.humidity].find(x=>x.id===id);
    if(action==='more'&&item){this._more(id);return;}
    if(this._pending.has(id))return;
    if(action==='all-off'){
      const ids=m.lights.filter(x=>available(x.s)&&x.s.state==='on').map(x=>x.id);
      if(!ids.length)return;this._pending.add(id);this._render();
      try{await this._hass.callService('homeassistant','turn_off',{entity_id:ids});this._commandError='';}
      catch(e){this._commandError='Não foi possível desligar a iluminação.';}
      finally{this._pending.delete(id);this._render();}return;
    }
    if(!item||!available(item.s))return;
    const d=domain(id),s=item.s;let service;
    if(action==='toggle'&&['light','switch'].includes(d))service=s.state==='on'?'turn_off':'turn_on';
    if(d==='cover'&&action==='open'&&supports(s,1))service='open_cover';
    if(d==='cover'&&action==='close'&&supports(s,2))service='close_cover';
    if(d==='cover'&&action==='stop'&&supports(s,8))service='stop_cover';
    if(!service)return;
    this._pending.add(id);this._render();
    try{await this._hass.callService(d,service,{entity_id:id});this._commandError='';}
    catch(e){this._commandError='Falha no comando: '+item.name;}
    finally{this._pending.delete(id);this._render();}
  }
  _render(){
    if(!this._config)return;
    let html='';
    const c=this._config;
    if(!this._reg)html='<div class="notice">'+esc(this._error||'A descobrir a divisão…')+(this._error?button('','retry','Tentar novamente'):'')+'</div>';
    else{
      const m=discover(this._reg,this._hass?.states||{},c.area_id);
      if(!m.area)html='<div class="notice">Seleciona um area_id válido.</div>';
      else{
        const metric=(items,override,ico,label)=>{
          const item=override?items.find(x=>x.id===override):items.length===1?items[0]:null;
          if(!item)return '';
          return button(item.id,'more',icon(ico)+'<strong>'+esc(available(item.s)?item.s.state+' '+(item.s.attributes?.unit_of_measurement||''):'—')+'</strong><small>'+label+'</small>',false,'metric');
        };
        const metrics=metric(m.temperature,c.temperature_entity,'mdi:thermometer','Temperatura')+metric(m.humidity,c.humidity_entity,'mdi:water-percent','Humidade');
        html='<header>'+icon(m.area.icon||'mdi:home-outline')+'<h1>'+esc(c.title||m.area.name)+'</h1></header>'+(metrics?'<div class="metrics">'+metrics+'</div>':'');
        const section=(title,ico,sub,body)=>'<section><div class="heading">'+icon(ico)+'<h2>'+title+'</h2>'+sub+'</div>'+body+'</section>';
        if(m.lights.length){
          const n=m.lights.filter(x=>x.s?.state==='on').length, u=m.lights.filter(x=>!available(x.s)).length;
          html+=section('ILUMINAÇÃO','mdi:lightbulb-outline','<small>'+n+' / '+m.lights.length+' ligadas'+(u?' · '+u+' indisp.':'')+'</small>'+button('all','all-off','Tudo OFF',!n||this._pending.has('all')),
            '<div class="grid">'+m.lights.map(x=>button(x.id,'toggle',icon(x.icon||'mdi:lightbulb-outline')+'<span>'+esc(x.name)+'</span>'+(!available(x.s)?'<small>Indisponível</small>':''),!available(x.s)||this._pending.has(x.id),'tile '+(x.s?.state==='on'?'amber':''))).join('')+'</div>');
        }
        if(m.covers.length)html+=section('ESTORES','mdi:blinds','',m.covers.map(x=>{
          const s=x.s,p=s?.attributes?.current_position,ok=available(s),busy=this._pending.has(x.id);
          const valid=ok&&numeric(p)&&p>=0&&p<=100;
          return '<div class="row"><div class="line">'+button(x.id,'more',icon(x.icon||'mdi:roller-shade')+'<span>'+esc(x.name)+'</span>',false,'name')+'<small>'+esc(ok?coverStatus(s.state):'Indisponível')+(valid?' · '+p+'%':'')+'</small></div>'+(valid?'<progress max="100" value="'+p+'"></progress>':'')+'<div class="actions">'+button(x.id,'open',icon('mdi:arrow-up'),!ok||busy||!supports(s,1))+button(x.id,'stop',icon('mdi:stop'),!ok||busy||!supports(s,8))+button(x.id,'close',icon('mdi:arrow-down'),!ok||busy||!supports(s,2))+'</div></div>';
        }).join(''));
        if(m.climates.length)html+=section('CLIMATIZAÇÃO','mdi:thermostat','',m.climates.map(x=>{
          const s=x.s,a=s?.attributes||{},act=available(s)?a.hvac_action:null;
          return '<div class="row climate '+(act==='heating'?'amber':act==='cooling'?'blue':'')+'">'+button(x.id,'more',icon(x.system.icon||'mdi:thermostat')+'<span>'+esc(x.system.name||'Climatização')+'<small>'+esc(x.name)+' · '+esc(available(s)?status(act):'Indisponível')+'</small></span><strong>'+esc(available(s)&&numeric(a.temperature)?a.temperature+'°':'—')+'</strong>'+icon('mdi:chevron-right'),false,'name')+'</div>';
        }).join(''));
        if(!m.lights.length&&!m.covers.length&&!m.climates.length)html+='<div class="notice">Sem equipamentos Tech@Home descobertos nesta área.</div>';
      }
    }
    if(this._commandError)html+='<div class="notice error" role="alert">'+esc(this._commandError)+'</div>';
    if(html===this._last)return;this._last=html;
    if(!this.shadowRoot.querySelector('ha-card')){
      this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color)}ha-card{padding:18px;border-radius:22px;background:var(--techathome-room-background,rgba(28,30,34,.72));backdrop-filter:blur(18px);color:var(--primary-text-color,#fff);border:1px solid rgba(150,150,150,.22)}header{display:flex;align-items:center;justify-content:center;gap:12px;padding:8px 0 16px}h1{font-size:23px;margin:0;text-transform:uppercase;font-weight:600;letter-spacing:.04em}section{border-top:1px solid rgba(150,150,150,.25);padding:16px 0 4px}.heading,.line,.actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.heading{margin-bottom:12px}.heading h2{flex:1;font-size:14px;letter-spacing:.04em;margin:0}small{font-size:12px;opacity:.75}.grid,.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:9px}.metrics{margin-bottom:15px}button{font:inherit;color:inherit;background:rgba(150,150,150,.09);border:1px solid rgba(150,150,150,.24);border-radius:12px;min-height:44px;padding:9px;cursor:pointer}button:disabled{opacity:.42;cursor:default}button:focus-visible{outline:2px solid currentColor}.tile,.metric{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;min-height:76px;overflow-wrap:anywhere;min-width:0}.amber{color:#ffcb6b;border-color:#c58b32;background:rgba(255,172,46,.13)}.blue{color:#65baff}.row{padding:9px 0;border-bottom:1px solid rgba(150,150,150,.15)}.line .name{flex:1}.name{display:flex;align-items:center;gap:9px;text-align:left;background:transparent;border:0;padding:4px;width:100%;min-width:0}.name span{flex:1;overflow-wrap:anywhere}.name small{display:block;margin-top:3px}.actions{justify-content:flex-end;margin-top:6px}.actions button{min-width:44px}progress{width:100%;height:8px;accent-color:#58b7ff;display:block;margin:8px 0}.notice{padding:12px;opacity:.85}.error{color:#ff8585}.climate{border-radius:10px;padding:4px 8px}ha-icon{flex-shrink:0}</style><ha-card><div id="body"></div></ha-card>';
      this.shadowRoot.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(b&&!b.disabled)this._act(b.dataset.id,b.dataset.action);});
    }
    const body=this.shadowRoot.querySelector('#body');const focused=this.shadowRoot.activeElement;const key=focused?.dataset?.id,action=focused?.dataset?.action;
    body.innerHTML=html;
    if(key!==undefined&&action){const next=[...body.querySelectorAll('button')].find(b=>b.dataset.id===key&&b.dataset.action===action&&!b.disabled);next?.focus({preventScroll:true});}
  }
  getCardSize(){return 8;}
}
if(!customElements.get('techathome-room-view'))customElements.define('techathome-room-view',TechAtHomeAdaptiveRoomView);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type==='techathome-room-view'))window.customCards.push({type:'techathome-room-view',name:'Tech@Home Adaptive Room View',description:'LAB '+VERSION,preview:false});
console.info('TECH@HOME ROOM VIEW V'+VERSION);
})();