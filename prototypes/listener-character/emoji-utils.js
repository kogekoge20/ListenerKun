(() => {
 'use strict';
 const segmenter=new Intl.Segmenter('ja',{granularity:'grapheme'});
 const api={isSingle(value){
  if(typeof value!=='string')return false;
  const text=value.trim();if(!text||text.length>32||[...segmenter.segment(text)].length!==1)return false;
  return /\p{Extended_Pictographic}/u.test(text)||/^(?:\p{Regional_Indicator}){2}$/u.test(text)||/^[0-9#*]\ufe0f?\u20e3$/u.test(text);
 }};
 if(typeof module==='object'&&module.exports)module.exports=api;else window.listenerEmoji=api;
})();
