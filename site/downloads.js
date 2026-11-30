'use strict';
(() => {
  const $=selector=>document.querySelector(selector);
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const size=bytes=>bytes>=1024**3?(bytes/1024**3).toFixed(2)+' GB':bytes>=1024**2?(bytes/1024**2).toFixed(1)+' MB':bytes>=1024?(bytes/1024).toFixed(1)+' KB':bytes+' B';
  const icon='<svg class="wb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>';
  let metadata=null,busy=false,exporting=false;
  function status(text,error=false){$('#status').textContent=text;$('#status').classList.toggle('error',error);}
  function renderFiles(){
    const query=$('#search').value.trim().toLowerCase(),kind=$('#kind').value,source=$('#source').value;
    const files=(metadata?.files||[]).filter(f=>(!kind||f.kind===kind)&&(!source||f.source===source)&&(!query||`${f.filename} ${f.date} ${f.kind}`.toLowerCase().includes(query)));
    $('#fileCount').textContent=files.length;
    $('#fileList').innerHTML=files.length?files.map(f=>'<tr><td class="filename" title="'+escape(f.filename)+'">'+escape(f.filename)+'<small>'+escape(f.description||(f.archivedAt||f.uploadedAt||f.modifiedAt.slice(0,10)))+'</small></td><td><span class="source-tag '+(f.source==='initial'?'initial':'')+'">'+escape(f.sourceLabel||'업로드 원본')+'</span></td><td><span class="kind-tag">'+escape(f.kind)+'</span></td><td>'+escape(f.date||'—')+'</td><td class="size">'+size(f.bytes)+'</td><td class="action"><a class="file-download" href="/api/downloads/raw/'+encodeURIComponent(f.id)+'" aria-label="'+escape(f.filename)+' 다운로드" title="원본 받기">'+icon+'</a></td></tr>').join(''):'<tr><td colspan="6" class="empty">'+(metadata?.totalFiles?'검색 조건에 맞는 원본이 없어.':'아직 보관된 데이터가 없어.')+'</td></tr>';
  }
  async function refresh(){
    if(busy)return;busy=true;$('#refresh').disabled=true;
    try{const r=await fetch('/api/downloads',{cache:'no-store'});const d=await r.json();if(!r.ok)throw new Error(d.error||'목록을 불러오지 못했어');metadata=d;
      $('#latest').textContent=(d.latest||'—')+' 데이터 기준';$('#performanceDate').textContent=(d.latest||'—')+'까지 반영';$('#archiveCount').textContent='초기 '+(d.initialFiles||0).toLocaleString()+'개 · 업로드 '+(d.uploadedFiles??d.totalFiles).toLocaleString()+'개';$('#archiveBytes').textContent=size(d.totalBytes);
      $('#downloadPerformance').disabled=!d.performanceReady||exporting;
      const all=$('#downloadAll');all.classList.toggle('disabled',!d.totalFiles);all.setAttribute('aria-disabled',String(!d.totalFiles));if(d.totalFiles)all.href='/api/downloads/raw.zip';else all.removeAttribute('href');
      const selected=$('#kind').value;$('#kind').innerHTML='<option value="">전체 종류</option>'+[...new Set(d.files.map(f=>f.kind))].map(k=>'<option value="'+escape(k)+'">'+escape(k)+'</option>').join('');if([...$('#kind').options].some(o=>o.value===selected))$('#kind').value=selected;
      $('#connectionStatus').textContent='데이터 연결됨';renderFiles();status('마지막 계산 반영 '+new Date(d.calcAt).toLocaleString('ko-KR')+' · 다운로드할 때 최신 결과를 받아.');
    }catch(e){status('불러오기 실패: '+e.message,true);$('#connectionStatus').textContent='연결 확인 필요';}
    finally{busy=false;$('#refresh').disabled=false;}
  }
  $('#downloadPerformance').addEventListener('click',async()=>{
    if(exporting)return;exporting=true;const button=$('#downloadPerformance'),label=button.querySelector('span');button.disabled=true;label.textContent='엑셀 만드는 중…';
    try{const r=await fetch('/api/downloads/performance.xlsx',{cache:'no-store'});if(!r.ok){let message='성과표 생성에 실패했어';try{message=(await r.json()).error||message;}catch{}throw new Error(message);}const blob=await r.blob(),header=r.headers.get('Content-Disposition')||'',match=header.match(/filename\*=UTF-8''([^;]+)/i);const filename=match?decodeURIComponent(match[1]):'WB_성과표.xlsx';const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);status('성과표 다운로드를 시작했어. 브라우저의 다운로드 목록에서 확인해줘.');
    }catch(e){status(e.message,true);}finally{exporting=false;button.disabled=!metadata?.performanceReady;label.textContent='성과표 받기';}
  });
  $('#refresh').addEventListener('click',refresh);$('#search').addEventListener('input',renderFiles);$('#kind').addEventListener('change',renderFiles);$('#source').addEventListener('change',renderFiles);refresh();
})();
