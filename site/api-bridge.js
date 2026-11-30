'use strict';
(() => {
  const base=new URL(window.WB_API_ORIGIN);
  if(base.protocol!=='https:')throw Error('A secure backend is required');
  const nativeFetch=window.fetch.bind(window);
  const backendURL=input=>{
    const url=new URL(typeof input==='string'?input:input.url,location.href);
    return url.origin===location.origin&&url.pathname.startsWith('/api/')?new URL(url.pathname+url.search,base):null;
  };
  window.fetch=(input,init)=>{
    const url=backendURL(input);if(!url)return nativeFetch(input,init);
    const headers=new Headers(input instanceof Request?input.headers:undefined);
    new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));
    // Official ngrok header for API calls from a browser on its free tier.
    if(base.hostname.endsWith('.ngrok-free.app')||base.hostname.endsWith('.ngrok.app'))headers.set('ngrok-skip-browser-warning','1');
    if(input instanceof Request)return nativeFetch(new Request(url.href,input),{...init,headers,credentials:'omit'});
    return nativeFetch(url.href,{...init,headers,credentials:'omit'});
  };
  document.addEventListener('click',event=>{
    const a=event.target.closest?.('a[href]');if(!a)return;
    const target=backendURL(a.href);if(target)a.href=target.href;
  },true);
  const rewriteDownloads=()=>document.querySelectorAll('a[href^="/api/"]').forEach(a=>{
    const target=backendURL(a.href);if(target)a.href=target.href;
  });
  new MutationObserver(rewriteDownloads).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['href']});
  document.addEventListener('DOMContentLoaded',rewriteDownloads,{once:true});
})();
