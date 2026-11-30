'use strict';
(() => {
  const base=new URL(window.WB_API_ORIGIN);
  if(base.protocol!=='https:')throw Error('A secure backend is required');
  const nativeFetch=window.fetch.bind(window);
  const backendURL=input=>{
    const url=new URL(typeof input==='string'?input:input.url,location.href);
    return [location.origin,base.origin].includes(url.origin)&&url.pathname.startsWith('/api/')?new URL(url.pathname+url.search,base):null;
  };
  window.fetch=(input,init)=>{
    const url=backendURL(input);if(!url)return nativeFetch(input,init);
    const headers=new Headers(input instanceof Request?input.headers:undefined);
    new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));
    // Official ngrok header for API calls from a browser on its free tier.
    if(/\.(?:ngrok-free|ngrok)\.(?:app|dev)$/.test(base.hostname))headers.set('ngrok-skip-browser-warning','1');
    if(input instanceof Request)return nativeFetch(new Request(url.href,input),{...init,headers,credentials:'omit'});
    return nativeFetch(url.href,{...init,headers,credentials:'omit'});
  };
  document.addEventListener('click',async event=>{
    const a=event.target.closest?.('a[href]');if(!a)return;
    const target=backendURL(a.href);if(!target)return;
    if(!target.pathname.startsWith('/api/downloads/')){a.href=target.href;return;}
    event.preventDefault();if(a.dataset.wbDownloading)return;
    a.dataset.wbDownloading='true';a.setAttribute('aria-busy','true');
    const status=document.querySelector('[role="status"]');
    if(status)status.textContent='파일을 준비하고 있어…';
    try{
      // Direct browser navigation can hit ngrok's free-tier notice. Fetch with
      // the official skip header, then download the response as a local blob.
      const response=await window.fetch(target.href,{cache:'no-store'});
      if(!response.ok)throw Error('다운로드 응답 '+response.status);
      const disposition=response.headers.get('Content-Disposition')||'';
      const utf8=disposition.match(/filename\*=UTF-8''([^;]+)/i),plain=disposition.match(/filename="([^"]+)"/i);
      const filename=utf8?decodeURIComponent(utf8[1]):plain?plain[1]:'WB_download';
      const objectURL=URL.createObjectURL(await response.blob()),download=document.createElement('a');
      download.href=objectURL;download.download=filename;download.click();
      setTimeout(()=>URL.revokeObjectURL(objectURL),30000);
      if(status)status.textContent=filename+' 다운로드 완료';
    }catch(error){if(status)status.textContent='다운로드 실패: '+error.message;}
    finally{delete a.dataset.wbDownloading;a.removeAttribute('aria-busy');}
  },true);
  const rewriteDownloads=()=>document.querySelectorAll('a[href^="/api/"]').forEach(a=>{
    const target=backendURL(a.href);if(target)a.href=target.href;
  });
  new MutationObserver(rewriteDownloads).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
  document.addEventListener('DOMContentLoaded',rewriteDownloads,{once:true});
})();
