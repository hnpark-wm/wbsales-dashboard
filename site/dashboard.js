'use strict';
(() => {
  const $ = s => document.querySelector(s);
  const name = n => { let s=''; for(; n; n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s; return s; };
  const number = s => [...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
  const escape = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const categories = [['핵심 성과','G','X'],['상품별','Y','BQ'],['센터별','BR','CZ'],['매체별','DA','GV'],['매체 부재','GW','HH'],['센터 부재','HI','IB'],['불량','IC','IV'],['재콜·오토콜','IW',null]];
  let sheet, cells, values, data, days=[], selected='', active=0, descriptors=[], refreshing=false, mode='day';
  const value = a => { const c=cells.get(a); return c?.[3] ? (values.has(a)?values.get(a):null) : c?.[1]; };
  let view=location.hash==='#holiday'?'holiday':'all', holidayFilter='all', activityOnly=true;
  const savedViews={};
  const holidayDays=()=>WBHolidays.filter(days,holidayFilter,activityOnly?(col,day)=>value(col+day.row):null);
  const periodList = () => view==='holiday'?holidayDays():mode==='day'?days:(data.periods?.[mode]||[]);
  const selectedEntry = () => periodList().find(p=>(p.key||p.date)===selected);
  const currentRow = () => mode==='day'?selectedEntry()?.row:days.find(d=>d.date===selectedEntry()?.to)?.row;
  const entryValue = (col,entry=selectedEntry()) => !entry?null:mode==='day'?value(col+entry.row):entry.values[col];
  function format(v,a) {
    if(v===null||v===undefined||v==='')return '—';
    if(typeof v==='object')return v.err||v.error||'계산 오류';
    if(typeof v==='string'&&v.startsWith('#'))return v;
    const fmt=sheet.styles[cells.get(a)?.[2]]?.fmt||'General';
    return typeof v==='number'&&Number.isInteger(v)&&fmt==='General'?v.toLocaleString('ko-KR'):xlFormat(v,fmt);
  }
  const formatted = col => format(entryValue(col),col+currentRow());
  async function get(url) { const r=await fetch(url,{cache:'no-store'}); if(!r.ok)throw new Error('데이터 응답 '+r.status); return r.json(); }
  function describe() {
    const secondary=new Set(['실 계약수','실 계약률','실계약률','비중','부재수','부재율','불량','불량수','불량율','재콜비중','보류율']);
    categories.forEach(([category,start,end],index)=>{
      let group='';
      for(let n=number(start);n<=(end?number(end):sheet.maxCol);n++){
        const c=name(n);
        let label=String(value(c+'2')??'').trim(),sub=String(value(c+'1')??'').trim();
        if(index===0){const core={M:'접수시도 대비 실 계약 비중',P:'보류 비중',R:'당일취소 비중',U:'돈영 보류율',W:'기기 보류율'};label=core[c]||label;sub='';}
        if(!label)continue;
        if(!secondary.has(label))group=label;
        descriptors.push({col:c,label,category,index,group:index===0||group===label?'':group,sub});
      }
    });
    $('#tabs').innerHTML=categories.map(([title],i)=>`<button role="tab" id="tab${i}" aria-controls="metrics" aria-selected="${i===active}" data-tab="${i}">${title}</button>`).join('');
    $('#tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(!b)return;active=+b.dataset.tab;$('#search').value='';renderMetrics();});
  }
  function fillPeriods(anchor) {
    const list=periodList();
    if(!list.length){selected='';$('#date').innerHTML='<option>해당 휴일 없음</option>';return;}
    if(anchor)selected=(mode==='day'?list.find(p=>p.date===anchor):list.find(p=>p.start<=anchor&&p.end>=anchor))?.key|| (mode==='day'?list.find(p=>p.date===anchor)?.date:undefined)||'';
    if(!list.some(p=>(p.key||p.date)===selected))selected=list.at(-1).key||list.at(-1).date;
    $('#date').innerHTML=[...list].reverse().map(p=>{const key=p.key||p.date;return `<option value="${key}" ${key===selected?'selected':''}>${escape(view==='holiday'?WBHolidays.label(p.date):p.label||p.date)}${mode!=='day'&&!p.complete?(p.end>data.latest?' (진행 중)':' (일부 기간)'):''}</option>`;}).join('');
    $('#dateLabel').textContent=view==='holiday'?'조회 휴일':mode==='day'?'조회 날짜':mode==='week'?'조회 주차':'조회 월';
    $('#date').setAttribute('aria-label',$('#dateLabel').textContent);
    $('#periodModes').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.mode===mode));b.disabled=b.dataset.mode!=='day'&&!data.periods?.[b.dataset.mode]?.length;});
  }
  function showDetail(col,title) {
    const entry=selectedEntry(),a=col+currentRow();
    $('#detailTitle').textContent=title;
    $('#detailValue').textContent=formatted(col);
    if(mode==='day') {
      $('#detailSource').textContent=`${selected} · 성과표 ${a}`;
      $('#formula').textContent=cells.get(a)?.[3]?'='+cells.get(a)[3]:'이 날짜는 원본 성과표에 저장된 값이야. 해당 셀에 수식은 없어.';
      $('#detailNote').textContent='성과표의 계산 결과를 그대로 표시해. 기간별 조회에서는 비율의 분자와 분모를 각각 합쳐 다시 계산해.';
    } else {
      const base=entry.ratioBases[col],rule=data.periods.rules[col];
      $('#detailSource').textContent=`${entry.label} · 실제 집계 ${entry.from} ~ ${entry.to} (${entry.days}일)`;
      $('#formula').textContent=entry.notes[col]|| (base?`기간 분자 합계 ${base.numerator.toLocaleString('ko-KR',{maximumFractionDigits:6})} ÷ 기간 분모 합계 ${base.denominator.toLocaleString('ko-KR',{maximumFractionDigits:6})}\n\n대표 일별 수식: =${rule}\n각 날짜의 수식에 정의된 분자와 분모를 각각 합산해.`:`성과표 ${col}열의 일별 값 ${entry.days}일 합계\n${entry.from} ~ ${entry.to}\n원본의 주간·월간 합계 행은 다시 더하지 않아.`);
      $('#detailNote').textContent=entry.complete?'건수는 일별 합계, 비율은 합산 분자 ÷ 합산 분모야. 일별 비율을 단순 평균하지 않아.':`이 기간은 ${entry.to}까지 확인된 ${entry.days}일만 집계했어. 이후 날짜를 0으로 채우지 않아.`;
    }
    $('#detail').showModal();
  }
  const icon = key => '<svg class="icon" aria-hidden="true"><use href="#i-'+key+'"/></svg>';
  function sparkline(col) {
    const subset=periodList().filter(p=>(p.key||p.date)<=selected).slice(-10);
    const nums=subset.map(p=>entryValue(col,p));
    const valid=nums.filter(n=>typeof n==='number'&&Number.isFinite(n));
    if(!valid.length)return '';
    const max=Math.max(1,...valid),min=Math.min(0,...valid);
    let d='',newPart=true;
    nums.forEach((n,i)=>{if(typeof n!=='number'||!Number.isFinite(n)){newPart=true;return;}const x=2+i*48/Math.max(1,nums.length-1),y=22-18*(n-min)/(max-min);d+=(newPart?'M':'L')+x.toFixed(1)+','+y.toFixed(1)+' ';newPart=false;});
    return '<svg class="spark" viewBox="0 0 52 26" aria-hidden="true"><path d="'+d+'" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function renderSummary() {
    const items=[['G','DB수',null,'db'],['H','접수시도',null,'phone'],['I','일 계약수','J','check'],['K','실 계약수','L','chart'],['O','보류','P','clock'],['Q','당일취소','R','close']];
    const list=periodList(),index=list.findIndex(p=>(p.key||p.date)===selected),previous=list[index-1];
    const comparison=view==='holiday'?`직전 ${holidayFilter==='saturday'?'토요일':holidayFilter==='sunday'?'일요일':holidayFilter==='public'?'공휴일':'휴일'} 대비 · ${previous?previous.date.slice(5).replace('-','/'):''}`:mode==='day'?'직전 날짜 대비':mode==='week'?'직전 주차 대비':'직전 월 대비';
    $('#summary').innerHTML=items.map(([c,title,rate,key])=>{
      const current=entryValue(c),prev=previous?entryValue(c,previous):null;
      const partial=mode!=='day'&&(!selectedEntry()?.complete||!previous?.complete);
      let delta=partial?'일부 기간':'비교 없음',direction='',hasDelta=false;
      if(!partial&&typeof current==='number'&&Number.isFinite(current)&&typeof prev==='number'&&Number.isFinite(prev)){
        const difference=current-prev;direction=difference>0?(['O','Q'].includes(c)?'warn':'up'):difference<0?(['O','Q'].includes(c)?'up':'down'):'';hasDelta=true;
        delta=(difference>0?'↗ +':difference<0?'↘ −':'')+Math.abs(difference).toLocaleString('ko-KR',{maximumFractionDigits:2})+'건';
      }
      return '<button class="kpi" data-col="'+c+'" data-title="'+title+'"><span class="kpi-top"><small>'+title+(mode==='day'?'':' 합계')+'</small><span class="kpi-icon">'+icon(key)+'</span></span><strong>'+escape(formatted(c))+'</strong><em class="kpi-rate">'+(rate?escape(value(rate+'2'))+' '+escape(formatted(rate)):mode==='day'?'선택 날짜 기준':'선택 기간 합계')+'</em><span class="kpi-bottom"><span class="delta-block"><span class="delta '+direction+'">'+delta+'</span><span class="delta-label">'+(hasDelta?comparison:partial?'전체 기간 비교 제외':'이전 데이터 없음')+'</span></span>'+sparkline(c)+'</span></button>';
    }).join('');
  }
  function chart(target,col,color) {
    const list=periodList(),limit=mode==='day'?30:12,subset=list.filter(p=>(p.key||p.date)<=selected).slice(-limit);
    const nums=subset.map(p=>{const v=entryValue(col,p);return typeof v==='number'&&Number.isFinite(v)?v:null;});
    const max=Math.max(1,...nums.filter(v=>v!==null))*1.15;
    const count=nums.length,plotW=530,left=43,baseline=165,plotH=145;
    const points=nums.map((n,i)=>n===null?null:[left+(i+.5)*plotW/Math.max(1,count),baseline-plotH*n/max]);
    const grid=[0,1,2,3].map(i=>{const y=baseline-plotH*i/3;return '<line x1="'+left+'" y1="'+y+'" x2="577" y2="'+y+'" stroke="#edf0f5" stroke-dasharray="3 4"/><text x="0" y="'+(y+3)+'" fill="#a5aebe" font-size="10" font-family="Segoe UI,sans-serif">'+Math.round(max*i/3).toLocaleString()+'</text>';}).join('');
    const titleAt = i => escape((subset[i].label||subset[i].date)+(subset[i].complete===false?' (일부 기간)':'')+': '+format(nums[i],col+currentRow()));
    let graphic='';
    if(col==='G'){
      const width=Math.max(3,Math.min(27,plotW/Math.max(1,count)*.47));
      graphic=points.map((p,i)=>p?'<rect data-bar="true" x="'+(p[0]-width/2)+'" y="'+p[1]+'" width="'+width+'" height="'+Math.max(0,baseline-p[1])+'" rx="2.5" fill="'+(i===count-1?'#7763db':'#b4a9ed')+'"><title>'+titleAt(i)+'</title></rect>':'').join('');
    }else{
      const segments=[];let segment=[];
      for(const p of points){if(p)segment.push(p);else if(segment.length){segments.push(segment);segment=[];}}if(segment.length)segments.push(segment);
      graphic=segments.map(s=>{const line='M'+s.map(p=>p.join(',')).join(' L');const area=line+' L'+s.at(-1)[0]+','+baseline+' L'+s[0][0]+','+baseline+' Z';return '<path d="'+area+'" fill="#f0f7f7"/><path d="'+line+'" fill="none" stroke="#55939b" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>';}).join('');
      graphic+=points.map((p,i)=>p?'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+(i===count-1?'3.7':'2.2')+'" fill="'+(i===count-1?'#55939b':'white')+'" stroke="#55939b" stroke-width="1.3"><title>'+titleAt(i)+'</title></circle>':'').join('');
    }
    const trendLabel=view==='holiday'?'선택일까지 최근 30개 휴일':mode==='day'?'선택일까지 최근 30일':mode==='week'?'선택 주까지 최근 12주':'선택 월까지 최근 12개월';
    $(col==='G'?'#dbTrendLabel':'#contractTrendLabel').textContent=trendLabel;
    $(col==='G'?'#dbChartValue':'#contractChartValue').textContent=formatted(col);
    const label=p=>p?(view==='holiday'?WBHolidays.label(p.date):p.label||p.date):'';
    $(target).innerHTML='<svg viewBox="0 0 585 185" role="img" aria-label="'+(col==='G'?'DB수':'실 계약수')+' '+trendLabel+'">'+grid+graphic+'</svg><div class="chartlabels"><span>'+escape(label(subset[0]))+'</span><span>'+escape(label(subset.at(-1)))+'</span></div>';
  }
  function renderMetrics() {
    if(!selectedEntry())return;
    const query=$('#search').value.trim().toLowerCase();
    const list=descriptors.filter(d=>query?`${d.category} ${d.group} ${d.label} ${d.sub}`.toLowerCase().includes(query):d.index===active);
    $('#metricCount').textContent=list.length+'개 지표';
    $('#analysisTitle').textContent=query?'검색 결과':categories[active][0];
    document.querySelectorAll('[data-section]').forEach(b=>b.setAttribute('aria-pressed',String(!query&&+b.dataset.section===active)));
    $('#tabs').querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-selected',String(!query&&i===active)));
    $('#metrics').setAttribute('aria-labelledby',query?'search':'tab'+active);
    $('#metrics').innerHTML=list.length?list.map(d=>{const note=mode==='day'?'':selectedEntry().notes[d.col];return `<button class="metric" aria-label="${escape([d.group,d.sub,d.label].filter(Boolean).join(' · '))} ${escape(formatted(d.col))}" data-col="${d.col}" data-title="${escape([d.group,d.sub,d.label].filter(Boolean).join(' · '))}" ${note?`title="${escape(note)}"`:''}><small>${escape(d.category)}${d.sub?' / '+escape(d.sub):''}</small><span>${escape([d.group,d.label].filter(Boolean).join(' · '))}</span><strong>${escape(formatted(d.col))}</strong>${note?'<small class="metric-note">집계 기준 확인 ↗</small>':''}</button>`;}).join(''):'<div class="empty">일치하는 지표가 없어. 다른 검색어를 입력해줘.</div>';
  }
  function setView(next) {
    if(!data)return;
    savedViews[view]={mode,selected};view=next;
    const saved=savedViews[view];mode=view==='holiday'?'day':saved?.mode||'day';
    selected=saved?.selected||selected;fillPeriods();render();
    history.replaceState(null,'',view==='holiday'?'#holiday':location.pathname+location.search);
  }
  function renderHoliday() {
    const on=view==='holiday';
    document.body.classList.toggle('holiday-view',on);
    $('#periodModes').hidden=on;$('#holidayFilterControl').hidden=!on;$('#holidayActivityControl').hidden=!on;
    $('#holidayHero').hidden=!on;$('#holidayHistory').hidden=!on;
    $('#viewTitle').textContent=on?'휴일 성과':'성과 개요';
    $('#summaryTitle').textContent=on?'휴일 주요 실적':'주요 실적';
    document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));
    $('.holiday-nav').setAttribute('aria-current',on?'page':'false');
    if(!on)return;
    if(!selectedEntry()){$('#holidayHero').innerHTML='<div class="holiday-intro"><h2>조회 가능한 휴일이 없어</h2><p>실적 필터를 해제하거나 다른 휴일 구분을 선택해줘.</p></div>';$('#holidayHistory').innerHTML='';return;}
    const ctx=WBHolidays.context(days,selected,holidayFilter,(col,day)=>value(col+day.row),activityOnly);
    const num=v=>v===null?'—':v.toLocaleString('ko-KR',{maximumFractionDigits:1});
    const info=WBHolidays.info(selected);
    const before=ctx.previous?WBHolidays.label(ctx.previous.date):'이전 휴일 데이터 없음';
    $('#holidayHero').innerHTML='<div class="holiday-intro"><div class="eyebrow">HOLIDAY PERFORMANCE</div><div class="holiday-headline"><h2>'+escape(WBHolidays.label(selected))+'</h2><span class="holiday-tag">'+escape(info.name||info.weekday+'요일')+'</span></div><p>직전 비교 <b>'+escape(before)+'</b></p><span class="holiday-orbit" aria-hidden="true">✦</span></div><div class="holiday-month"><div class="holiday-month-title">'+selected.slice(0,7).replace('-','년 ')+'월 · 선택일까지 휴일 누계</div><div class="holiday-month-stats"><div><small>집계 휴일</small><strong>'+ctx.month.length+'<em>일</em></strong></div><div><small>DB 유입</small><strong>'+num(ctx.db)+'<em>건</em></strong></div><div><small>실 계약</small><strong>'+num(ctx.contracts)+'<em>건</em></strong></div><div><small>DB 대비 실 계약</small><strong>'+(ctx.ratio===null?'—':(ctx.ratio*100).toFixed(1))+'<em>%</em></strong></div></div><p>현재 휴일·실적 필터 적용 · DB 대비 실 계약 = 실 계약 합계 ÷ DB 합계</p></div>';
    const rows=ctx.recent.slice().reverse().map(d=>'<tr'+(d.date===selected?' class="selected-holiday"':'')+'><th scope="row"><button data-holiday-date="'+d.date+'">'+escape(WBHolidays.label(d.date))+'</button></th><td>'+escape(WBHolidays.info(d.date).name||'주말')+'</td>'+['G','I','K','L'].map(c=>'<td>'+escape(format(value(c+d.row),c+d.row))+'</td>').join('')+'</tr>').join('');
    $('#holidayHistory').innerHTML='<div class="panel-heading"><div><h2>휴일별 성과 비교</h2><p>선택일까지 최근 8개 휴일 · 날짜를 누르면 상세 조회</p></div><span class="holiday-table-badge">HOLIDAY ONLY</span></div><div class="holiday-table-scroll"><table><thead><tr><th>날짜</th><th>구분</th><th>DB수</th><th>일 계약</th><th>실 계약</th><th>실 계약률</th></tr></thead><tbody>'+rows+'</tbody></table></div><details class="holiday-basis"><summary>휴일 기준 및 비교 방식</summary><p>토·일요일 + 공휴일(대체·임시공휴일 포함). 2024~2026년 달력을 지원해. 근로자의 날은 2024·2025년에는 기본 공휴일에 포함하지 않았어. 회사 자체 휴무일은 별도 기준이 필요해. 선택한 구분 안에서 직전 데이터가 있는 휴일과 비교하며, 실적 필터를 끄면 0건인 날짜도 포함해. ‘실적 있음’은 DB·접수시도·일 계약·실 계약·보류·취소 중 양수인 값이 있는 날짜야. 배정 DB만으로도 포함될 수 있어 실제 근무를 확정하는 기준은 아니야.</p><p><a href="https://astro.kasi.re.kr/kor/life/post/calendarData?year=2026" target="_blank" rel="noopener">한국천문연구원 달력자료 ↗</a> · <a href="https://www.mpm.go.kr/mpm/comm/newsPress/newsPressRelease/?boardId=bbs_0000000000000029&amp;mode=view&amp;cntId=4250" target="_blank" rel="noopener">2026년 추가 공휴일 기준 ↗</a></p></details>';
  }
  function render() {
    renderHoliday();
    const entry=selectedEntry();if(!entry){$('#summary').innerHTML='<p class="empty">이 구분에 해당하는 휴일 데이터가 없어.</p>';$('#metrics').innerHTML='';$('#dbChart').innerHTML='';$('#contractChart').innerHTML='';$('#dbChartValue').textContent='—';$('#contractChartValue').textContent='—';$('#metricCount').textContent='0개 지표';$('#periodInfo').textContent='조회 가능한 휴일 없음';return;}
    $('#periodInfo').textContent=view==='holiday'?'토·일요일 + 공휴일 · '+(activityOnly?'실적 있는 날짜끼리 비교 (근무 확정 아님)':'실적 없는 날짜도 포함'):mode==='day'?`${selected} 일별 실적`:`집계 ${entry.from} ~ ${entry.to} · ${entry.days}일${entry.complete?'':' · '+(entry.end>data.latest?'진행 중인 기간':'일부 날짜만 있는 기간')} · 비율은 합산 분모 기준`;
    renderSummary();chart('#dbChart','G','#218969');chart('#contractChart','K','#4b79bb');renderMetrics();
  }
  async function refresh() {
    if(refreshing)return;refreshing=true;$('#refresh').disabled=true;
    try {
      if(!sheet){sheet=await get('/api/sheet');cells=new Map(sheet.cells.map(c=>[c[0],c]));}
      const next=await get('/api/values');values=new Map(next.values);data=next;
      days=[];const seen=new Set();
      for(let row=3;row<=sheet.maxRow;row++){
        const n=value('F'+row);
        if(typeof n!=='number'||n<40000||n>60000||!Number.isInteger(n)||seen.has(n))continue;
        const date=new Date((n-25569)*864e5).toISOString().slice(0,10);
        if(data.latest&&date>data.latest)continue;
        seen.add(n);days.push({row,date});
      }
      days.sort((a,b)=>a.date.localeCompare(b.date));
      if(!days.length)throw new Error('표시할 날짜가 없어');
      if(!periodList().length)mode='day';
      fillPeriods();if(!descriptors.length)describe();render();
      $('#status').textContent='마지막 업데이트 '+new Date(data.calcAt).toLocaleString('ko-KR',{month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · 자동 동기화';
      $('#dataFreshness').textContent=(data.latest||'—')+' 데이터 기준';
      $('#connectionStatus').textContent='데이터 연결됨';
    } catch(e){$('#connectionStatus').textContent='연결 확인 필요';$('#status').textContent='불러오기 실패: '+e.message+' · 새로고침으로 다시 시도해줘.';}
    finally{refreshing=false;$('#refresh').disabled=false;}
  }
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  $('.holiday-nav').addEventListener('click',e=>{e.preventDefault();setView('holiday');$('#overview').scrollIntoView();});
  $('.overview-link').addEventListener('click',e=>{e.preventDefault();setView('all');$('#overview').scrollIntoView();});
  $('#holidayActivity').addEventListener('change',e=>{activityOnly=e.target.checked;fillPeriods();render();});
  $('#holidayFilter').addEventListener('change',e=>{holidayFilter=e.target.value;fillPeriods();render();});
  $('#holidayHistory').addEventListener('click',e=>{const b=e.target.closest('[data-holiday-date]');if(b){selected=b.dataset.holidayDate;fillPeriods();render();$('#overview').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}});
  $('#periodModes').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(!b||b.disabled||b.dataset.mode===mode)return;const anchor=mode==='day'?selected:selectedEntry()?.to;mode=b.dataset.mode;fillPeriods(anchor);render();});
  $('#date').addEventListener('change',e=>{selected=e.target.value;render();});
  $('#search').addEventListener('input',renderMetrics);$('#refresh').addEventListener('click',refresh);
  for(const selector of ['#summary','#metrics'])$(selector).addEventListener('click',e=>{const b=e.target.closest('[data-col]');if(b)showDetail(b.dataset.col,b.dataset.title);});
  document.querySelectorAll('[data-section]').forEach(b=>b.addEventListener('click',()=>{active=+b.dataset.section;$('#search').value='';renderMetrics();$('#explore').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});}));
  $('#close').addEventListener('click',()=>$('#detail').close());
  setInterval(()=>{if(!document.hidden&&!$('#detail').open)refresh();},60000);
  refresh();
})();
