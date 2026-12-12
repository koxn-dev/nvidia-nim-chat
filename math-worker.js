'use strict';
try {
  importScripts('./math-engine.bundle.js?v=2.8.13');
} catch (error) {
  self.__mathEngineLoadError = String(error && error.message || error);
}
self.addEventListener('message',(event)=>{
  const data=event.data||{};
  const id=data.id;
  try{
    if(self.__mathEngineLoadError)throw new Error('数学ライブラリを読み込めません: '+self.__mathEngineLoadError);
    if(!self.NimMathEngine||typeof self.NimMathEngine.executeText!=='function')throw new Error('数学エンジンが初期化されていません');
    const input=data.task?JSON.stringify(self.NimMathEngine.validateCalcTask(data.task)):data.input;
    const result=self.NimMathEngine.executeText(input);
    self.postMessage({id,ok:true,result});
  }catch(error){
    self.postMessage({id,ok:false,error:String(error&&error.message||error).slice(0,2000)});
  }
});
