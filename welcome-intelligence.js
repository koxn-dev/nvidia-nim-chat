'use strict';
(function(root){
  const WEATHER_CACHE_PREFIX='nim-studio.welcome.weather.v1.';
  const WEATHER_TTL_MS=60*60*1000;
  const WEATHER_CODES={0:'快晴',1:'おおむね晴れ',2:'一部くもり',3:'くもり',45:'霧',48:'着氷性の霧',51:'弱い霧雨',53:'霧雨',55:'強い霧雨',56:'弱い着氷性の霧雨',57:'強い着氷性の霧雨',61:'弱い雨',63:'雨',65:'強い雨',66:'弱い着氷性の雨',67:'強い着氷性の雨',71:'弱い雪',73:'雪',75:'強い雪',77:'雪粒',80:'弱いにわか雨',81:'にわか雨',82:'強いにわか雨',85:'弱いにわか雪',86:'強いにわか雪',95:'雷雨',96:'ひょうを伴う雷雨',99:'強いひょうを伴う雷雨'};
  function safeNumber(value){const n=Number(value);return Number.isFinite(n)?n:null;}
  function getLocalContext(now,timeZone){
    const date=now instanceof Date?now:new Date(now||Date.now());
    const zone=timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Tokyo';
    const parts=new Intl.DateTimeFormat('ja-JP',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric',weekday:'long'}).formatToParts(date);
    const value=type=>{const p=parts.find(item=>item.type===type);return p?p.value:'';};
    const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'2-digit',hourCycle:'h23'}).format(date));
    const minute=new Intl.DateTimeFormat('en-US',{timeZone:zone,minute:'2-digit'}).format(date);
    const month=Number(value('month'));
    return {timeZone:zone,date:value('year')+'年'+month+'月'+value('day')+'日',weekday:value('weekday'),time:String(hour).padStart(2,'0')+':'+minute,hour,period:hour<11?'morning':(hour<17?'daytime':'evening'),greeting:hour<11?'おはようございます。':(hour<17?'こんにちは。':'こんばんは。'),season:month>=3&&month<=5?'春':(month>=6&&month<=8?'夏':(month>=9&&month<=11?'秋':'冬')),weather:null};
  }
  function weatherLabel(code){return Object.prototype.hasOwnProperty.call(WEATHER_CODES,Number(code))?WEATHER_CODES[Number(code)]:'天気情報';}
  function storageGet(storage,key){try{const raw=storage&&storage.getItem(key);return raw?JSON.parse(raw):null;}catch(_){return null;}}
  function storageSet(storage,key,value){try{if(storage)storage.setItem(key,JSON.stringify(value));}catch(_){}}
  async function fetchJson(fetchImpl,url){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{const response=await fetchImpl(url,{signal:controller.signal,headers:{Accept:'application/json'}});if(!response.ok)throw new Error('天気情報を取得できませんでした (HTTP '+response.status+')');return await response.json();}
    finally{clearTimeout(timer);}
  }
  async function fetchWeather(location,options){
    const config=options||{},fetchImpl=config.fetchImpl||root.fetch;
    const storage=Object.prototype.hasOwnProperty.call(config,'storage')?config.storage:root.localStorage;
    const now=typeof config.now==='number'?config.now:Date.now(),place=String(location||'').trim().slice(0,80);
    if(!place)throw new Error('天気の地域が設定されていません');
    if(typeof fetchImpl!=='function')throw new Error('天気情報の取得機能を利用できません');
    const cacheKey=WEATHER_CACHE_PREFIX+place.toLowerCase(),cached=storageGet(storage,cacheKey);
    if(cached&&cached.expiresAt>now&&cached.weather)return cached.weather;
    const geoUrl=new URL('https://geocoding-api.open-meteo.com/v1/search');
    geoUrl.searchParams.set('name',place);geoUrl.searchParams.set('count','8');geoUrl.searchParams.set('language','ja');geoUrl.searchParams.set('format','json');geoUrl.searchParams.set('countryCode','JP');
    const geo=await fetchJson(fetchImpl,geoUrl.toString()),results=Array.isArray(geo&&geo.results)?geo.results:[];
    if(!results.length)throw new Error('天気の地域が見つかりませんでした');
    const normalized=place.replace(/\s/g,'').toLowerCase();
    const selected=results.find(item=>String(item.name||'').replace(/\s/g,'').toLowerCase()===normalized)||results[0];
    const latitude=safeNumber(selected.latitude),longitude=safeNumber(selected.longitude);
    if(latitude===null||longitude===null)throw new Error('地域の座標を取得できませんでした');
    const forecastUrl=new URL('https://api.open-meteo.com/v1/forecast');
    forecastUrl.searchParams.set('latitude',String(latitude));forecastUrl.searchParams.set('longitude',String(longitude));
    forecastUrl.searchParams.set('current','temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m');
    forecastUrl.searchParams.set('temperature_unit','celsius');forecastUrl.searchParams.set('wind_speed_unit','kmh');forecastUrl.searchParams.set('timezone','auto');
    const forecast=await fetchJson(fetchImpl,forecastUrl.toString()),current=forecast&&forecast.current;
    if(!current||!Number.isFinite(Number(current.temperature_2m)))throw new Error('現在の天気データがありません');
    const weather={location:[selected.name,selected.admin1].filter(Boolean).join('・'),condition:weatherLabel(current.weather_code),temperatureC:Math.round(Number(current.temperature_2m)*10)/10,feelsLikeC:safeNumber(current.apparent_temperature),windKmh:safeNumber(current.wind_speed_10m),weatherCode:safeNumber(current.weather_code),isDay:current.is_day===undefined?null:Boolean(Number(current.is_day)),observedAt:String(current.time||'')};
    storageSet(storage,cacheKey,{weather,expiresAt:now+WEATHER_TTL_MS});return weather;
  }
  async function createContext(options){
    const config=options||{},context=getLocalContext(config.now||new Date(),config.timeZone);
    if(config.weather===false)return context;
    try{context.weather=await fetchWeather(config.location||'飛騨市',config);}
    catch(error){context.weather=null;context.weatherError=String(error&&error.message||error).slice(0,160);}
    return context;
  }
  function buildFallback(context){
    const weather=context&&context.weather;
    const message=weather?weather.location+'は'+weather.condition+'で、現在'+weather.temperatureC+'℃です。今日も気になることを一緒に探究してみましょう。':(context.date+'（'+context.weekday+'）です。気になることを、今日も一緒に探究してみましょう。');
    return {greeting:context.greeting||'こんにちは。',message};
  }
  function parseGreetingResponse(raw){
    let text=String(raw||'').trim();if(!text)return null;
    const fence=String.fromCharCode(96).repeat(3);
    text=text.replace(new RegExp('^'+fence+'(?:json)?\\s*','i'),'').replace(new RegExp('\\s*'+fence+'$'),'').trim();
    try{
      const start=text.indexOf('{'),end=text.lastIndexOf('}');
      if(start>=0&&end>start){const value=JSON.parse(text.slice(start,end+1));const greeting=String(value.greeting||'').trim().replace(/[\r\n]+/g,' ').slice(0,30);const message=String(value.message||'').trim().replace(/[\r\n]+/g,' ').slice(0,100);if(greeting&&message)return {greeting,message};}
    }catch(_){}
    const lines=text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
    if(lines.length>1)return {greeting:lines[0].slice(0,30),message:lines.slice(1).join(' ').slice(0,100)};
    const sentence=text.match(/^(.{1,28}?[。！!？?])\s*(.*)$/);
    if(sentence&&sentence[2])return {greeting:sentence[1].slice(0,30),message:sentence[2].slice(0,100)};
    return null;
  }
  root.NimWelcomeIntelligence=Object.freeze({getLocalContext,weatherLabel,fetchWeather,createContext,buildFallback,parseGreetingResponse});
})(globalThis);
