'use strict';
// Calendar data is explicit: do not infer holidays from Excel cell fill colours.
// Sources: KASI calendarData?year=2024/2025/2026; MPM announcements below.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.WBHolidays=api;})(globalThis,()=>{
  const calendar={};
  const add=(year,dates,name)=>dates.split(' ').forEach(d=>calendar[year+'-'+d]=name);
  for(const year of [2024,2025,2026]){
    add(year,'01-01','신정');add(year,'03-01','삼일절');add(year,'05-05','어린이날');
    add(year,'06-06','현충일');add(year,'08-15','광복절');add(year,'10-03','개천절');add(year,'10-09','한글날');add(year,'12-25','성탄절');
  }
  add(2024,'02-09 02-10 02-11','설 연휴');add(2024,'02-12','설 대체공휴일');
  add(2024,'04-10','국회의원 선거');add(2024,'05-06','어린이날 대체공휴일');add(2024,'05-15','부처님오신날');
  add(2024,'09-16 09-17 09-18','추석 연휴');add(2024,'10-01','국군의 날 임시공휴일');
  add(2025,'01-27','임시공휴일');add(2025,'01-28 01-29 01-30','설 연휴');add(2025,'03-03','삼일절 대체공휴일');
  add(2025,'05-05','어린이날 · 부처님오신날');add(2025,'05-06','부처님오신날 대체공휴일');add(2025,'06-03','대통령 선거');
  add(2025,'10-05 10-06 10-07','추석 연휴');add(2025,'10-08','추석 대체공휴일');
  add(2026,'02-16 02-17 02-18','설 연휴');add(2026,'03-02','삼일절 대체공휴일');
  // MPM 2026-04-29, newsPressRelease cntId=4250: both became public holidays in 2026.
  add(2026,'05-01','노동절');add(2026,'07-17','제헌절');
  add(2026,'05-24','부처님오신날');add(2026,'05-25','부처님오신날 대체공휴일');add(2026,'06-03','지방선거');
  add(2026,'08-17','광복절 대체공휴일');add(2026,'09-24 09-25 09-26','추석 연휴');add(2026,'10-05','개천절 대체공휴일');
  const info=date=>{
    const parsed=new Date(date+'T00:00:00Z'),day=parsed.getUTCDay();
    const supported=/^202[456]-\d\d-\d\d$/.test(date);
    return {day,weekday:['일','월','화','수','목','금','토'][day]||'',name:calendar[date]||'',public:!!calendar[date],weekend:day===0||day===6,supported};
  };
  const label=date=>date?date+' ('+info(date).weekday+')':'조회할 휴일 없음';
  const filter=(days,type='all',read=null)=>days.filter(d=>{const i=info(d.date);if(read&&!['G','H','I','K','O','Q'].some(c=>{const n=read(c,d);return typeof n==='number'&&Number.isFinite(n)&&n>0;}))return false;return type==='saturday'?i.day===6:type==='sunday'?i.day===0:type==='public'?i.public:i.weekend||i.public;});
  function context(days,date,type,read,activityOnly=false){
    const list=filter(days,type,activityOnly?read:null),idx=list.findIndex(d=>d.date===date);
    const month=list.filter(d=>d.date.slice(0,7)===date.slice(0,7)&&d.date<=date);
    // Unknown/error cells remain unknown; never replace missing data with zero.
    const sum=col=>{const nums=month.map(d=>read(col,d));return !nums.length||nums.some(n=>typeof n!=='number'||!Number.isFinite(n))?null:nums.reduce((a,b)=>a+b,0);};
    const db=sum('G'),contracts=sum('K');
    return {previous:idx>0?list[idx-1]:null,month,db,contracts,ratio:db>0&&contracts!==null?contracts/db:null,recent:idx<0?[]:list.slice(Math.max(0,idx-7),idx+1)};
  }
  return Object.freeze({info,label,filter,context,calendar:Object.freeze(calendar)});
});
