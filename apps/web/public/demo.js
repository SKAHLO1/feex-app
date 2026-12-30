const $=s=>document.querySelector(s)
function scenario(full){
 $('#short').setAttribute('aria-pressed',!full)
 $('#full').setAttribute('aria-pressed',full)
 $('#value').textContent=full?'154.50 USDC':'102.50 USDC'
 $('.track').innerHTML=['Wallet confirmed','USDC received',full?'Amount matched':'0.50 USDC short',full?'Card funded':'Card on hold'].map((t,j)=>{
 const state=full||j<2?'ok':j===2?'hold':'wait'
 return '<div class="'+state+'"><em><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+({ok:'M5 12l5 5L20 7',hold:'M12 5v9m0 4v.1',wait:'M12 5v7l4 2'})[state]+'"/></svg></em>'+t+'</div>'
 }).join('')
 $('.bottom a').href=full?'#T':'#B'
}
$('#short').onclick=()=>scenario(false)
$('#full').onclick=()=>scenario(true)
scenario(false)
const usd=c=>'$'+(c/100).toFixed(2)
let historyItems=[]
try{historyItems=JSON.parse(localStorage.feexTopups||'[]').filter(n=>Number.isInteger(n)&&n>=1000&&n<=1000000)}catch{}
function refresh(){
 const sum=historyItems.reduce((s,n)=>s+n,0)
 $('#balance').textContent=usd(28400+sum)
 document.querySelectorAll('.new').forEach(x=>x.innerHTML=sum?'<a class="row" href="#history">Demo top-ups<b>+'+usd(sum)+'</b> ›</a>':'')
 $('#log').innerHTML=historyItems.map(n=>'<div class="row">Demo top-up<b>+'+usd(n)+'</b></div>').join('')||'No demo top-ups yet.'
 $('#reset').disabled=!sum
 try{localStorage.feexTopups=JSON.stringify(historyItems)}catch{}
}
refresh()
$('#reset').onclick=()=>{historyItems=[];refresh()}
function calculate(){
 let n=Math.round($('#amount').valueAsNumber*100), fee=Math.round(n*3/100)
 $('#quote').innerHTML=$('#amount').checkValidity()?'<dl><div><dt>Fee</dt><dd>'+usd(fee)+'</dd></div><div><dt>Total</dt><dd>'+((n+fee)/100).toFixed(2)+' USDC</dd></div><div><dt>New balance</dt><dd>'+usd(n+Math.round(parseFloat($('#balance').textContent.slice(1))*100))+'</dd></div></dl>':'Enter $10 to $10,000 with up to two decimal places.'
 return n
}
$('#amount').oninput=calculate
$('#calc').onsubmit=e=>{e.preventDefault();if(location.hash!=='#Q'||$('#calc button').disabled)return;$('#calc button').disabled=true;historyItems.unshift(calculate());refresh();location.hash='history'}
function navigate(){
 window.scrollTo(0,0)
 const current=document.getElementById(location.hash.slice(1))||$('#home')
 const title=current.querySelector('h1')
 document.title='Feex — '+title.innerText.replaceAll('\n',' ')
 title.tabIndex=-1;title.focus({preventScroll:true})
 if(current.id==='Q'){$('#calc button').disabled=false;calculate()}
}
window.addEventListener('hashchange',navigate)
navigate()
function save(name,body,type){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('#receipt').onclick=()=>save('Feex-case.txt','Feex demo\n'+$('#R main').innerText.split('View Payment')[0],'text/plain')
$('#calendar').onclick=()=>save('Feex-renewals.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Feex//Demo//EN',...['GitHub $4','Figma $16'].flatMap((t,j)=>['BEGIN:VEVENT','UID:feex-demo-'+j+'@feex.example','DTSTAMP:20261229T120000Z','DTSTART;VALUE=DATE:202701'+(22+j*5),'SUMMARY:Feex demo renewal '+t,'END:VEVENT']),'END:VCALENDAR',''].join('\r\n'),'text/calendar')
function redirectLookup(){if(location.hash==='#check')location.replace('/check')}
window.addEventListener('hashchange',redirectLookup)
redirectLookup()
