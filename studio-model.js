'use strict';
const Studio = (() => {
  const clean = (value) => String(value ?? '').trim().replace(/\s+/gu, ' ');
  const lines = (value) => String(value ?? '').split(/\r?\n/).map(clean).filter(Boolean);
  const isbnValue = (value) => String(value ?? '').toUpperCase().replace(/[\s-]/gu, '');
  const isbnCheck = (value) => {
    const isbn = isbnValue(value);
    if (!isbn) return { value: '', status: 'empty' };
    if (/^(978|979)\d{10}$/.test(isbn)) {
      const sum = [...isbn.slice(0, 12)].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
      const expected = (10 - sum % 10) % 10;
      return { value: isbn, actual: Number(isbn[12]), expected, status: expected === Number(isbn[12]) ? 'valid' : 'invalid' };
    }
    if (/^\d{9}[\dX]$/.test(isbn)) {
      const total = [...isbn].reduce((sum, digit, i) => sum + (digit === 'X' ? 10 : Number(digit)) * (10 - i), 0);
      return { value: isbn, status: total % 11 ? 'invalid' : 'valid' };
    }
    return { value: isbn, status: 'malformed' };
  };

  function printedIsbn(text) {
    const numbers=String(text??'').replace(/[٠-٩۰-۹]/gu,char=>String(char.charCodeAt(0)%16));
    const candidates=new Set();
    for(const line of numbers.split(/\r?\n/u)){
      for(const match of line.matchAll(/(?<!\d)(?:97[89])(?:[ \t\p{Dash_Punctuation}]*\d){10}(?![ \t\p{Dash_Punctuation}]*\d)/gu)){
        candidates.add(match[0].replace(/\D/gu,''));
      }
    }
    return [...candidates];
  }

  function field(tag, indicators, ...pairs) {
    return { tag, indicators, values: pairs.filter(([, value]) => clean(value)).map(([code, value]) => [code, clean(value)]) };
  }

  function build(state) {
    const m = state.metadata;
    const author = clean(m.creator);
    const language = clean(m.language);
    const year = clean(m.year);
    const country = clean(m.country);
    const translation = m.translation === 'yes';
    const isa = isbnCheck(m.isbn);
    const date = state.created.slice(2, 10).replaceAll('-', '');
    const fixed = date + (year ? 's' + year : 'n' + 'uuuu') + '\\\\\\\\' +
      country.padEnd(3,'\\').slice(0,3) + '||||\\\\' + '\\\\\\\\' +
      '\\00|\\0|' + (language || 'und') + '\\d';
    const f = [
      {tag:'LDR', control: '00000nam a22000005i 4500'},
      {tag:'001', control: state.id},
      {tag:'008', control: fixed},
    ];
    if (isa.status === 'valid' || (isa.value && m.isbnDecision === 'invalid')) f.push(field('020','\\\\',[isa.status === 'valid' ? 'a' : 'z', isa.value]));
    f.push(field('040','\\\\',['a',m.agency],['b','ara'],['c',m.agency],['e','rda']));
    if (translation || m.originalLanguage) f.push(field('041',translation ? '1\\' : '0\\',['a',language],['h',m.originalLanguage]));
    if (m.geography) f.push(field('043','\\\\',['a',m.geography]));
    if (country) f.push(field('044','\\\\',['a',country]));
    if (m.lcc) f.push(field('050','\\4',['a',m.lcc],['b',m.cutter]));
    if (m.ddc) f.push(field('082','04',['a',m.ddc],['2',m.ddcEdition]));
    if (author) f.push(field('100','1\\',['a',author],['e','author']));
    if (translation && m.originalTitle && author) f.push(field('240','10',['a',m.originalTitle],['l',m.translationLanguage]));
    const skip = Number(m.nonfiling);
    const titleIndicators = (author ? '1' : '0') + (Number.isInteger(skip) && skip >= 0 && skip <= 9 ? String(skip) : '0');
    f.push(field('245',titleIndicators,['a',m.title],['b',m.subtitle],['c',m.responsibility]));
    if (m.edition) f.push(field('250','\\\\',['a',m.edition]));
    f.push(field('264','\\1',['a',m.place],['b',m.publisher],['c',year]));
    f.push(field('300','\\\\',['a',m.extent],['c',m.dimensions]));
    f.push(field('336','\\\\',['a','text'],['b','txt'],['2','rdacontent']));
    f.push(field('337','\\\\',['a','unmediated'],['b','n'],['2','rdamedia']));
    f.push(field('338','\\\\',['a','volume'],['b','nc'],['2','rdacarrier']));
    for (const [tag,key] of [['500','notes'],['504','bibliography'],['520','summary']]) if (m[key]) f.push(field(tag,'\\\\',['a',m[key]]));
    for (const subject of lines(m.subjects)) f.push(field('650','\\0',['a',subject]));
    for (const name of lines(m.contributors)) f.push(field('700','1\\',['a',name]));
    if (m.local977) f.push(field('977','\\\\',['a',m.local977]));
    return f.filter((entry) => entry.control !== undefined || entry.values.length);
  }

  function validate(state) {
    const m = state.metadata;
    const errors = [];
    const warnings = [];
    for (const [key,label] of [['title','العنوان'],['language','رمز لغة النص'],['agency','رمز وكالة الفهرسة'],['year','سنة النشر'],['country','رمز بلد النشر'],['extent','الوصف المادي'],['match','قرار المطابقة'],['matchNote','تعليل المطابقة'],['reviewer','اسم المفهرس']]) {
      if (!clean(m[key])) errors.push('استكمل ' + label + '.');
    }
    if (m.language && !/^[a-z]{3}$/.test(clean(m.language))) errors.push('رمز لغة النص يحتاج ثلاثة أحرف لاتينية صغيرة.');
    if (m.originalLanguage && !/^[a-z]{3}$/.test(clean(m.originalLanguage))) errors.push('رمز اللغة الأصلية يحتاج ثلاثة أحرف لاتينية صغيرة.');
    if (m.country && !/^[a-z]{2,3}$/.test(clean(m.country))) errors.push('تحقق من رمز بلد النشر في قائمة MARC.');
    if (m.year && !/^\d{4}$/.test(clean(m.year))) errors.push('اكتب سنة النشر بأربع خانات.');
    if (m.agency && !/^[A-Za-z][A-Za-z0-9-]{1,30}$/.test(clean(m.agency))) errors.push('تحقق من رمز الوكالة وأدخل الرمز المعتمد بحروف لاتينية.');
    if (Object.values(m).some((value)=>clean(value).includes('|'))) errors.push('احذف الرمز | من القيم النصية، فهو مخصّص لفصل حقول MARC الفرعية.');
    if (!/^[0-9]$/.test(String(m.nonfiling ?? ''))) errors.push('راجع قيمة المؤشر الثاني لحقل 245.');
    if (lines(m.subjects).length > 4) errors.push('راجع رؤوس LCSH. الحد المعتمد أربعة رؤوس.');
    if (m.translation === 'yes' && (!clean(m.creator) || !clean(m.originalTitle) || !clean(m.originalLanguage) || !clean(m.translationLanguage))) warnings.push('استكمل شواهد العمل الأصلي وبيانات اللغة إن توفرت.');
    const check=isbnCheck(m.isbn);
    if (check.value && ['invalid','malformed'].includes(check.status) && m.isbnDecision !== 'invalid') errors.push('احسم كيفية تسجيل ISBN غير الصحيح في مسار الاستلام.');
    if (!Object.keys(state.pages).length && !state.sources.length) errors.push('أضف صورة أو شاهدًا لضبط مصدر البيانات.');
    if (!m.lcc || !m.ddc) warnings.push('استكمل 050 و082 من مصادر موثوقة عند توفرها.');
    if ((m.lcc || m.ddc) && !clean(m.classEvidence)) warnings.push('دوّن شاهد التصنيف ومبرر الرقم.');
    if (!lines(m.subjects).length) warnings.push('لم تُسند رؤوس موضوعات بعد.');
    if (!clean(m.place) || !clean(m.publisher)) warnings.push('بيانات مكان النشر أو الناشر ناقصة.');
    if (build(state).find(({tag})=>tag==='008').control.length !== 40) errors.push('يتطلب حقل 008 أربعين خانة.');
    return {errors,warnings};
  }

  const mrk = (fields) => fields.map(({tag,control,indicators,values}) =>
    '=' + tag + '  ' + (control ?? (indicators + values.map(([code,value])=>'|'+code+value).join('')))).join('\r\n')+'\r\n';
  const csvValue = (input) => {
    const val = String(input ?? '');
    return '"' + (/^\s*[=+\-@]/u.test(val) ? "'" : '') + val.replaceAll('"','""') + '"';
  };
  const csv = (fields) => '\uFEFF' + [['tag','indicators','subfield','value'],...fields.flatMap(f=>f.control !== undefined ?
    [[f.tag,'','',f.control]] : f.values.map(([code,value])=>[f.tag,f.indicators,code,value]))].map(row=>row.map(csvValue).join(',')).join('\r\n') + '\r\n';
  function bibframe(state) {
    const m = state.metadata;
    const workId = 'urn:cataloging:' + state.id + ':work';
    const instanceId = 'urn:cataloging:' + state.id + ':instance';
    const subjects = lines(m.subjects);
    const classification = [];
    if (clean(m.lcc)) classification.push({'@type':'bf:ClassificationLcc','bf:classificationPortion':clean(m.lcc),...(clean(m.cutter)?{'bf:itemPortion':clean(m.cutter)}:{})});
    if (clean(m.ddc)) classification.push({'@type':'bf:ClassificationDdc','bf:classificationPortion':clean(m.ddc),...(clean(m.ddcEdition)?{'bf:edition':clean(m.ddcEdition)}:{})});
    const work = {'@id':workId,'@type':'bf:Work','bf:title':{'@type':'bf:Title','bf:mainTitle':clean(m.title)},
      'bf:language':{'@id':'http://id.loc.gov/vocabulary/languages/'+clean(m.language)}};
    if (clean(m.creator)) work['bf:contribution']={'@type':'bf:Contribution','bf:agent':{'@type':'bf:Person','rdfs:label':clean(m.creator)},'bf:role':{'@id':'http://id.loc.gov/vocabulary/relators/aut'}};
    if (subjects.length) work['bf:subject']=subjects.map(label=>({'@type':'bf:Topic','rdfs:label':label}));
    if (classification.length) work['bf:classification']=classification;
    const instance = {'@id':instanceId,'@type':'bf:Instance','bf:instanceOf':{'@id':workId},
      'bf:title':{'@type':'bf:Title','bf:mainTitle':clean(m.title)},
      'bf:provisionActivityStatement':[m.place,m.publisher,m.year].map(clean).filter(Boolean).join('، '),
      'bf:extent':{'@type':'bf:Extent','rdfs:label':clean(m.extent)}};
    if (isbnCheck(m.isbn).status==='valid') instance['bf:identifiedBy']={'@type':'bf:Isbn','rdf:value':isbnValue(m.isbn)};
    return {'@context':{bf:'http://id.loc.gov/ontologies/bibframe/',rdfs:'http://www.w3.org/2000/01/rdf-schema#',rdf:'http://www.w3.org/1999/02/22-rdf-syntax-ns#'},'@graph':[work,instance]};
  }
  const signature = (state) => JSON.stringify([state.id,state.metadata,state.pages,state.sources]);
  return {clean,lines,isbnCheck,printedIsbn,build,validate,mrk,csv,bibframe,signature};
})();
if (typeof module !== 'undefined') module.exports = Studio;
