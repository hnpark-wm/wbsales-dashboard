'use strict';
(() => {
  document.documentElement.classList.add('wb-locked');
  const transport=window.fetch.bind(window),apiOrigin=window.WB_API_ORIGIN||location.origin;
  const storageKey='wb.review.session:'+apiOrigin;
  let token='',readyResolve,ready,unlocked=false,wasUnlocked=false,screen;
  const resetReady=()=>{ready=new Promise(resolve=>{readyResolve=resolve;});};resetReady();
  try{token=sessionStorage.getItem(storageKey)||'';}catch{}
  const headersWithToken=(input,init={})=>{const headers=new Headers(input instanceof Request?input.headers:undefined);new Headers(init.headers).forEach((v,k)=>headers.set(k,v));if(token)headers.set('Authorization','Bearer '+token);return headers;};
  const isAPI=input=>{try{const url=new URL(typeof input==='string'?input:input.url,location.href);return [location.origin,apiOrigin].includes(url.origin)&&url.pathname.startsWith('/api/');}catch{return false;}};
  function forget(){token='';try{sessionStorage.removeItem(storageKey);}catch{}}
  function lock(message=''){
    if(unlocked)resetReady();unlocked=false;forget();document.documentElement.classList.add('wb-locked');
    if(screen){screen.hidden=false;screen.querySelector('#wb-password').value='';screen.querySelector('#wb-login-message').textContent=message;}
  }
  function unlock(){unlocked=true;wasUnlocked=true;document.documentElement.classList.remove('wb-locked');if(screen)screen.hidden=true;readyResolve();}
  window.fetch=async(input,init={})=>{
    if(!isAPI(input))return transport(input,init);
    await ready;const response=await transport(input,{...init,headers:headersWithToken(input,init)});
    if(response.status===401)lock('접속 시간이 만료됐어. 비밀번호를 다시 입력해줘.');return response;
  };
  const lockIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/></svg>';
  async function boot(){
    screen=document.createElement('main');screen.id='wb-lock-screen';screen.setAttribute('aria-label','WB 성과리뷰 비밀번호 접속');
    screen.innerHTML='<div class="wb-login-layout"><section class="wb-login-story"><div class="wb-login-brand"><span class="wb-login-logo">W</span><div><b>WB WORKSPACE</b><small>WEAVERSMIND</small></div></div><h1>함께 보는 성과,<br><span>하나의 워크스페이스.</span></h1><p>매일의 실적부터 주간 흐름까지.<br>우리 팀의 성과를 한곳에서 확인해.</p><div class="wb-login-tags"><span>성과 분석</span><span>로우 관리</span><span>다운로드 센터</span></div></section><form class="wb-login-card"><div class="wb-login-icon">'+lockIcon+'</div><h2>WB 성과리뷰</h2><p>공유된 비밀번호를 입력하고<br>워크스페이스에 접속해줘.</p><label class="wb-login-label" for="wb-password">비밀번호</label><div class="wb-password-field"><input id="wb-password" type="password" autocomplete="current-password" placeholder="비밀번호를 입력해줘" required maxlength="256"><button id="wb-password-toggle" type="button" aria-label="비밀번호 표시" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><button id="wb-login-submit" type="submit">워크스페이스 들어가기&nbsp; →</button><p id="wb-login-message" role="alert" aria-live="polite"></p><div class="wb-login-footer">WB SALES INTELLIGENCE · TEAM WORKSPACE</div></form></div>';
    document.body.append(screen);
    const input=screen.querySelector('#wb-password'),message=screen.querySelector('#wb-login-message'),submit=screen.querySelector('#wb-login-submit');
    screen.querySelector('#wb-password-toggle').addEventListener('click',e=>{const shown=input.type==='password';input.type=shown?'text':'password';e.currentTarget.setAttribute('aria-pressed',String(shown));e.currentTarget.setAttribute('aria-label',shown?'비밀번호 숨기기':'비밀번호 표시');input.focus();});
    screen.querySelector('form').addEventListener('submit',async e=>{
      e.preventDefault();if(submit.disabled)return;submit.disabled=true;submit.textContent='확인 중…';message.textContent='';
      try{
        const response=await transport('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:input.value})});
        const body=await response.json();if(!response.ok)throw Error(body.error||'접속하지 못했어. 다시 시도해줘.');
        if(typeof body.token!=='string')throw Error('서버 응답을 확인해줘.');
        const reload=wasUnlocked;token=body.token;try{sessionStorage.setItem(storageKey,token);}catch{}
        input.value='';unlock();if(reload)location.reload();
      }catch(error){message.textContent=error instanceof TypeError?'서버에 연결할 수 없어. 잠시 후 다시 시도해줘.':error.message;input.focus();}
      finally{submit.disabled=false;submit.innerHTML='워크스페이스 들어가기&nbsp; →';}
    });
    const lockButton=document.createElement('button');lockButton.type='button';lockButton.className='wb-auth-lock';lockButton.setAttribute('aria-label','화면 잠금');lockButton.innerHTML=lockIcon+'<span>잠금</span>';
    const actions=document.querySelector('.wb-actions');if(actions)actions.append(lockButton);else{lockButton.classList.add('wb-auth-floating');document.body.append(lockButton);}
    lockButton.addEventListener('click',async()=>{try{await transport('/api/auth/logout',{method:'POST',headers:headersWithToken('/api/auth/logout')});}catch{}finally{lock();input.focus();}});
    // Local-server downloads also need the bearer token. Pages' API bridge
    // already handles its links and prevents the event, so it stays in control.
    document.addEventListener('click',async event=>{
      if(event.defaultPrevented)return;const a=event.target.closest?.('a[href]');if(!a)return;
      let url;try{url=new URL(a.href,location.href);}catch{return;}
      if(!isAPI(url.href)||!url.pathname.startsWith('/api/downloads/'))return;
      event.preventDefault();if(a.dataset.wbDownloading)return;a.dataset.wbDownloading='true';a.setAttribute('aria-busy','true');
      const status=document.querySelector('[role="status"]');if(status)status.textContent='파일을 준비하고 있어…';
      try{
        const r=await window.fetch(a.href,{cache:'no-store'});if(!r.ok)throw Error(r.status===401?'먼저 비밀번호를 입력해줘.':'다운로드 응답 '+r.status);
        const header=r.headers.get('Content-Disposition')||'',utf8=header.match(/filename\*=UTF-8''([^;]+)/i),plain=header.match(/filename="([^"]+)"/i);
        const filename=utf8?decodeURIComponent(utf8[1]):plain?plain[1]:'WB_download';
        const objectURL=URL.createObjectURL(await r.blob()),link=document.createElement('a');link.href=objectURL;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(objectURL),30000);if(status)status.textContent=filename+' 다운로드 완료';
      }catch(error){if(status)status.textContent='다운로드 실패: '+error.message;}
      finally{delete a.dataset.wbDownloading;a.removeAttribute('aria-busy');}
    },true);
    if(token){try{const r=await transport('/api/auth/session',{headers:headersWithToken('/api/auth/session')});if(r.ok){unlock();return;}}catch{message.textContent='서버에 연결할 수 없어. 잠시 후 다시 시도해줘.';}forget();}
    input.focus();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
