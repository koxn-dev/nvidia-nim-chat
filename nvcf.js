'use strict';
(function(root){
  const ASSET_PATTERN=/^data:image\\/(?:png|jpeg);asset_id,([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
  function assetId(part){
    const url=part&&part.type==='image_url'&&part.image_url&&part.image_url.url;
    const match=typeof url==='string'&&url.match(ASSET_PATTERN);
    return match?match[1]:null;
  }
  function getAssetReferences(messages){
    const ids=[];
    (Array.isArray(messages)?messages:[]).forEach((message)=>{
      (Array.isArray(message&&message.content)?message.content:[]).forEach((part)=>{
        const id=assetId(part);
        if(id&&!ids.includes(id))ids.push(id);
      });
    });
    if(!ids.length)return '';
    const value=ids.join(',');
    if(value.length>370)throw new Error('この会話で参照するNVIDIA Asset画像が多すぎます。画像添付を含む過去の会話を分けてください。');
    return value;
  }
  function escapeAttribute(value){
    return String(value||'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }
  function serializeAssetMessages(messages){
    return (Array.isArray(messages)?messages:[]).map((message)=>{
      if(!Array.isArray(message&&message.content)||!message.content.some((part)=>assetId(part)))return message;
      const content=message.content.map((part)=>{
        if(!part)return '';
        if(part.type==='text')return String(part.text||'');
        if(part.type==='image_url'){
          const url=part.image_url&&part.image_url.url;
          return url?'<img src="'+escapeAttribute(url)+'" />':'';
        }
        if(part.type==='audio_url'){
          const url=part.audio_url&&part.audio_url.url;
          return url?'<audio src="'+escapeAttribute(url)+'"></audio>':'';
        }
        if(part.type==='video_url'){
          const url=part.video_url&&part.video_url.url;
          return url?'<video src="'+escapeAttribute(url)+'"></video>':'';
        }
        return '';
      }).filter(Boolean).join('\\n');
      return Object.assign({},message,{content});
    });
  }
  root.NimNvcf=Object.freeze({getAssetReferences,serializeAssetMessages});
})(globalThis);
