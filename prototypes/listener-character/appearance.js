// Shared closed appearance catalog for browser rendering, preferences and admission.
((root,factory)=>{const catalog=factory();if(typeof module==='object'&&module.exports)module.exports=catalog;else root.listenerAppearance=catalog;})(typeof window==='undefined'?globalThis:window,()=>{
 'use strict';
 const variants={human:[['default','標準']],cat:[['cream','クリーム（標準）'],['white','白'],['black','黒'],['tabby','茶トラ'],['calico','三毛']],dog:[['original','たれ耳（標準）'],['corgi','コーギー'],['shiba-brown','柴・茶'],['shiba-white','柴・白'],['shiba-black','柴・黒'],['pomeranian','ポメラニアン']],capybara:[['default','茶色']],penguin:[['default','標準'],['rockhopper','イワトビ'],['chick','ヒナ（グレー）']],hamster:[['white','白'],['gray','灰'],['brown','茶']]};
 const illustrated={human:variants.human,cat:[['cream','白（標準）'],['black','黒'],['calico','三毛']],dog:[['original','コーギー（標準）'],['shiba-brown','柴・茶'],['shiba-white','柴・白']],capybara:variants.capybara,penguin:variants.penguin,hamster:[['brown','茶（標準）'],['white','白']]};
 const forStyle=(kind,style='illustrated')=>style==='illustrated'?illustrated[kind]:variants[kind];
 const illustratedVariant=(kind,variant)=>{if(kind==='cat'&&variant==='white')return 'cream';if(kind==='dog'&&variant==='corgi')return 'original';return illustrated[kind]?.some(([id])=>id===variant)?variant:illustrated[kind]?.[0]?.[0]||'default';};
 const kinds=Object.freeze(Object.keys(variants));
 for(const list of [...Object.values(variants),...Object.values(illustrated)].filter(list=>!Object.isFrozen(list))){for(const pair of list)Object.freeze(pair);Object.freeze(list);}Object.freeze(variants);Object.freeze(illustrated);
 const valid=(kind,variant)=>Object.hasOwn(variants,kind)&&variants[kind].some(([id])=>id===variant);
 const normalize=(kind,variant)=>valid(kind,variant)?variant:variants[kind]?.[0]?.[0]||'default';
 return Object.freeze({kinds,variants,valid,normalize,forStyle,illustratedVariant});
});
