'use strict';
const byId = (id) => document.getElementById(id);
const make = (tag,text) => { const node=document.createElement(tag); if (text !== undefined) node.textContent=text; return node; };
const roles = {title:'صفحة العنوان', cover:'الغلاف الأمامي', verso:'ظهر صفحة العنوان', back:'الغلاف الخلفي'};
const phases = ['intake','search','metadata','quality'];
const headings = [
  'استلام الصور وتحديد النطاق','قراءة الصور وإسناد النص','إعداد مفاتيح البحث والهوية',
  'البحث وجمع التسجيلات المرشحة','مطابقة الطبعة والتجسيد','تحليل المسؤوليات والأدوار',
  'ضبط الأسماء ونقاط الإتاحة','تحديد الأصل والترجمة واللغات','نقل العنوان وعبارة المسؤولية',
  'إثبات الطبعة والنشر','الوصف المادي والملاحظات','تحليل الموضوع ورؤوس LCSH',
  'تصنيف مكتبة الكونغرس 050','تصنيف ديوي 082','تجميع MARC 21 وBIBFRAME',
  'فحص الاتساق والجودة','مراجعة المفهرس واعتماده','التصدير والأرشفة',
];
const key = 'book-cataloging-studio-v1';
const fresh = () => ({id:'BOOK-'+crypto.randomUUID().slice(0,8).toUpperCase(),created:new Date().toISOString(),
  metadata:{nonfiling:'0',translation:'no'},pages:{},sources:[],approval:null});
function load(){
  try { const s=JSON.parse(localStorage.getItem(key)); if (s?.id && s.metadata && s.pages && Array.isArray(s.sources)) return s; } catch {}
  return fresh();
}
let state=load();
let active='intake';
let busy=false;
const ocrAssets=new URL('./',document.baseURI);
let searchController;
const attachments=new Map();
const imageControls=new Map();

function say(id,text){byId(id).textContent=text;}
function persist(){
  try { localStorage.setItem(key,JSON.stringify(state)); }
  catch { say('approval-status','تعذّر حفظ المسوّدة في هذا المتصفح. تظل متاحة في الصفحة حتى إغلاقها.'); }
}
function change(mutator){
  mutator();
  state.approval=null;
  persist();
  updateIsbn();
  renderEvidence();
  refreshQuality();
}
function switchPhase(phase,scroll=false){
  if (!phases.includes(phase)) return;
  active=phase;
  for(const p of phases) byId(p).hidden=p!==active;
  document.querySelectorAll('[data-phase]').forEach(button=>{
    if(button.dataset.phase===active) button.setAttribute('aria-current','step'); else button.removeAttribute('aria-current');
  });
  if(scroll) byId('studio').scrollIntoView({block:'start'});
  refreshQuality();
}
function configureField([id,title,options={}]) {
  const label=make('label',title);
  if(options.wide) label.className='wide';
  let control;
  if(options.choices){
    control=make('select');
    for(const [value,text] of options.choices){const option=make('option',text);option.value=value;control.append(option);}
  } else {
    control=make(options.area?'textarea':'input');
    if(options.area) control.rows=options.rows||2;
    if(options.placeholder) control.placeholder=options.placeholder;
  }
  if(options.ltr) control.dir='ltr';
  control.dataset.key=id;
  label.append(control);
  return label;
}
function group(title,fields){
  const section=make('section');
  section.className='subsection';
  const body=make('div');
  body.className='fields two';
  body.append(...fields.map(configureField));
  section.append(make('h4',title),body);
  byId('metadata-groups').append(section);
}
byId('identity-fields').append(...[
 ['title','العنوان من صفحة العنوان'],['creator','المؤلف أو نقطة الإتاحة الرئيسة'],
 ['isbn','ISBN المطبوع',{ltr:true}],['isbnDecision','قرار رقم ISBN غير الصحيح',{choices:[['','اختر القرار عند وجود خطأ'],['invalid','احتفظ بالرقم المطبوع في 020 |z']]}],
].map(configureField));
group('06–08 · المسؤوليات والأصل واللغة',[
 ['responsibility','بيان المسؤولية كما ورد'],['contributors','المساهمون ونقاط الإتاحة، اسم في كل سطر',{area:true}],
 ['language','رمز لغة النص في MARC',{ltr:true,placeholder:'ara'}],['translation','هل الكتاب ترجمة؟',{choices:[['no','أصل'],['yes','ترجمة']]}],
 ['originalTitle','العنوان المفضل للعمل الأصلي'],['originalLanguage','رمز لغة الأصل',{ltr:true,placeholder:'per'}],
 ['translationLanguage','اسم لغة الترجمة لاستخدامه في 240',{ltr:true,placeholder:'Arabic'}],['agency','رمز الوكالة المعتمد في 040',{ltr:true}],
]);
group('09–11 · العنوان والطبعة والوصف المادي',[
 ['subtitle','بقية العنوان'],['nonfiling','عدد المحارف المستبعدة في 245، مثل 2 لـ «الـ»',{ltr:true}],
 ['edition','بيان الطبعة'],['year','سنة النشر',{ltr:true,placeholder:'2012'}],
 ['place','مكان النشر'],['publisher','اسم الناشر'],['country','رمز بلد النشر في MARC',{ltr:true,placeholder:'ua'}],
 ['extent','الصفحات أو عدد المجلدات'],['dimensions','الأبعاد'],['geography','رمز النطاق الجغرافي عند الحاجة',{ltr:true}],
 ['notes','الملاحظات العامة',{area:true}],['bibliography','المراجع الببليوغرافية',{area:true}],['summary','الملخص',{area:true,wide:true}],
]);
group('12–15 · الموضوعات والتصنيف',[
 ['subjects','رؤوس LCSH الموثقة، رأس واحد في كل سطر',{area:true,wide:true}],
 ['lcc','تصنيف الكونغرس 050',{ltr:true}],['cutter','Cutter عند انطباقه',{ltr:true}],
 ['ddc','تصنيف ديوي 082',{ltr:true}],['ddcEdition','طبعة ديوي',{ltr:true}],
 ['classEvidence','شاهد التصنيف وتعليل الرقم',{area:true,wide:true}],['local977','977 وفق سياسة المؤسسة، إن وجدت'],
]);
const evidenceGroups = [
  ['evidenceNames','شاهد المؤلف ونقاط الإتاحة',7,['100','700']],
  ['evidenceLanguage','شاهد الأصل واللغة',8,['041','240']],
  ['evidenceTitle','شاهد العنوان وعبارة المسؤولية',9,['245']],
  ['evidencePublication','شاهد الطبعة والنشر',10,['044','250','264']],
  ['evidenceDescription','شاهد الوصف المادي والملاحظات',11,['300','500','504','520']],
  ['evidenceSubjects','شاهد الموضوع ورؤوسه',12,['043','650']],
  ['evidenceLcc','شاهد تصنيف الكونغرس',13,['050']],
  ['evidenceDdc','شاهد تصنيف ديوي',14,['082']],
];
for(const [id,label] of evidenceGroups)byId('evidence-fields').append(configureField([id,label,{choices:[['','اختر الشاهد']]}]));
function renderEvidence(){
  const options=[['','اختر الشاهد'],
    ...Object.entries(state.pages).filter(([role,page])=>attachments.has(role)||Studio.clean(page.text)).map(([role])=>['PAGE-'+role,roles[role]]),
    ...state.sources.map((source,index)=>['SOURCE-'+(index+1),source.label]),
  ];
  for(const [id] of evidenceGroups){
    const select=document.querySelector('[data-key="'+id+'"]');
    select.replaceChildren(...options.map(([value,label])=>{const option=make('option',label);option.value=value;return option;}));
    select.value=state.metadata[id]||'';
  }
}
function syncInputs(){
  document.querySelectorAll('[data-key]').forEach(el=>el.value=state.metadata[el.dataset.key]??'');
}
function updateIsbn(){
  const result=Studio.isbnCheck(state.metadata.isbn);
  if(result.status==='empty') return say('isbn-status','يمكن متابعة البحث بالعنوان والمؤلف عند غياب ISBN.');
  if(result.status==='valid') return say('isbn-status','اجتاز ISBN فحص رقم التحقق. راجع انتماءه إلى الطبعة المصوّرة.');
  const message=result.expected===undefined?'الرقم يحتاج مراجعة.':'الخانة المطبوعة '+result.actual+' والمتوقعة '+result.expected+'.';
  say('isbn-status',message+' راجع الرقم وقرّر حفظه في 020 |z أو صحّح إدخاله من المصدر.');
}
function renderImage(role){
  const {img,name,text,reading,inspection}=imageControls.get(role);
  const attached=attachments.get(role);
  img.hidden=!attached;
  if(attached) img.src=attached.url; else img.removeAttribute('src');
  const page=state.pages[role];
  name.textContent=attached?.file.name || (page?.fileName ? page.fileName+' · أعد اختيار الصورة لمعاينتها' : 'أضف صورة هذه الصفحة.');
  text.value=page?.text||'';
  inspection.hidden=!text.value;
  reading.textContent=typeof page?.confidence==='number' ? 'تقدير القراءة '+Math.round(page.confidence)+'٪. راجع النص مع الصورة.' : '';
}
for(const [role,name] of Object.entries(roles)){
  const card=make('section');card.className='image-card';
  const label=make('label','اختر صورة '+name);
  const file=make('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';label.append(file);
  const camera=file.cloneNode();camera.hidden=true;camera.setAttribute('capture','environment');
  const capture=make('button','التقط صورة');capture.type='button';capture.className='capture-photo';
  capture.setAttribute('aria-label','التقط صورة '+name);
  capture.addEventListener('click',()=>camera.click());
  const img=make('img');img.alt='معاينة '+name;
  const nameLine=make('p');nameLine.className='muted';
  const readLabel=make('label','النص المقروء من '+name);
  const area=make('textarea');area.rows=3;area.readOnly=true;readLabel.append(area);
  const reading=make('p');reading.className='muted';
  const inspection=make('details');inspection.className='photo-reading';inspection.hidden=true;
  inspection.append(make('summary','النص المقروء'),readLabel,reading);
  card.append(make('h4',name),capture,camera,label,img,nameLine,inspection);
  byId('image-grid').append(card);
  imageControls.set(role,{img,name:nameLine,text:area,reading,file,camera,capture,inspection});
  renderImage(role);
  function attachImage(event){
    const input=event.currentTarget;
    const selected=input.files[0];if(!selected)return;
    input.value='';
    if(!['image/jpeg','image/png','image/webp'].includes(selected.type)||selected.size>12*1024*1024){
      return say('ocr-status','اختر صورة JPG أو PNG أو WebP بحجم لا يتجاوز 12 م.ب.');
    }
    if(attachments.has(role)) URL.revokeObjectURL(attachments.get(role).url);
    attachments.set(role,{file:selected,url:URL.createObjectURL(selected)});
    change(()=>{
      state.pages[role]={fileName:selected.name,text:'',origin:'image'};
      if(state.automation){
        for(const [key,entry] of Object.entries({...state.automation.suggested,...state.automation.reviewed})){
          if(entry.role===role && state.metadata[key]===entry.value)delete state.metadata[key];
        }
        state.automation.stale=true;
      }
    });
    renderImage(role);say('ocr-status','أُضيفت '+name+'.');
  }
  file.addEventListener('change',attachImage);
  camera.addEventListener('change',attachImage);
}

async function openOcrWorker(engine){
  let timeout,expired=false;
  let rejectSetup;
  const limit=new Promise((_,reject)=>{
    rejectSetup=reject;
    timeout=setTimeout(()=>reject(Error('استغرق تجهيز محرّك القراءة وقتًا أطول من المهلة.')),45000);
  });
  const worker=engine.createWorker(['ara','eng'],1,{
    workerPath:new URL('ocr-worker.min.js',ocrAssets).href,
    corePath:new URL('ocr-tesseract-core-lstm.wasm.js',ocrAssets).href,
    langPath:ocrAssets.href.replace(/\/$/u,''),
    workerBlobURL:false,
    errorHandler:()=>rejectSetup(Error('تعذّر تجهيز ملفات محرّك القراءة أو اللغة.')),
  });
  worker.then(result=>{if(expired)return result.terminate();}).catch(()=>{});
  try{return await Promise.race([worker,limit]);}
  catch(error){expired=true;throw error;}
  finally{clearTimeout(timeout);}
}

byId('run-ocr').addEventListener('click',async()=>{
  if (busy) return;
  const query=byId('book-query').value.trim();
  if (!attachments.size && !query) return say('ocr-status','أضف صورة أو أدخل العنوان أو رقم ISBN.');
  const number=/^(?:ISBN(?:-1[03])?\s*[:：]?\s*)?([0-9٠-٩۰-۹Xx\s-]+)$/iu.exec(query);
  const supplied=number ? number[1].replace(/[٠-٩۰-۹]/gu,char=>String(char.charCodeAt(0)%16)).replace(/[\s-]/gu,'') : '';
  if (supplied && Studio.isbnCheck(supplied).status!=='valid' && !attachments.size) {
    return say('ocr-status','تحقّق من رقم ISBN، أو استخدم عنوان الكتاب.');
  }
  const inputKey=supplied || CatalogAutomation.key(query);
  const previousKey=state.automation?.inputKey;
  if ((state.automation || state.metadata.title || state.metadata.isbn) &&
    (previousKey!==inputKey || state.automation?.stale)) {
    for (const [role,item] of attachments) {
      if (item.processed && previousKey!==inputKey) {
        URL.revokeObjectURL(item.url);attachments.delete(role);
      }
    }
    state=fresh();
    for (const [role,{file}] of attachments) state.pages[role]={fileName:file.name,text:'',origin:'image'};
    byId('accept-warnings').checked=false;
    byId('results').replaceChildren();
    for (const role of imageControls.keys()) renderImage(role);
    syncInputs();renderSources();renderEvidence();persist();
  }
  busy=true;byId('resume-record').disabled=true;byId('new-case').disabled=true;byId('run-ocr').disabled=true;
  for (const {file,capture} of imageControls.values()){file.disabled=true;capture.disabled=true;}
  for (const button of document.querySelectorAll('[data-phase],[data-next]'))button.disabled=true;
  const failures=[];
  let worker;
  const started=performance.now();
  try {
    say('ocr-status','جارٍ تجهيز محرّك القراءة…');
    if (attachments.size && window.Tesseract?.createWorker) {
      try { worker=await openOcrWorker(window.Tesseract); } catch {}
    }
    for (const [role,{file}] of attachments) {
      say('ocr-status','جارٍ قراءة '+roles[role]+'…');
      if (!worker) { failures.push(roles[role]);continue; }
      try {
        const {data}=await worker.recognize(file,{}, {text:true,blocks:true});
        const text=data.text.trim();
        if (!text){failures.push(roles[role]);continue;}
        change(()=>{state.pages[role]={fileName:file.name,text,lines:readLines(data.blocks),confidence:data.confidence,origin:'ocr'};});
        renderImage(role);
      } catch { failures.push(roles[role]); }
    }
    const currentPages=Object.fromEntries([...attachments.keys()].flatMap(role=>state.pages[role]?.text?[[role,state.pages[role]]]:[]));
    const hints=CatalogAutomation.photoHints(currentPages,Studio.isbnCheck,Studio.printedIsbn);
    if (supplied && Studio.isbnCheck(supplied).status==='valid') {
      hints.identifierFromInput=supplied;hints.isbn=supplied;
    }
    if (query && !number) {
      hints.titles=[query,...hints.titles.filter(title=>title!==query)].slice(0,3);
      hints.textFromInput=query;
    }
    if (!hints.isbn && !hints.titles.length) {
      const result=CatalogAutomation.draft(hints,[],[]);
      result.engine='disconnected';result.inputKey=inputKey;result.seconds=Math.round((performance.now()-started)/1000);
      beginDraft(result,failures);
      say('ocr-status','تعذّرت قراءة عنوان أو ISBN من الصور.');
      switchPhase('quality',true);
      return;
    }
    say('ocr-status','جارٍ البحث في الفهارس ومطابقة الطبعة…');
    const found=await AutoLookup.search(hints);
    const result=CatalogAutomation.draft(hints,found.editions,found.sources);
    const evidence=[
      ...Object.entries(currentPages).map(([role,page])=>({id:'PAGE-'+role,text:page.text.slice(0,3000),role,label:roles[role]})),
      ...found.editions.map((edition,i)=>({id:'EDITION-'+i,text:JSON.stringify(edition).slice(0,3000),url:edition.url,label:edition.source})),
    ];
    const engine=await DraftEngine.propose(document.querySelector('meta[name="catalog-draft-endpoint"]')?.content,
      evidence,found.editions,AbortSignal.timeout(18000));
    result.engine=engine.status;result.inputKey=inputKey;
    for (const proposal of engine.proposals) {
      const row=result.rows.find(row=>row.field===proposal.field);
      if (row && !row.trusted) {
        row.choices.push(proposal);
        row.provisional ||= proposal;
        row.reason='اقتراح من محرك التسجيلة يحتاج مراجعة الشاهد.';
      }
    }
    result.seconds=Math.round((performance.now()-started)/1000);
    beginDraft(result,failures);
    for(const item of attachments.values()) item.processed=true;
    state.outputFormat=byId('record-format').value;persist();
    showFormat(state.outputFormat==='bibframe'?'bibframe':'marc');
    say('ocr-status','أُعدت لوحة المراجعة في '+result.seconds+' ثانية.');
    switchPhase('quality',true);
  } catch(error) {
    say('ocr-status','تعذّر إكمال الفهرسة الآلية. الصور ما زالت متاحة. '+(error.message||''));
  } finally {
    if (worker) await worker.terminate().catch(()=>{});
    busy=false;byId('resume-record').disabled=false;byId('new-case').disabled=false;byId('run-ocr').disabled=false;
    for (const {file,capture} of imageControls.values()){file.disabled=false;capture.disabled=false;}
    for (const button of document.querySelectorAll('[data-phase],[data-next]'))button.disabled=false;
  }
});
function renderSources(){
  const list=byId('sources');list.replaceChildren();
  for(const [index,source] of state.sources.entries()){
    const item=make('li'),link=make('a',source.label),remove=make('button','إزالة');
    try {const url=new URL(source.url);if(['https:','http:'].includes(url.protocol))link.href=url.href;} catch {}
    link.target='_blank';link.rel='noopener noreferrer';remove.type='button';
    remove.addEventListener('click',()=>{change(()=>{
      state.sources.splice(index,1);
      for(const [id] of evidenceGroups) {
        const match=/^SOURCE-(\d+)$/.exec(state.metadata[id]||'');
        if(!match)continue;
        const number=Number(match[1]);
        if(number===index+1)state.metadata[id]='';
        if(number>index+1)state.metadata[id]='SOURCE-'+(number-1);
      }
    });renderSources();});
    item.append(link,' · '+source.note+' ',remove);list.append(item);
  }
}
byId('source-form').addEventListener('submit',event=>{
  event.preventDefault();const data=new FormData(event.target);
  const url=new URL(data.get('url'));if(!['https:','http:'].includes(url.protocol)) return say('search-status','استخدم رابط مصدر يبدأ بـ https أو http.');
  change(()=>state.sources.push({label:Studio.clean(data.get('label')),url:url.href,note:Studio.clean(data.get('note'))}));
  event.target.reset();renderSources();
});
byId('search-books').addEventListener('click',async()=>{
  const {title,creator}=state.metadata;if(!Studio.clean(title))return say('search-status','أدخل عنوان الكتاب أولًا.');
  searchController?.abort();const controller=new AbortController();searchController=controller;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
  const url=new URL('https://openlibrary.org/search.json');
  url.searchParams.set('title',title);if(Studio.clean(creator))url.searchParams.set('author',creator);
  url.searchParams.set('limit','6');url.searchParams.set('fields','key,title,author_name,first_publish_year');
  const results=byId('results');results.replaceChildren();say('search-status','جارٍ البحث…');
  try{
    const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw Error('تعذر الوصول إلى Open Library.');
    const data=await response.json();if(controller.signal.aborted)return;
    const docs=Array.isArray(data.docs)? data.docs.slice(0,6).filter(doc=>/^\/works\/OL\d+W$/.test(doc.key)): [];
    say('search-status',docs.length?'نتائج على مستوى العمل. راجع التجسيد والطبعة.':'لم يظهر مرشح. يمكنك إضافة شاهد من فهرس آخر.');
    for(const doc of docs){
      const row=make('article');row.className='result';const url='https://openlibrary.org'+doc.key;
      const item=make('div'),title=make('a',doc.title);
      title.href=url;title.target='_blank';title.rel='noopener noreferrer';
      item.append(title,make('span',' · '+(doc.author_name?.join('، ')||'')+' · '+(doc.first_publish_year||'سنة غير متاحة')));
      const button=make('button','أضف كمرشّح');button.type='button';
      button.addEventListener('click',()=>{
        if(!state.sources.some(source=>source.url===url))change(()=>state.sources.push({label:doc.title,url,note:'مرشح على مستوى العمل من Open Library. يتطلب مطابقة الطبعة.'}));
        renderSources();
      });
      row.append(item,button);results.append(row);
    }
  }catch(error){if(!controller.signal.aborted)say('search-status','تعذّر البحث التلقائي الآن. يمكنك إضافة شاهد من فهرس آخر.');}
});

function approved(){return state.approval?.signature===Studio.signature(state);}
function refreshQuality(){
  const report=Studio.validate(state);
  if(active==='quality'){
    const messages=[...report.errors.map(t=>[t,true]),...report.warnings.map(t=>[t,false])];
    byId('validation').replaceChildren(...(messages.length?messages:[['اجتازت المسوّدة الفحوص المضمّنة.',false]]).map(([t,bad])=>{const li=make('li',t);li.classList.toggle('bad',bad);return li;}));
    byId('preview').textContent=Studio.mrk(Studio.build(state));
    byId('preview-bf').textContent=JSON.stringify(Studio.bibframe(state),null,2);
    byId('draft-title').textContent=state.metadata.title || 'تسجيلة الكتاب';
    renderAutoReview();
  }
  byId('record-id').textContent=state.id+(approved()?' · معتمدة':' · مسوّدة');
  say('export-status',approved()?'التسجيلة معتمدة. اختر صيغة التنزيل.':'أكمل مراجعة الشواهد واعتمد المسوّدة قبل التصدير.');
  document.querySelectorAll('[data-export]').forEach(button=>{
    button.disabled=!approved();
    const format=state.outputFormat || 'both';
    button.hidden=['marc','bibframe'].includes(button.dataset.export) && format!=='both' && format!==button.dataset.export;
  });
  byId('resume-record').hidden=!state.automation;
}
document.addEventListener('input',event=>{
  if(!event.target.dataset.key)return;
  change(()=>{
    const key=event.target.dataset.key;
    state.metadata[key]=event.target.value;
    if(key==='isbn')delete state.metadata.isbnSource;
  });
});
document.querySelectorAll('[data-phase],[data-next]').forEach(button=>button.addEventListener('click',()=>switchPhase(button.dataset.phase||button.dataset.next,true)));
byId('approve-record').addEventListener('click',()=>{
  const report=Studio.validate(state);
  if(report.errors.length)return say('approval-status','صحّح الحقول المشار إليها قبل الاعتماد.');
  if(state.automation?.stale)return say('approval-status','أعد الفهرسة بعد تغيير الصور.');
  if(state.automation?.rows.some(row=>row.required && !(state.automation.reviewed[row.field]?.value===state.metadata[row.field] || row.trusted?.value===state.metadata[row.field] || (CatalogAutomation.staffFields.includes(row.field) && currentProfile()[row.field]===state.metadata[row.field]))))return say('approval-status','احسم الحقول الأساسية في لوحة المراجعة قبل الاعتماد.');
  if(report.warnings.length&&!byId('accept-warnings').checked)return say('approval-status','راجع الملاحظات الاختيارية وأقرّ بها عند اعتمادها.');
  state.approval={signature:Studio.signature(state),reviewer:Studio.clean(state.metadata.reviewer),at:new Date().toISOString(),warnings:report.warnings};
  persist();refreshQuality();say('approval-status','اعتمدت المسوّدة الحالية ويمكن تصديرها.');
});
function download(name,mime,content){
  const url=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}));
  const a=make('a');a.href=url;a.download=state.id+name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
document.querySelectorAll('[data-export]').forEach(button=>button.addEventListener('click',()=>{
  if(!approved())return;
  const fields=Studio.build(state);
  switch(button.dataset.export){
    case 'marc':return download('.mrk','text/plain',Studio.mrk(fields));
    case 'bibframe':return download('.jsonld','application/ld+json',JSON.stringify(Studio.bibframe(state),null,2));
    case 'csv':return download('.csv','text/csv',Studio.csv(fields));
    case 'audit':return download('-audit.json','application/json',JSON.stringify({...state,fields},null,2));
  }
}));
byId('new-case').addEventListener('click',()=>{
  if(busy||!window.confirm('بدء كتاب جديد يستبدل المسوّدة المفتوحة في هذا المتصفح. هل تريد المتابعة؟'))return;
  searchController?.abort();byId('results').replaceChildren();
  for(const {url} of attachments.values())URL.revokeObjectURL(url);
  attachments.clear();state=fresh();persist();syncInputs();
  for(const [role,control] of imageControls){control.file.value='';renderImage(role);}
  byId('accept-warnings').checked=false;byId('book-query').value='';
  for(const id of ['ocr-status','search-status','approval-status'])say(id,'');
  renderSources();renderEvidence();switchPhase('intake');updateIsbn();
});

const profileKey = 'book-cataloging-operator-v1';
function currentProfile() {
  try { return JSON.parse(localStorage.getItem(profileKey)) || {}; } catch { return {}; }
}

function readLines(blocks) {
  return (blocks || []).flatMap(block=>(block.paragraphs || []).flatMap(paragraph=>(paragraph.lines || []).map(line=>({
    text:CatalogAutomation.clean(line.text), height:(line.bbox?.y1 || 0)-(line.bbox?.y0 || 0), top:line.bbox?.y0 || 0,
  }))));
}

function chosenWitness(item) {
  if (item.role) return 'PAGE-'+item.role;
  const index = state.sources.findIndex(source=>source.url===item.url);
  return index<0 ? '' : 'SOURCE-'+(index+1);
}

function useReviewedValue(field, value, item, invalidIsbn=false) {
  change(()=>{
    state.metadata[field]=value;
    state.automation.reviewed[field]={value,source:item?.source || 'قرار المفهرس',url:item?.url,role:item?.role};
    const group={title:'evidenceTitle',subtitle:'evidenceTitle',creator:'evidenceNames',responsibility:'evidenceTitle',year:'evidencePublication',edition:'evidencePublication',publisher:'evidencePublication',place:'evidencePublication',extent:'evidenceDescription',language:'evidenceLanguage',lcc:'evidenceLcc',ddc:'evidenceDdc',subjects:'evidenceSubjects'}[field];
    if(group&&item)state.metadata[group]=chosenWitness(item);
    if (field==='isbn') {
      state.metadata.isbnDecision=invalidIsbn ? 'invalid' : '';
      state.metadata.isbnSource=item ? chosenWitness(item) : '';
    }
    if (field==='lcc' || field==='ddc') {
      const decisions=['lcc','ddc'].flatMap(key=>{
        const decision=state.automation.reviewed[key];
        return decision?.value ? [key.toUpperCase()+' '+decision.source+(decision.url?' '+decision.url:'')] : [];
      });
      state.metadata.classEvidence=decisions.join('\n');
    }
    if (CatalogAutomation.staffFields.includes(field)) {
      try {localStorage.setItem(profileKey,JSON.stringify({...currentProfile(),[field]:value}));} catch {}
    }
  });
  syncInputs();
}

function beginDraft(result, failures) {
  change(()=>{
    for (const [field, old] of Object.entries(state.automation?.suggested || {})) {
      if (state.metadata[field]===old.value) delete state.metadata[field];
    }
    for (const {field,trusted,provisional} of result.rows) {
      const item=trusted || provisional;
      if (item && !state.metadata[field]) state.metadata[field]=item.value;
    }
    const profile=currentProfile();
    for (const field of CatalogAutomation.staffFields) if (profile[field]) state.metadata[field]=profile[field];
    const supported=result.match;
    state.metadata.match=supported ? 'طبعة مطابقة موثقة' : '';
    state.metadata.matchNote=supported ? 'طبعة مرشّحة تطابقت مع شواهد الكتاب بحسب قواعد المطابقة. '+supported.url : '';
    state.automation={...result,failures,reviewed:{},suggested:Object.fromEntries(result.rows.filter(row=>row.trusted || row.provisional)
      .map(row=>[row.field,row.trusted || row.provisional]))};
    for (const candidate of result.ranked) {
      if (!state.sources.some(source=>source.url===candidate.url)) {
        state.sources.push({label:candidate.source+' · '+candidate.title,url:candidate.url,note:'مرشح آلي للتسجيلة.'});
      }
    }
    const isbnRow=result.rows.find(row=>row.field==='isbn');
    const isbn=isbnRow?.trusted || isbnRow?.provisional;
    if (isbn) state.metadata.isbnSource=chosenWitness(isbn);
  });
  syncInputs();renderSources();
}

function makeEvidence(item) {
  const label=item.role ? roles[item.role] : item.source;
  const url=item.role ? attachments.get(item.role)?.url : item.url;
  if (!url || !label) return make('small',label||'مراجعة المفهرس');
  const link=make('a',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';
  return link;
}

function updateMatchAssessment(decision, candidate) {
  change(()=>{
    state.metadata.match=decision;
    const reasons=candidate?.contradictions?.length ? ' اختلاف مسجّل: '+candidate.contradictions.join('، ')+'.' : '';
    state.metadata.matchNote=candidate ? 'راجع المفهرس تسجيلة '+candidate.source+'. '+candidate.url+reasons :
      'راجع المفهرس النتائج وأقرّ متابعة الفهرسة الأصلية.';
    state.automation.matchDecision={decision,url:candidate?.url};
  });
  syncInputs();
}

function matchPanel(automation) {
  const matched=automation.matchDecision || automation.match;
  const area=make('section');area.className=matched?'match-review':'match-review review-alert';
  area.append(make('h4','مطابقة الطبعة'));
  if (matched) {
    area.append(make('p',state.metadata.matchNote));
    if (automation.match && !automation.matchDecision) area.append(makeEvidence(automation.match));
  } else {
    area.append(make('p','تحتاج الطبعة إلى قرار. راجع المرشحين، أو اختر متابعة الفهرسة الأصلية عند عدم المطابقة.'));
    const original=make('button','متابعة الفهرسة الأصلية');original.type='button';
    original.addEventListener('click',()=>updateMatchAssessment('فهرسة أصلية بعد البحث'));
    area.append(original);
  }
  if (automation.ranked.length) {
    const details=make('details');details.open=!matched;
    details.append(make('summary','مقارنة تسجيلات الطبعات'));
    for (const candidate of automation.ranked) {
      const item=make('div');item.className='review-option';
      item.append(make('strong',candidate.title),
        make('span',[candidate.creator,candidate.publisher,candidate.year,candidate.edition,
          candidate.format==='print'?'مطبوع':candidate.format==='electronic'?'إلكتروني':'الشكل غير مثبت'].filter(Boolean).join(' · ')),
        makeEvidence(candidate));
      if (candidate.contradictions.length) item.append(make('small','يختلف في '+candidate.contradictions.join('، ')));
      if (!matched && !candidate.contradictions.length && candidate.format==='print') {
        const use=make('button','أكّد أن هذه هي الطبعة');use.type='button';
        use.addEventListener('click',()=>updateMatchAssessment('طبعة مطابقة موثقة',candidate));
        item.append(use);
      }
      details.append(item);
    }
    area.append(details);
  }
  return area;
}

function reviewField(row, decision) {
  const value=state.metadata[row.field] || '';
  const trusted=row.trusted && row.trusted.value===value;
  const staff=CatalogAutomation.staffFields.includes(row.field);
  const classified=['lcc','ddc','subjects'].includes(row.field);
  const resolved=Boolean(value && ((decision && decision.value===value) || trusted || (staff && currentProfile()[row.field]===value)));
  const card=make(resolved?'section':'details');card.className='review-field'+(!resolved?' review-alert':'');
  const heading=make(resolved?'h4':'summary',row.label);
  if(!resolved && value){
    const current=make('span',value);current.className='review-value';heading.append(current);
  }
  card.append(heading);
  if (resolved) {
    card.append(make('p',value),makeEvidence(decision || row.trusted || {source:'إعدادات العمل المحفوظة'}));
    const details=make('details');details.append(make('summary','تصحيح عند الحاجة'));
    card.append(details);
    addFieldEditor(details,row,value,classified);
    return {card,resolved};
  }
  card.append(make('p',row.reason || 'لم تُحسم هذه القيمة.'));
  if (value) card.append(make('p','القيمة قبل المراجعة · '+value));
  const seen=new Set();
  for (const item of row.choices) {
    const id=[item.value,item.role,item.url].join('¤');
    if(seen.has(id))continue;
    seen.add(id);
    const option=make('div');option.className='review-option';
    const accept=make('button','استخدم هذه القيمة');accept.type='button';
    const badIsbn=row.field==='isbn' && Studio.isbnCheck(item.value).status!=='valid';
    if (badIsbn) accept.textContent='سجّل الرقم المطبوع غير الصحيح في 020 |z';
    if (row.field==='isbn' && !item.role && item.source!=='ISBN المدخل') accept.disabled=true;
    accept.addEventListener('click',()=>useReviewedValue(row.field,item.value,item,badIsbn));
    option.append(make('span',item.value),makeEvidence(item),accept);
    if(item.line && item.line!==item.value)option.append(make('small',item.line));
    card.append(option);
  }
  const details=make('details');details.append(make('summary',staff?'اضبط القيمة لهذه الجلسة والأعمال اللاحقة':'أدخل تصحيحًا موثقًا عند الحاجة'));
  card.append(details);addFieldEditor(details,row,value,classified);
  return {card,resolved};
}

function addFieldEditor(container,row,value,classified) {
  const form=make('form');
  const input=make(row.field==='subjects'?'textarea':'input');input.value=value;
  const label=make('label','القيمة بعد التحقق');label.append(input);form.append(label);
  let evidence;
  if (!CatalogAutomation.staffFields.includes(row.field)) {
    const witness=make('label',classified?'المصدر وتعليل التصنيف':'الشاهد أو سبب التصحيح');
    evidence=make('input');evidence.required=true;witness.append(evidence);form.append(witness);
  }
  const submit=make('button','احفظ القرار');submit.type='submit';form.append(submit);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const edited=input.value.trim();
    if (!edited && row.required) return;
    const flags=row.field==='isbn' && edited && Studio.isbnCheck(edited).status!=='valid';
    if(flags) {
      say('approval-status','استخدم خيار حفظ الرقم المطبوع غير الصحيح من صورة الشاهد.');
      return;
    }
    useReviewedValue(row.field,edited,{source:evidence?.value || 'إعدادات العمل المحفوظة'});
  });
  container.append(form);
}

function renderAutoReview() {
  const root=byId('auto-review');
  root.replaceChildren();
  const automation=state.automation;
  root.hidden=!automation;
  if (!automation) return;
  if(automation.stale){root.append(make('p','تغيّرت الصور. أعد الفهرسة قبل الاعتماد.'));return;}
  const match=make('details');match.className='guidance';
  match.append(make('summary',automation.match || automation.matchDecision?'شاهد مطابقة الطبعة':'مطابقة الطبعة تحتاج قرارًا'),matchPanel(automation));
  root.append(match);
  const held=[],resolved=[];
  for (const row of automation.rows) {
    if (!row.reason && !row.trusted && !state.metadata[row.field]) continue;
    const field=reviewField(row,automation.reviewed[row.field]);
    (field.resolved ? resolved : held).push(field.card);
  }
  root.append(make('h3','الحقول التي تحتاج قرارًا · '+held.length),...held);
  if (resolved.length) {
    const ready=make('details');ready.append(make('summary','البيانات المثبتة والشواهد · '+resolved.length),...resolved);
    root.append(ready);
  }
  const status=make('details');status.append(make('summary','حالة القراءة والبحث'), make('p','مدة هذه المحاولة · '+automation.seconds+' ثانية'));
  const profile={disconnected:'المسوّدة من قواعد القراءة والبحث. محرك التوليد غير موصول.',unavailable:'تعذّر الوصول إلى محرك التوليد. استُخدمت نتائج القراءة والبحث.',ready:'أضيفت اقتراحات محرك التوليد للمراجعة.'};
  status.append(make('p',profile[automation.engine] || profile.disconnected));
  const sourceStatus={results:'استجاب بنتائج',empty:'استجاب دون نتائج',skipped:'لم يُشغّل لغياب مفتاح بحث',failed:'تعذّر الاتصال'};
  for (const source of automation.sources) {
    status.append(make('p',source.name+' · '+sourceStatus[source.status]));
    if (source.type==='context') for (const item of source.items) status.append(makeEvidence({...item,source:item.title}));
  }
  if (automation.failures.length) status.append(make('p','تعذّرت قراءة '+automation.failures.join('، ')+'.'));
  root.append(status);
}

function showFormat(format){
  const isMarc=format==='marc';
  byId('record-marc').hidden=!isMarc;
  byId('record-bf').hidden=isMarc;
  byId('record-marc-tab').setAttribute('aria-pressed',String(isMarc));
  byId('record-bf-tab').setAttribute('aria-pressed',String(!isMarc));
}
byId('record-marc-tab').addEventListener('click',()=>showFormat('marc'));
byId('record-bf-tab').addEventListener('click',()=>showFormat('bibframe'));
byId('book-query').addEventListener('keydown',event=>{if(event.key==='Enter')byId('run-ocr').click();});
byId('resume-record').addEventListener('click',()=>{
  showFormat(state.outputFormat==='bibframe'?'bibframe':'marc');switchPhase('quality',true);
});
renderEvidence();syncInputs();renderSources();updateIsbn();switchPhase('intake');
