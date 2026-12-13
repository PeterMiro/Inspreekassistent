'use strict';
(() => {
  const el=id=>document.getElementById(id);
  const input=el('transcript'), source=el('language'), target=el('target-language'), automatic=el('auto-translate'), online=el('allow-online'), button=el('translate-now'), message=el('translation-status'), results=el('translation-results');
  const names={nl:'Nederlands',en:'Engels',pl:'Pools',de:'Duits',uk:'Oekraïens'};
  let revision=0, running=false, previous='', controller=null;
  const language=()=>source.value.split('-')[0];
  const key=()=>JSON.stringify([input.value,source.value,target.value,online.checked]);
  function invalidate(){const now=key();if(now===previous)return;previous=now;revision++;controller?.abort();results.replaceChildren();message.textContent='Kies een doeltaal en vertaal de tekst.';}
  // Only restore non-sensitive UI preferences. External permission always starts unchecked.
  try {const saved=localStorage.getItem('inspreekassistent-vertaaltaal-v1');if(saved&&[...target.options].some(o=>o.value===saved))target.value=saved;else target.value=language()==='nl'?'uk':'nl';}catch{}
  previous=key();
  target.addEventListener('change',()=>{try{localStorage.setItem('inspreekassistent-vertaaltaal-v1',target.value)}catch{}invalidate()});
  online.addEventListener('change',invalidate);
  document.addEventListener('inspreek:change',invalidate);
  function busy(value){running=value;button.disabled=value;}
  async function local(text,from,to){
    const api=globalThis.Translator;if(!api||typeof api.create!=='function')throw new Error('Lokale vertaler niet beschikbaar');
    const opts={sourceLanguage:from,targetLanguage:to};
    if(await api.availability(opts)==='unavailable')throw new Error('Taal of apparaat niet ondersteund');
    let translator;
    try{translator=await api.create({...opts,monitor(m){m.addEventListener('downloadprogress',()=>{});}});return await translator.translate(text)}finally{translator?.destroy?.()}
  }
  function decode(value){const box=document.createElement('textarea');box.innerHTML=value;return box.value;}
  async function remote(text,from,to,signal){
    if(new TextEncoder().encode(text).length>500||/\n\s*\n/.test(text))throw new Error('Online vertaling is beperkt tot één kort tekstfragment (max. 500 bytes).');
    const url=new URL('https://api.mymemory.translated.net/get');url.searchParams.set('q',text);url.searchParams.set('langpair',`${from}|${to}`);
    const response=await fetch(url,{signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
    if(!response.ok)throw new Error('Online vertaler niet bereikbaar of limiet bereikt.');
    const data=await response.json();const value=data?.responseData?.translatedText;
    if(Number(data.responseStatus)!==200||typeof value!=='string'||!value.trim()||/MYMEMORY WARNING|QUERY LENGTH LIMIT EXCEEDED/i.test(value))throw new Error('Online vertaling niet beschikbaar of daglimiet bereikt.');
    return decode(value);
  }
  function show(to,text,method){
    const panel=document.createElement('article');panel.className='translation-result';
    const heading=document.createElement('strong');heading.textContent=names[to];
    const subtitle=document.createElement('p');subtitle.className='sub';subtitle.textContent=method;
    const output=document.createElement('p');output.textContent=text;
    const actions=document.createElement('div');actions.className='row';
    const copy=document.createElement('button');copy.textContent='Kopiëren';
    const share=document.createElement('button');share.textContent='Delen';
    const copyText=async()=>{try{await navigator.clipboard.writeText(text);message.textContent='Vertaling gekopieerd.'}catch{const sel=getSelection(), range=document.createRange();range.selectNodeContents(output);sel.removeAllRanges();sel.addRange(range);message.textContent='Selecteer en kopieer de vertaling handmatig.'}};
    copy.onclick=copyText;share.onclick=async()=>{if(navigator.share){try{await navigator.share({text});return}catch(e){if(e.name==='AbortError')return}}await copyText()};
    actions.append(copy,share);panel.append(heading,subtitle,output,actions);results.append(panel);
  }
  async function translate(){
    if(running)return;
    const text=input.value.trim(),from=language();
    if(!text){message.textContent='Spreek of typ eerst een tekst.';return}
    const targets=target.value==='all'?Object.keys(names).filter(x=>x!==from):[target.value];
    if(targets.length===1&&targets[0]===from){message.textContent='Kies een andere doeltaal dan de spreektaal.';return}
    const allow=online.checked, myRev=++revision;previous=key();results.replaceChildren();busy(true);controller=new AbortController();const signal=controller.signal;
    const failures=[];let count=0;
    try{
      for(const to of targets){
        if(myRev!==revision)return;
        message.textContent='Vertalen naar '+names[to]+'…';
        try{
          let translated, method='Vertaling op apparaat';
          try{translated=await local(text,from,to)}catch{
            if(myRev!==revision)return;
            if(!allow)throw new Error('Lokale vertaler niet beschikbaar. Voor niet-vertrouwelijke tekst kun je gratis online vertaling toestaan.');
            method='Online vertaling (MyMemory)';translated=await remote(text,from,to,signal);
          }
          if(myRev!==revision)return;
          show(to,translated,method);count++;
        }catch(e){if(myRev!==revision)return;failures.push(names[to]+': '+(e.message||'Vertaling mislukt.'))}
      }
      if(myRev===revision)message.textContent=(count?`${count} vertaling${count===1?'':'en'} klaar. Controleer de tekst.`:'Geen vertaling beschikbaar.')+(failures.length?'\n'+failures.join('\n'):'');
    }finally{busy(false);controller=null;}
  }
  button.onclick=translate;
  document.addEventListener('inspreek:stopped',()=>{if(automatic.checked)translate()});
})();
