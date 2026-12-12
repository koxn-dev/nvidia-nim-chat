import test from 'node:test';
import assert from 'node:assert/strict';
import '../welcome-intelligence.js';

const welcome=globalThis.NimWelcomeIntelligence;

test('local greeting changes with the browser-local hour and time is zero-padded',()=>{
  const morning=welcome.getLocalContext(new Date('2026-12-08T00:00:00Z'),'Asia/Tokyo');
  const daytime=welcome.getLocalContext(new Date('2026-12-08T04:00:00Z'),'Asia/Tokyo');
  const evening=welcome.getLocalContext(new Date('2026-12-08T10:00:00Z'),'Asia/Tokyo');
  const sixteenOhEight=welcome.getLocalContext(new Date('2026-12-08T07:08:00Z'),'Asia/Tokyo');
  assert.equal(sixteenOhEight.time,'16:08');
  assert.equal(morning.greeting,'おはようございます。');
  assert.equal(daytime.greeting,'こんにちは。');
  assert.equal(evening.greeting,'こんばんは。');
  assert.equal(evening.season,'冬');
});

test('weather code labels include clear, snow and thunderstorm',()=>{
  assert.equal(welcome.weatherLabel(0),'快晴');
  assert.equal(welcome.weatherLabel(73),'雪');
  assert.equal(welcome.weatherLabel(95),'雷雨');
  assert.equal(welcome.weatherLabel(999),'天気情報');
});

test('fallback welcome copy does not duplicate date or weather metadata',()=>{
  const base={greeting:'こんばんは。',date:'12月8日',weekday:'火曜日',weather:null};
  const view=welcome.buildFallback(base);
  assert.equal(view.greeting,'こんばんは。');
  assert.match(view.message,/Kotoha-Orbit が待機中/);
  assert.doesNotMatch(view.message,/12月8日|火曜日|気温|℃|雨|雪/);
  assert.equal(welcome.buildFallback({...base,weather:{location:'飛騨市',condition:'雪',temperatureC:1.2}}).message,view.message);
});

test('JSON and plain-text model output are normalized safely',()=>{
  assert.deepEqual(welcome.parseGreetingResponse('{"greeting":"こんばんは。","message":"今日は雪ですね。"}'),{greeting:'こんばんは。',message:'今日は雪ですね。'});
  assert.deepEqual(welcome.parseGreetingResponse('おはようございます。\n今日も新しいことを探究しましょう。'),{greeting:'おはようございます。',message:'今日も新しいことを探究しましょう。'});
  assert.equal(welcome.parseGreetingResponse(''),null);
});

test('weather lookup resolves a Japanese location and caches normalized current conditions',async()=>{
  const memory=new Map();
  const storage={getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value)};
  const calls=[];
  const fakeFetch=async(url)=>{
    calls.push(String(url));
    if(String(url).includes('geocoding-api')){
      return {ok:true,json:async()=>({results:[{name:'飛騨市',admin1:'岐阜県',latitude:36.24,longitude:137.19}]})};
    }
    return {ok:true,json:async()=>({current:{temperature_2m:2.04,apparent_temperature:-0.3,weather_code:71,is_day:0,wind_speed_10m:6.2,time:'2026-12-08T19:00'}})};
  };
  const options={fetchImpl:fakeFetch,storage,now:1000};
  const first=await welcome.fetchWeather('飛騨市',options);
  const second=await welcome.fetchWeather('飛騨市',{...options,fetchImpl:async()=>{throw new Error('cache missed');}});
  assert.equal(first.temperatureC,2);
  assert.equal(first.condition,'弱い雪');
  assert.equal(first.location,'飛騨市・岐阜県');
  assert.deepEqual(second,first);
  assert.equal(calls.length,2);
  assert.ok(calls[0].includes('countryCode=JP'));
});
