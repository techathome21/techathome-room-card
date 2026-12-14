/* Tech@Home Adaptive Room View — 0.1.5 LAB
 * Independent of the production Room Card 2.2.3.
 */
(() => {
const VERSION = '0.1.5';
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
function ambient(m, override, unit) {
  const sensors=m.temperature;
  if(override || sensors.length===1){
    const x=override?sensors.find(x=>x.id===override):sensors[0];
    if(!x)return null;
    const raw=x.s?.state, n=Number(raw);
    return {id:x.id,value:available(x.s)&&typeof raw==='string'&&raw.trim()!==''&&Number.isFinite(n)?n:null,unit:x.s?.attributes?.unit_of_measurement||unit||''};
  }
  if(sensors.length>1)return null;
  const candidates=m.climates.filter(x=>available(x.s)&&numeric(x.s.attributes?.current_temperature));
  if(candidates.length!==1)return null;
  const x=candidates[0];
  return {id:x.id,value:x.s.attributes.current_temperature,unit:x.s.attributes.temperature_unit||unit||''};
}
function targetStep(s,direction){
  const a=s?.attributes||{};
  if(!available(s)||s.state==='off'||s.state==='heat_cool'||!supports(s,1)||!numeric(a.temperature)||!numeric(a.min_temp)||!numeric(a.max_temp)||!numeric(a.target_temp_step)||a.target_temp_step<=0||a.max_temp<a.min_temp)return null;
  const n=Number((a.temperature+direction*a.target_temp_step).toFixed(6));
  if(n<a.min_temp-1e-6||n>a.max_temp+1e-6)return null;
  return Math.min(a.max_temp,Math.max(a.min_temp,n));
}
const formatTemp=(n,unit)=>numeric(n)?n.toLocaleString('pt-PT',{minimumFractionDigits:1,maximumFractionDigits:1})+(unit?' '+unit:''):'—';
class TechAtHomeAdaptiveRoomView extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});this._generation=0;this._pending=new Set();this._last='';}
  static getStubConfig(){return {area_id:''};}
  static getConfigElement(){return document.createElement('techathome-room-view-editor');}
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
    const d=domain(id),s=item.s;let service, data={entity_id:id};
    if(action==='toggle'&&['light','switch'].includes(d))service=s.state==='on'?'turn_off':'turn_on';
    if(d==='cover'&&action==='open'&&supports(s,1))service='open_cover';
    if(d==='cover'&&action==='close'&&supports(s,2))service='close_cover';
    if(d==='cover'&&action==='stop'&&supports(s,8))service='stop_cover';
    if(d==='climate'&&m.climates.some(x=>x.id===id)&&['temp-up','temp-down'].includes(action)){
      const target=targetStep(s,action==='temp-up'?1:-1);
      if(target!==null){service='set_temperature';data.temperature=target;}
    }
    if(!service)return;
    this._pending.add(id);this._render();
    try{await this._hass.callService(d,service,data);this._commandError='';}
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
        const unit=this._hass?.config?.unit_system?.temperature||'';
        const temp=ambient(m,c.temperature_entity,unit);
        const metrics=(temp?button(temp.id,'more','<strong>'+esc(formatTemp(temp.value,temp.unit))+'</strong><small>Temperatura ambiente</small>',false,'ambient'):'')+metric(m.humidity,c.humidity_entity,'mdi:water-percent','Humidade');
        html='<header>'+icon(m.area.icon||'mdi:home-outline')+'<h1>'+esc(c.title||m.area.name)+'</h1></header>'+(metrics?'<div class="metrics">'+metrics+'</div>':'');
        const section=(title,ico,sub,body)=>'<section><div class="heading">'+icon(ico)+'<h2>'+title+'</h2>'+sub+'</div>'+body+'</section>';
        if(m.lights.length){
          const n=m.lights.filter(x=>x.s?.state==='on').length, u=m.lights.filter(x=>!available(x.s)).length;
          html+=section('ILUMINAÇÃO','mdi:lightbulb-outline','<small>'+n+' / '+m.lights.length+' ligadas'+(u?' · '+u+' indisp.':'')+'</small>'+button('all','all-off',icon('mdi:power')+'<span class="sr-only">Desligar toda a iluminação</span>',!n||this._pending.has('all'),'power'),
            '<div class="grid">'+m.lights.map(x=>button(x.id,'toggle',icon(x.icon||'mdi:lightbulb-outline')+'<span>'+esc(x.name)+'</span>'+(!available(x.s)?'<small>Indisponível</small>':''),!available(x.s)||this._pending.has(x.id),'tile '+(x.s?.state==='on'?'amber':''))).join('')+'</div>');
        }
        if(m.covers.length)html+=section('ESTORES','mdi:blinds','',m.covers.map(x=>{
          const s=x.s,p=s?.attributes?.current_position,ok=available(s),busy=this._pending.has(x.id);
          const valid=ok&&numeric(p)&&p>=0&&p<=100;
          return '<div class="row cover-panel"><div class="line">'+button(x.id,'more',icon(x.icon||'mdi:roller-shade')+'<span>'+esc(x.name)+'</span>',false,'name')+'<small>'+esc(ok?coverStatus(s.state):'Indisponível')+(valid?' · '+p+'%':'')+'</small></div>'+(valid?'<progress max="100" value="'+p+'"></progress>':'')+'<div class="actions">'+button(x.id,'open',icon('mdi:arrow-up')+'<span class="sr-only">Abrir</span>',!ok||busy||!supports(s,1))+button(x.id,'stop',icon('mdi:stop')+'<span class="sr-only">Parar</span>',!ok||busy||!supports(s,8))+button(x.id,'close',icon('mdi:arrow-down')+'<span class="sr-only">Fechar</span>',!ok||busy||!supports(s,2))+'</div></div>';
        }).join(''));
        if(m.climates.length)html+=section('CLIMATIZAÇÃO','mdi:thermostat','',m.climates.map(x=>{
          const s=x.s,a=s?.attributes||{},act=available(s)?a.hvac_action:null;
          const busy=this._pending.has(x.id), single=m.climates.filter(y=>y.system===x.system||y.system.name===x.system.name).length===1;
          const tone=act==='heating'?'amber':act==='cooling'?'blue':act==='idle'?'idle':'';
          const stateText=available(s)?(s.state==='off'?'Desligado':status(act)):'Indisponível';
          const canAdjust=available(s)&&supports(s,1)&&numeric(a.temperature)&&s.state!=='heat_cool';
          const target=esc(formatTemp(available(s)?a.temperature:null,a.temperature_unit||unit));
          return '<div class="row climate '+tone+'">'+button(x.id,'more',icon(x.system.icon||'mdi:thermostat')+'<span>'+esc(x.system.name||'Climatização')+'<small>'+esc((single?'':x.name+' · ')+stateText)+'</small></span>'+icon('mdi:chevron-right'),false,'name')+
            (canAdjust?'<div class="setpoint">'+button(x.id,'temp-down',icon('mdi:minus')+'<span class="sr-only">Diminuir temperatura</span>',busy||targetStep(s,-1)===null)+'<div><strong>'+target+'</strong><small>Temperatura pretendida</small></div>'+button(x.id,'temp-up',icon('mdi:plus')+'<span class="sr-only">Aumentar temperatura</span>',busy||targetStep(s,1)===null)+'</div>':numeric(a.temperature)&&available(s)?'<div class="setpoint read-only"><div><strong>'+target+'</strong><small>Temperatura pretendida</small></div></div>':'')+'</div>';
        }).join(''));
        if(!m.lights.length&&!m.covers.length&&!m.climates.length)html+='<div class="notice">Sem equipamentos Tech@Home descobertos nesta área.</div>';
      }
    }
    if(this._commandError)html+='<div class="notice error" role="alert">'+esc(this._commandError)+'</div>';
    if(html===this._last)return;this._last=html;
    if(!this.shadowRoot.querySelector('ha-card')){
      this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color);--room-amber:#ffca76;--room-blue:#63baff;--room-edge:rgba(160,160,160,.19)} ha-card{container-type:inline-size;box-sizing:border-box;padding:20px 16px 16px;border-radius:24px;background:var(--techathome-room-background,rgba(28,30,34,.68));backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);color:var(--primary-text-color,#fff);border:1px solid var(--room-edge);box-shadow:0 10px 32px rgba(0,0,0,.13)} header{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:8px 0 22px;text-align:center}header ha-icon{--mdc-icon-size:32px;opacity:.72}h1{font-size:clamp(19px,5vw,25px);margin:0;text-transform:uppercase;font-weight:600;letter-spacing:.085em;overflow-wrap:anywhere;max-width:100%} section{border-top:1px solid var(--room-edge);padding:18px 0 8px}section:last-child{padding-bottom:0}.heading,.line,.actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.heading{margin-bottom:13px}.heading h2{flex:1;font-size:12px;letter-spacing:.11em;margin:0;font-weight:650}.heading>ha-icon{--mdc-icon-size:20px;opacity:.85}.heading>small{font-variant-numeric:tabular-nums}.heading>button{font-size:11px;padding:0 11px;min-height:44px;border-radius:20px} small{font-size:11px;opacity:.76;line-height:1.35}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap:9px;margin-bottom:20px} button{box-sizing:border-box;font:inherit;color:inherit;background:rgba(160,160,160,.075);border:1px solid var(--room-edge);border-radius:14px;min-height:44px;padding:9px;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .16s,border-color .16s,box-shadow .16s}button:disabled{opacity:.42;cursor:default}button:focus-visible{outline:2px solid currentColor;outline-offset:2px} .tile,.metric{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;min-height:86px;overflow-wrap:anywhere;min-width:0;text-align:center}.tile>span{font-size:12px;line-height:1.35}.tile>ha-icon{--mdc-icon-size:26px;opacity:.72}.metric{min-height:90px;gap:4px}.metric>strong{font-size:21px;font-weight:550;font-variant-numeric:tabular-nums}.metric>ha-icon{--mdc-icon-size:20px;opacity:.7}.metric>small{letter-spacing:.025em} .amber{color:var(--room-amber);border-color:rgba(255,185,75,.48);background:linear-gradient(145deg,rgba(255,172,46,.17),rgba(255,172,46,.055));box-shadow:inset 0 0 14px rgba(255,172,46,.04)}.tile.amber>ha-icon{opacity:1;filter:drop-shadow(0 0 6px rgba(255,183,64,.28))}.blue{color:var(--room-blue);background:rgba(65,150,240,.075);border-color:rgba(99,186,255,.25)} .row{padding:10px 0;border-bottom:1px solid var(--room-edge)}.row:last-child{border-bottom:0}.line{flex-wrap:nowrap}.line .name{flex:1}.line>small{text-align:right;flex-shrink:0;max-width:45%;font-variant-numeric:tabular-nums}.name{display:flex;align-items:center;gap:10px;text-align:left;background:transparent;border:0;padding:4px;width:100%;min-width:0}.name span{flex:1;overflow-wrap:anywhere;font-size:13px}.name small{display:block;margin-top:4px}.name>strong{font-size:17px;font-weight:550;white-space:nowrap;font-variant-numeric:tabular-nums}.actions{justify-content:flex-end;margin-top:8px;gap:5px}.actions button{min-width:44px;padding:8px;border-radius:10px}.actions ha-icon{--mdc-icon-size:20px} progress{appearance:none;-webkit-appearance:none;width:100%;height:6px;accent-color:var(--room-blue);display:block;margin:7px 0;border:0;border-radius:10px;overflow:hidden;background:rgba(160,160,160,.18)}progress::-webkit-progress-bar{background:rgba(160,160,160,.18);border-radius:10px}progress::-webkit-progress-value{background:linear-gradient(90deg,#398ad8,var(--room-blue));border-radius:10px}progress::-moz-progress-bar{background:var(--room-blue);border-radius:10px} .notice{padding:12px;opacity:.85}.error{color:#ff8585}.climate{border:1px solid var(--room-edge);border-radius:14px;padding:6px 10px;margin-bottom:8px}.climate:last-child{border-bottom:1px solid var(--room-edge);margin-bottom:0}.climate.amber{border-color:rgba(255,185,75,.48)}.climate.blue{border-color:rgba(99,186,255,.25)}ha-icon{flex-shrink:0} @container (max-width:280px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}.heading{gap:6px}} @container (min-width:520px){.grid{grid-template-columns:repeat(4,minmax(0,1fr))}header{flex-direction:row;gap:12px}.tile{min-height:94px}} @media(prefers-reduced-motion:reduce){button{transition:none}}ha-card{background:var(--techathome-room-background,rgba(28,30,34,.43));padding:22px 18px 18px}header{flex-direction:column!important;gap:8px;padding:4px 0 17px}header ha-icon{--mdc-icon-size:28px;opacity:.65}h1{font-weight:450;letter-spacing:.11em;font-size:22px}.metrics{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:10px;margin-bottom:20px}.ambient{display:flex;flex-direction:column;align-items:center;gap:5px;border:0;background:transparent;padding:4px 12px}.ambient strong{font-size:38px;line-height:1.15;font-weight:350;letter-spacing:-.04em;font-variant-numeric:tabular-nums}.ambient small{font-size:12px}.metric{min-height:64px;background:transparent;border:0}.metric strong{font-size:18px}.tile{min-height:94px}.tile>ha-icon{--mdc-icon-size:30px}.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,104px),1fr))}.heading>.power{width:44px;height:44px;padding:0;display:grid;place-items:center;border-radius:50%;color:var(--room-amber)}.cover-panel{border:1px solid var(--room-edge);border-radius:15px;padding:10px 12px;margin-bottom:8px;background:rgba(160,160,160,.035)}.cover-panel:last-child{border-bottom:1px solid var(--room-edge)}.cover-panel .actions{margin-top:10px}.cover-panel progress{margin:4px 0 8px}.climate{padding:10px 12px}.climate.idle{color:#d9bd83;background:rgba(205,174,103,.055);border-color:rgba(205,174,103,.24)}.setpoint{display:grid;grid-template-columns:44px minmax(0,1fr) 44px;gap:8px;align-items:center;margin-top:8px;text-align:center}.setpoint.read-only{display:block}.setpoint>div{display:grid;gap:3px}.setpoint strong{font-size:26px;font-weight:450;font-variant-numeric:tabular-nums}.setpoint small{font-size:10px}.setpoint button{width:44px;padding:0;display:grid;place-items:center;border-radius:50%}.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}section{padding:17px 0 9px}.row{border-bottom:0}.heading h2{font-weight:550}.name>span{font-size:14px}</style><ha-card><div id="body"></div></ha-card>';
      this.shadowRoot.addEventListener('click',e=>{const b=e.target.closest('button[data-action]');if(b&&!b.disabled)this._act(b.dataset.id,b.dataset.action);});
    }
    const body=this.shadowRoot.querySelector('#body');const focused=this.shadowRoot.activeElement;const key=focused?.dataset?.id,action=focused?.dataset?.action;
    body.innerHTML=html;
    if(key!==undefined&&action){const next=[...body.querySelectorAll('button')].find(b=>b.dataset.id===key&&b.dataset.action===action&&!b.disabled);next?.focus({preventScroll:true});}
  }
  getCardSize(){return 8;}
}
// Editor-only helpers. Do not change runtime discovery or control contracts.
function editorOptions(reg, states, config) {
  const areas=reg.areas.map(a=>({value:a.area_id,label:a.name||a.area_id}))
    .sort((a,b)=>a.label.localeCompare(b.label,'pt')||a.value.localeCompare(b.value));
  if(config.area_id&&!areas.some(a=>a.value===config.area_id))areas.push({value:config.area_id,label:config.area_id+' (indisponível)'});
  const m=discover(reg,states,config.area_id);
  const options=(items,key)=>{
    const rows=items.map(x=>({value:x.id,label:x.name+' ('+x.id+')'}));
    if(config[key]&&!rows.some(x=>x.value===config[key]))rows.push({value:config[key],label:config[key]+' (fora da área ou indisponível)'});
    return rows;
  };
  return {areas,temperature:options(m.temperature,'temperature_entity'),humidity:options(m.humidity,'humidity_entity')};
}
function editorChange(config,key,value){
  if(config[key]===value||(!config[key]&&!value))return config;
  const next={...config};
  if(value||key==='area_id')next[key]=value;else delete next[key];
  return next;
}
class TechAtHomeAdaptiveRoomViewEditor extends HTMLElement {
  constructor(){super();this.attachShadow({mode:'open'});this._gen=0;this._request=0;this._config={area_id:''};this._off=[];}
  setConfig(c){this._config={...(c||{})};this._draw();}
  set hass(h){
    const changed=this._hass?.connection!==h?.connection;
    this._hass=h;
    if(this.isConnected&&(changed||(!this._reg&&!this._loading&&!this._error)))this._connect();
    this._draw();
  }
  connectedCallback(){this._build();if(this._hass)this._connect();this._draw();}
  disconnectedCallback(){this._gen++;this._loading=false;this._reg=null;this._error='';clearTimeout(this._timer);for(const off of this._off)off();this._off=[];}
  async _connect(){
    const gen=++this._gen;clearTimeout(this._timer);for(const off of this._off)off();this._off=[];this._reg=null;this._error='';this._loading=true;this._draw();
    const h=this._hass;
    if(!h){this._loading=false;return;}
    for(const event of ['area_registry_updated','device_registry_updated','entity_registry_updated','label_registry_updated']){
      try{const off=await h.connection.subscribeEvents(()=>{if(gen!==this._gen)return;clearTimeout(this._timer);this._timer=setTimeout(()=>this._refresh(gen,h),150);},event);
        if(gen!==this._gen){off();return;}this._off.push(off);
      }catch(e){if(gen!==this._gen)return;}
    }
    await this._refresh(gen,h);
  }
  async _refresh(gen,h){
    const req=++this._request;
    try{
      const [areas,devices,entities,labels]=await Promise.all(['area','device','entity','label'].map(k=>h.callWS({type:'config/'+k+'_registry/list'})));
      if(gen!==this._gen||req!==this._request)return;
      this._reg={areas,devices,entities,labels};this._error='';
    }catch(e){if(gen!==this._gen||req!==this._request)return;this._error='Não foi possível consultar os registos do Home Assistant.';}
    this._loading=false;this._draw();
  }
  _change(key,value){
    const next=editorChange(this._config,key,value);
    if(next===this._config)return;
    this._config=next;this._draw();
    this.dispatchEvent(new CustomEvent('config-changed',{detail:{config:next},bubbles:true,composed:true}));
  }
  _build(){
    if(this._built)return;
    this._built=true;
    this.shadowRoot.innerHTML='<style>:host{display:block;color:var(--primary-text-color)}label{display:grid;gap:6px;margin:14px 0;font-size:14px}select,input{font:inherit;color:inherit;background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#888);border-radius:8px;padding:12px;width:100%;min-height:44px;box-sizing:border-box}small,#status{color:var(--secondary-text-color);line-height:1.5}details{margin-top:16px;border-top:1px solid var(--divider-color,#888);padding-top:12px}summary{cursor:pointer;font-weight:500}button{font:inherit;padding:8px;margin-top:8px;cursor:pointer}[hidden]{display:none!important}</style><label>Área da divisão<select id="area_id"></select><small>O nome, o ícone e os equipamentos são descobertos automaticamente.</small></label><div id="status" role="status"></div><button id="retry" type="button" hidden>Tentar novamente</button><details><summary>Personalização opcional</summary><label>Título personalizado<input id="title" type="text" placeholder="Nome nativo da área"></label><label>Sensor de temperatura<select id="temperature_entity"></select></label><label>Sensor de humidade<select id="humidity_entity"></select></label><small>Seleciona sensores da própria área quando existirem várias fontes. Sem seleção, o cartão utiliza a descoberta automática.</small></details>';
    for(const key of ['area_id','title','temperature_entity','humidity_entity']){
      const el=this.shadowRoot.getElementById(key);
      el.addEventListener('change',()=>this._change(key,el.value));
    }
    this.shadowRoot.getElementById('retry').addEventListener('click',()=>this._connect());
  }
  _select(key,rows,placeholder){
    const el=this.shadowRoot.getElementById(key),value=this._config[key]||'';
    const options=[{value:'',label:placeholder},...rows];
    const signature=JSON.stringify(options);
    if(el._signature!==signature){
      el.replaceChildren(...options.map(x=>{const o=document.createElement('option');o.value=x.value;o.textContent=x.label;return o;}));
      el._signature=signature;
    }
    if(el.value!==value)el.value=value;
  }
  _draw(){
    if(!this.isConnected)return;this._build();
    const empty={areas:[],devices:[],entities:[],labels:[]};
    const o=editorOptions(this._reg||empty,this._hass?.states||{},this._config);
    this._select('area_id',o.areas,'Selecionar área');
    this._select('temperature_entity',o.temperature,'Automático');
    this._select('humidity_entity',o.humidity,'Automático');
    const title=this.shadowRoot.getElementById('title');
    if(this.shadowRoot.activeElement!==title&&title.value!==(this._config.title||''))title.value=this._config.title||'';
    const status=this.shadowRoot.getElementById('status');
    status.textContent=this._error||(this._loading?'A consultar áreas…':!this._reg?'A aguardar Home Assistant…':!o.areas.length?'Nenhuma área disponível.':'');
    this.shadowRoot.getElementById('retry').hidden=!this._error;
    this.shadowRoot.getElementById('area_id').disabled=!this._reg;
    for(const key of ['temperature_entity','humidity_entity'])this.shadowRoot.getElementById(key).disabled=!this._reg||!this._config.area_id;
  }
}
if(!customElements.get('techathome-room-view-editor'))customElements.define('techathome-room-view-editor',TechAtHomeAdaptiveRoomViewEditor);
if(!customElements.get('techathome-room-view'))customElements.define('techathome-room-view',TechAtHomeAdaptiveRoomView);
window.customCards=window.customCards||[];
if(!window.customCards.some(c=>c.type==='techathome-room-view'))window.customCards.push({type:'techathome-room-view',name:'Tech@Home Adaptive Room View',description:'LAB '+VERSION,preview:false});
console.info('TECH@HOME ROOM VIEW V'+VERSION);
})();