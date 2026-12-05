'use strict';
const byId = (id) => document.getElementById(id);
const make = (tag,text) => { const node=document.createElement(tag); if (text !== undefined) node.textContent=text; return node; };
const roles = {title:'صفحة العنوان', cover:'الغلاف', verso:'ظهر صفحة العنوان'};
const phases = ['intake','search','metadata','quality','exports'];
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
  metadata:{language:'ara',nonfiling:'0',translation:'no'},pages:{},sources:[],approval:null});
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
  const {img,name,text,reading,transfer,line}=imageControls.get(role);
  const attached=attachments.get(role);
  img.hidden=!attached;
  if(attached) img.src=attached.url; else img.removeAttribute('src');
  const page=state.pages[role];
  name.textContent=attached?.file.name || (page?.fileName ? page.fileName+' · أعد اختيار الصورة لمعاينتها' : 'أضف صورة هذه الصفحة.');
  text.value=page?.text||'';
  const lines=(page?.text||'').split(/\r?\n/u).map(Studio.clean).filter(Boolean);
  const titleChoices=[...new Set(lines.flatMap((value,i)=>i+1<lines.length?[value,value+' '+lines[i+1]]:[value]))];
  line.replaceChildren(...titleChoices.map(value=>make('option',value)));
  transfer.hidden=!titleChoices.length;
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
  const transfer=make('div');
  const lineLabel=make('label','نص من الصورة'),line=make('select');
  const fieldLabel=make('label','أضفه إلى'),field=make('select');
  const catalogFields={title:'العنوان',subtitle:'بقية العنوان',creator:'المؤلف',responsibility:'بيان المسؤولية',edition:'الطبعة',publisher:'الناشر',place:'مكان النشر',year:'سنة النشر',extent:'الوصف المادي',isbn:'ISBN'};
  for(const [key,label] of Object.entries(catalogFields)){
    const option=make('option',label);option.value=key;field.append(option);
  }
  const useText=make('button','استخدم النص المحدد');useText.type='button';
  lineLabel.append(line);fieldLabel.append(field);transfer.append(lineLabel,fieldLabel,useText);
  useText.addEventListener('click',()=>{
    if(busy||!line.value)return;
    const key=field.value;
    let value=line.value;
    if(key==='isbn'||key==='year'){
      const numbers=value.replace(/[٠-٩۰-۹]/gu,char=>String(char.charCodeAt(0)%16));
      const found=key==='isbn'?Studio.printedIsbn(numbers):numbers.match(/(?<!\d)\d{4}(?!\d)/gu)||[];
      if(found.length!==1)return say('ocr-status','اختر سطرًا يظهر فيه '+catalogFields[key]+' مرة واحدة.');
      value=found[0];
    }
    const evidence={title:'evidenceTitle',subtitle:'evidenceTitle',creator:'evidenceNames',responsibility:'evidenceTitle',
      edition:'evidencePublication',publisher:'evidencePublication',place:'evidencePublication',year:'evidencePublication',extent:'evidenceDescription',isbn:'isbnSource'}[key];
    change(()=>{
      state.metadata[key]=value;
      state.metadata[evidence]='PAGE-'+role;
      if(key==='isbn')state.metadata.isbnDecision='';
    });
    syncInputs();
    say('ocr-status','أضيف '+catalogFields[key]+' من '+name+' إلى المسوّدة.');
  });
  card.append(make('h4',name),capture,camera,label,img,nameLine,readLabel,reading,transfer);
  byId('image-grid').append(card);
  imageControls.set(role,{img,name:nameLine,text:area,reading,file,camera,capture,transfer,line});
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
    change(()=>{state.pages[role]={fileName:selected.name,text:'',origin:'image'};});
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
  if(busy)return;
  if(!attachments.size)return say('ocr-status','أضف صورة لصفحة العنوان أو إحدى الصفحات أولًا.');
  busy=true;byId('new-case').disabled=true;byId('run-ocr').disabled=true;
  for(const {file,capture} of imageControls.values()){file.disabled=true;capture.disabled=true;}
  let worker;
  try{
    say('ocr-status','جارٍ تجهيز محرّك القراءة من الموقع…');
    if(!window.Tesseract?.createWorker)throw Error('تعذّر تحميل محرّك القراءة. حدّث الصفحة ثم أعد اختيار الصور.');
    worker=await openOcrWorker(window.Tesseract);
    const failed=[];
    const isbnCandidates=new Map();
    let readCount=0;
    for(const [role,{file}] of attachments){
      say('ocr-status','جارٍ قراءة '+roles[role]+'…');
      try{
        const {data}=await worker.recognize(file);
        const text=data.text.trim();
        if(!text){failed.push(roles[role]);continue;}
        change(()=>{state.pages[role]={fileName:file.name,text,confidence:data.confidence,origin:'ocr'};});
        renderImage(role);
        readCount++;
        for(const number of Studio.printedIsbn(text)){
          if(!isbnCandidates.has(number)||role==='verso')isbnCandidates.set(number,'PAGE-'+role);
        }
      }catch{failed.push(roles[role]);}
    }
    if(!state.metadata.isbn && isbnCandidates.size===1){
      const [[number,source]]=isbnCandidates;
      change(()=>{state.metadata.isbn=number;state.metadata.isbnSource=source;});
      syncInputs();
    }
    const result=readCount ? 'قُرئت '+readCount+' من '+attachments.size+' صورة. اختر النص المناسب لكل حقل من القوائم أسفل الصور.' : '';
    const failure=failed.length ? 'تعذّرت قراءة '+failed.join('، ')+'. أعد المحاولة بصورة أوضح للصفحة المعنيّة.' : '';
    say('ocr-status',[result,failure].filter(Boolean).join(' '));
  }catch(error){
    say('ocr-status','تعذّر بدء القراءة الآلية. احتفظنا بالصور. اضغط زر القراءة لإعادة المحاولة. '+(error.message||''));
  }finally{
    if(worker)await worker.terminate().catch(()=>{});
    busy=false;byId('new-case').disabled=false;byId('run-ocr').disabled=false;
    for(const {file,capture} of imageControls.values()){file.disabled=false;capture.disabled=false;}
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
  }
  byId('record-id').textContent=state.id+(approved()?' · معتمدة':' · مسوّدة');
  say('export-status',approved()?'التسجيلة معتمدة. اختر صيغة التنزيل.':'أكمل مراجعة الشواهد واعتمد المسوّدة قبل التصدير.');
  document.querySelectorAll('[data-export]').forEach(button=>button.disabled=!approved());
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
  byId('accept-warnings').checked=false;
  for(const id of ['ocr-status','search-status','approval-status'])say(id,'');
  renderSources();renderEvidence();switchPhase('intake');updateIsbn();
});

byId('workflow-list').append(...headings.map((title,i)=>{
  const li=make('li'),number=make('bdi',String(i+1).padStart(2,'0'));
  li.append(number,make('span',title));return li;
}));
renderEvidence();syncInputs();renderSources();updateIsbn();switchPhase('intake');
