const $ = s => document.querySelector(s);
const modal = $('#modal');
const content = $('#content');
const samples = [
 ['headphones','Studio headphones','Found','Electronics','Central Library','Black over-ear headphones with padded ear cups.'],
 ['bag','Canvas backpack','Lost','Bags','North Quad','A green everyday backpack with two shoulder straps.'],
 ['camera','Mirrorless camera','Found','Electronics','Arts Building','Black digital camera with a lens and neck strap.'],
 ['watch','Analog wristwatch','Lost','Accessories','Student Union','A round watch face on a leather band.'],
 ['glasses','Sunglasses','Found','Accessories','West Courtyard','Dark frames with tinted lenses.']
].map(([img,name,type,category,place,desc],i)=>({id:'RT–00'+(i+1),img,name,type,category,place,desc}));
const key = 'retrace.reports.v1';
const escapeHTML = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let mine = [];
try { const saved=JSON.parse(localStorage.getItem(key)||'[]'); if(Array.isArray(saved)) mine=saved; } catch {}
let filter='All items';
const reports=()=>[...mine,...samples];
function draw(){
 const rows=reports().filter(r=>!r.closed && (filter==='All items'||r.type===filter) && [r.name,r.place,r.category,r.desc].join(' ').toLowerCase().includes($('#query').value.trim().toLowerCase()));
 $('#count').textContent=rows.length+' RECORD'+(rows.length===1?'':'S');
 $('#tabs').innerHTML=['All items','Lost','Found'].map(x=>'<button aria-pressed="'+(x===filter)+'">'+x+'</button>').join('');
 $('#cards').innerHTML=rows.map(r=>'<button class="card" data-id="'+escapeHTML(r.id)+'"><span class="visual">'+(reportPhoto(r)?'<img loading="lazy" src="'+escapeHTML(reportPhoto(r))+'" alt="">':'<b class="micro">'+escapeHTML(r.category.toUpperCase())+'</b>')+'<span class="tag '+(r.type==='Lost'?'lost':'')+'">'+r.type.toUpperCase()+'</span></span><span class="cardbody"><small>'+escapeHTML(r.id)+' / '+escapeHTML(r.category.toUpperCase())+'</small><strong>'+escapeHTML(r.name)+'</strong><span>'+escapeHTML(r.place)+'</span></span></button>').join('')||'<p class="empty">No reports match this search. Try a different item or location.</p>';
}
function show(label,title,body){
 content.innerHTML='<div class="micro kicker"><i></i>'+label+'</div><h2 id="dialog-title">'+title+'</h2>'+body;
 modal.setAttribute('aria-labelledby','dialog-title');
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
}
function detail(r){
 show(r.img?'SAMPLE RECORD':'LOCAL RECORD',escapeHTML(r.name),(reportPhoto(r)?'<img class="detail-photo" alt="'+escapeHTML(r.name)+'" src="'+escapeHTML(reportPhoto(r))+'">':'')+'<p class="micro">'+escapeHTML(r.id)+' · '+r.type.toUpperCase()+'</p><p>'+escapeHTML(r.desc)+'</p><p><b>Location</b> &nbsp;'+escapeHTML(r.place)+'</p>'+(r.date?'<p><b>Date</b> &nbsp;'+escapeHTML(r.date)+'</p>':'')+'<button class="primary" id="related">Report a related item ↗</button>');
 $('#related').onclick=()=>start(r.type==='Found'?'Lost':'Found');
}
const categories=['Electronics','Bags','Accessories','Clothing','Keys','Other'];
function start(type='Lost'){
 let draft={type,name:'',category:'Electronics',desc:'',place:'',date:'',privateNote:'',photo:''};
 function step(n){
 const first=n===1;
 show('REPORT AN ITEM / 0'+n+' OF 02',first?'What’s the item?':'Where and when?', '<form id="entry">'+(first?
 '<label>Report type<select name="type">'+['Lost','Found'].map(t=>'<option '+(t===draft.type?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>Item name<input required maxlength="80" name="name" value="'+escapeHTML(draft.name)+'" placeholder="e.g. Studio headphones"></label><label>Category<select name="category">'+categories.map(t=>'<option '+(t===draft.category?'selected':'')+'>'+t+'</option>').join('')+'</select></label><label>Description<textarea required maxlength="500" name="desc" placeholder="Color, material, and other visible details">'+escapeHTML(draft.desc)+'</textarea></label><div class="upload"><label for="photo">Item photo (optional)</label><input id="photo" type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-help"><small id="photo-help">JPEG, PNG or WebP · Up to 10 MB</small><img id="thumb" hidden alt="Selected item photo"><button type="button" id="remove-photo" hidden>Remove photo</button><span id="photo-status" role="status"></span></div>':
 '<label>Location<input required maxlength="100" name="place" value="'+escapeHTML(draft.place)+'" placeholder="e.g. Central Library"></label><label>Date<input required name="date" type="date" value="'+escapeHTML(draft.date)+'"></label><label>Identifying detail (optional)<textarea name="privateNote" maxlength="250" placeholder="A detail to leave out of the archive">'+escapeHTML(draft.privateNote)+'</textarea></label><p>Reports are saved in this browser. Identifying details appear only in My reports.</p>')+'<div class="actions">'+(!first?'<button class="secondary" id="back" type="button">Back</button>':'')+'<button class="primary">'+(first?'Continue →':'Save report ↗')+'</button></div><p role="alert" id="error"></p></form>');
 const form=$('#entry');
 if(first)bindPhoto(form,draft);
 const snapshot=()=>Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
 if(!first)$('#back').onclick=()=>{Object.assign(draft,snapshot());step(1)};
 form.onsubmit=e=>{e.preventDefault();Object.assign(draft,snapshot());if((first&&(!draft.name||!draft.desc))||(!first&&!draft.place)){$('#error').textContent='Please add the missing details.';return}if(first){step(2);return}const r={...draft,id:'RT–'+crypto.randomUUID().slice(0,8).toUpperCase()};if(save([r,...mine])){draw();show('REPORT SAVED',escapeHTML(r.name),'<p>Your '+r.type.toLowerCase()+' report is in the archive.</p>'+analysis(r)+'<button class="primary" data-dash>View my reports →</button>')}else $('#error').textContent='Could not save this report. Browser storage may be full or disabled. Go back to remove the photo and try again.'};
 }
 step(1);
}
function save(next){try{localStorage.setItem(key,JSON.stringify(next));mine=next;return true}catch{return false}}
const words = s=>new Set(s.toLowerCase().match(/[a-z0-9]+/g)?.filter(w=>w.length>2&&!['the','and','with','for','from','was','has'].includes(w)));
function overlaps(a,b){const x=words(a),y=words(b);return [...x].some(t=>y.has(t))}
function analysis(r){
 const matches=reports().filter(v=>v.type!==r.type&&!v.closed).map(v=>{
 const reasons=[];
 if(overlaps(r.name,v.name))reasons.push('item name');
 if(r.category===v.category)reasons.push('category');
 if(overlaps(r.place,v.place))reasons.push('location');
 if(overlaps(r.desc,v.desc))reasons.push('description');
 if(r.date&&v.date===r.date)reasons.push('date');
 return {v,reasons};
 }).filter(x=>x.reasons.length>=2).sort((a,b)=>b.reasons.length-a.reasons.length).slice(0,3);
 return '<div class="analysis"><b>Match analysis</b>'+(matches.length?matches.map(({v,reasons})=>'<p><button class="match-link" data-match-id="'+escapeHTML(v.id)+'">'+escapeHTML(v.name)+' ↗</button>'+(v.img?' (sample)':'')+'<br>'+escapeHTML(v.type)+' · '+escapeHTML(v.place)+'<br>Shared details: '+reasons.join(', ')+'.</p>').join(''):'<p>No close matches yet. Check again when another item is added.</p>')+'</div>';
}
function myMatches() {
 const active = mine.filter(report => !report.closed);
 const groups = active.map(report =>
   '<article class="report"><small>' + escapeHTML(report.type.toUpperCase()) + ' / ' + escapeHTML(report.id) +
   '</small><h3>' + escapeHTML(report.name) + '</h3>' + analysis(report) + '</article>'
 );
 const empty = mine.length ? 'All your reports are resolved.' : 'File a lost or found report to see possible matches here.';
 show('PERSONAL ARCHIVE', 'My matches', active.length
   ? '<p>Compare each open report with the closest lost or found items in this browser.</p>' + groups.join('')
   : '<p>' + empty + '</p><button class="primary" data-report>Report an item ↗</button>');
}
function dashboard(){show('PERSONAL DASHBOARD','My reports','<p>Reports saved in this browser.</p>'+(mine.length?mine.map(r=>'<article class="report"><small>'+escapeHTML(r.id)+' / '+(r.closed?'RESOLVED':r.type.toUpperCase())+'</small><h3>'+escapeHTML(r.name)+'</h3><p>'+escapeHTML(r.place)+' · '+escapeHTML(r.date)+'</p>'+(r.privateNote?'<p>Identifying detail: '+escapeHTML(r.privateNote)+'</p>':'')+(r.closed?'':analysis(r))+'<button data-toggle="'+escapeHTML(r.id)+'">'+(r.closed?'Reopen report':'Mark as resolved')+'</button></article>').join(''):'<p>You haven’t filed a report yet.</p><button class="primary" data-report>Report an item ↗</button>'))}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.matches('[data-report]'))start();
 if(b.matches('[data-dash]'))dashboard();
 if(b.matches('[data-matches]'))myMatches();
 if(b.dataset.matchId){
   const candidate = reports().find(report => report.id === b.dataset.matchId && !report.closed);
   if(candidate){
     detail(candidate);
     content.insertAdjacentHTML('beforeend','<button class="matches-back" data-matches>← My matches</button>');
     $('#dialog-title').tabIndex=-1;
     $('#dialog-title').focus();
   }else myMatches();
 }
 if(b.matches('[data-guide]'))show('FIELD GUIDE','How it works','<ol class="steps"><li><b>File a report.</b> Describe what you lost or found and where you saw it.</li><li><b>Review suggestions.</b> RETRACE compares names, descriptions, categories, locations, and dates across opposite report types.</li><li><b>Close the loop.</b> Once an item is returned, mark your report as resolved.</li></ol><p>The archive starts with five sample records. New reports stay on this device.</p>');
 if(b.closest('#tabs')){filter=b.textContent;draw();[...$('#tabs').children].find(t=>t.textContent===filter)?.focus()}
 if(b.dataset.id)detail(reports().find(r=>r.id===b.dataset.id));
 if(b.dataset.toggle){if(save(mine.map(r=>r.id===b.dataset.toggle?{...r,closed:!r.closed}:r))){draw();dashboard()}else content.insertAdjacentHTML('beforeend','<p role="alert">Unable to update browser storage.</p>')}
 if(b.matches('.close'))modal.close();
});
$('#query').oninput=draw;
draw();
