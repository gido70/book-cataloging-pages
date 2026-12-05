'use strict';

const CatalogAutomation = (() => {
  const clean = value => String(value ?? '').trim().replace(/\s+/gu, ' ');
  const key = value => clean(value).normalize('NFKD').replace(/\p{Mark}|ـ/gu, '')
    .toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const equal = (left, right) => Boolean(key(left) && key(left) === key(right));
  const year = value => clean(value).match(/(?:^|\D)((?:18|19|20)\d{2})(?!\d)/u)?.[1] || '';
  const staffFields = ['agency', 'reviewer'];
  const fields = {
    title:'العنوان', subtitle:'بقية العنوان', creator:'المؤلف', responsibility:'بيان المسؤولية',
    isbn:'ISBN المطبوع', edition:'بيان الطبعة', year:'سنة النشر', publisher:'الناشر', place:'مكان النشر',
    country:'رمز بلد النشر', language:'لغة النص', extent:'الوصف المادي', lcc:'050 · تصنيف الكونغرس',
    ddc:'082 · تصنيف ديوي', subjects:'650 · رؤوس الموضوعات', agency:'040 · رمز الوكالة', reviewer:'اسم المفهرس',
  };
  const required = ['title','year','country','language','extent','agency','reviewer'];

  function photoHints(pages, isbnCheck, printedIsbn) {
    const photos = {};
    const add = (field, value, role, line, explicit=false) => {
      if (!clean(value)) return;
      (photos[field] ??= []).push({value:clean(value), role, line, explicit});
    };
    for (const role of ['title','verso','cover','back']) {
      const page = pages[role];
      if (!page?.text) continue;
      const rows = page.text.split(/\r?\n/u).map(clean).filter(Boolean);
      for (const line of rows) {
        for (const number of printedIsbn(line)) add('isbn',number,role,line);
        const marked = line.match(/^(?:عنوان الكتاب|العنوان|Title)\s*[:：]\s*(.+)$/iu);
        if (marked) add('title',marked[1],role,line,true);
        const agent = line.match(/^(?:تأليف|تاليف|المؤلف|Author|Written by)\s*[:：]?\s+(.+)$/iu);
        if (agent && ['title','cover'].includes(role)) {
          add('creator',agent[1],role,line,true);
          add('responsibility',line,role,line,true);
        }
        if (role === 'title' || role === 'verso') {
          const pub = line.match(/^(الناشر|Publisher|مكان النشر|Publication place|سنة النشر|Publication year|الطبعة|Edition)\s*[:：]\s*(.+)$/iu);
          if (pub) {
            const names = {'الناشر':'publisher',publisher:'publisher','مكان النشر':'place','publication place':'place',
              'سنة النشر':'year','publication year':'year','الطبعة':'edition',edition:'edition'};
            const field = names[pub[1].toLowerCase()];
            add(field,field === 'year' ? year(pub[2]) : pub[2],role,line,true);
          }
        }
      }
      const isTitleLine = line => {
        const letters = line.match(/\p{L}/gu) || [];
        const arabic = line.match(/\p{Script=Arabic}/gu) || [];
        return letters.length >= 12 && line.split(' ').length >= 2 && line.length <= 160 &&
          (!arabic.length || arabic.length / letters.length > .85) &&
          !/^(?:تأليف|تاليف|الناشر|الطبعة|جميع الحقوق|حقوق الطبع|Author|Copyright|Published by)(?:[\s:：]|$)/iu.test(line);
      };
      if (role === 'title' || role === 'cover') {
        const candidates = (page.lines || []).filter(entry=>isTitleLine(entry.text))
          .sort((a,b)=>b.height-a.height || a.top-b.top);
        const leading = candidates[0]?.text || rows.find(isTitleLine);
        const lineIndex = rows.indexOf(leading);
        const next = lineIndex >= 0 ? rows[lineIndex+1] : '';
        if (leading && next && isTitleLine(next) && leading.length+next.length<150) {
          add('title',leading+' '+next,role,leading+'\n'+next);
        }
        if (leading) add('title',leading,role,leading);
        for (const source of candidates.slice(1,3)) add('title',source.text,role,source.text);
      }
    }
    const identifiers = [...new Set((photos.isbn || []).map(item=>item.value))];
    const isbn = identifiers.length === 1 && isbnCheck(identifiers[0]).status === 'valid' ? identifiers[0] : '';
    return {photos, isbn, titles:[...new Set((photos.title || []).map(item=>item.value))].slice(0,3)};
  }

  function assess(edition, hints) {
    const photos = hints.photos;
    const title = (photos.title || []).some(item=>equal(item.value,edition.title));
    const creator = (photos.creator || []).some(item=>equal(item.value,edition.creator));
    const published = (photos.year || []).some(item=>equal(item.value,edition.year));
    const publisher = (photos.publisher || []).some(item=>equal(item.value,edition.publisher));
    const isbn = Boolean(hints.isbn && edition.isbns?.includes(hints.isbn));
    const contradictions = [];
    for (const [field,label] of [['year','سنة النشر'],['publisher','الناشر'],['edition','بيان الطبعة']]) {
      if (edition[field] && photos[field]?.length && !photos[field].some(item=>equal(item.value,edition[field]))) {
        contradictions.push(label);
      }
    }
    if (hints.isbn && edition.isbns?.length && !isbn) contradictions.push('ISBN');
    if (edition.format === 'electronic') contradictions.push('التجسيد الإلكتروني');
    const eligible = !contradictions.length && edition.format === 'print' &&
      ((isbn && (title || (hints.identifierFromInput && !photos.title?.length))) || (title && creator && published && publisher));
    return {...edition,eligible,contradictions,score:(isbn?8:0)+(title?5:0)+(creator?2:0)+(published?2:0)+(publisher?2:0)};
  }

  function draft(hints, editions, sources) {
    const ranked = editions.map(item=>assess(item,hints)).filter(item=>item.score>0)
      .sort((left,right)=>right.score-left.score);
    const winners = ranked.filter(item=>item.eligible);
    const match = winners.length === 1 ? winners[0] : null;
    const rows = Object.entries(fields).map(([field,label])=>{
      const fromPhoto = (hints.photos[field] || []).map(item=>({...item,source:'صورة '+item.role}));
      const fromCatalog = ranked.slice(0,4).flatMap(item=>{
        const values=item.options?.[field] || (item[field] ? [item[field]] : []);
        return values.slice(0,3).map(value=>({value,source:item.source,url:item.url}));
      });
      if (field === 'isbn' && !fromPhoto.length) {
        for (const item of ranked.slice(0,4)) {
          for (const number of (item.isbns || []).slice(0,2)) fromCatalog.push({value:number,source:item.source,url:item.url});
        }
      }
      const choices = [...fromPhoto,...fromCatalog];
      const corroborated = fromPhoto.find(item=>match && equal(item.value,match[field]));
      const competingTitle = field === 'title' && fromPhoto.some(item=>item.role==='title') &&
        !fromPhoto.some(item=>item.role==='title' && match && equal(item.value,match.title));
      const photoConflict = field!=='title' && new Set(fromPhoto.map(item=>key(item.value))).size>1;
      const trusted = photoConflict || competingTitle ? null : field==='isbn' && hints.isbn && match ?
        fromPhoto.find(item=>item.value===hints.isbn) : corroborated ||
        (match && ['year','publisher','place','extent','edition','language'].includes(field) && match[field] ?
          {value:match[field],source:match.source,url:match.url} : null);
      const classification = ['lcc','ddc','subjects'].includes(field);
      let reason = '';
      if (!trusted && (choices.length || required.includes(field) || classification)) {
        reason = photoConflict ? 'القيم المقروءة تتعارض.' : classification ? 'يلزم فحص المصدر والموضوع قبل اعتماد القيمة.' :
          choices.length ? 'القيمة مقترحة. راجع المقارنة والشاهد.' : 'لم تتوفر قيمة مدعومة.';
      }
      const explicit = fromPhoto.filter(item=>item.explicit && item.role!=='back' && item.value.length<=180 &&
        !/\uFFFD|[|]{2,}/u.test(item.value));
      const isbnCandidate = hints.isbn ? ranked.find(item=>item.isbns?.includes(hints.isbn) && !item.contradictions.length) : null;
      const keyedSuggestion = isbnCandidate && ['title','creator','subtitle','year','publisher','place','extent','language'].includes(field) && isbnCandidate[field] ?
        {value:isbnCandidate[field],source:isbnCandidate.source,url:isbnCandidate.url} : null;
      const supplied = field==='title' && hints.textFromInput ? {value:hints.textFromInput,source:'العنوان المدخل'} :
        field==='isbn' && hints.identifierFromInput ? {value:hints.identifierFromInput,source:'ISBN المدخل'} : null;
      if(supplied) choices.unshift(supplied);
      const provisional = !photoConflict && new Set(explicit.map(item=>key(item.value))).size===1 ? explicit[0] :
        (field==='isbn' && hints.isbn ? fromPhoto.find(item=>item.value===hints.isbn) : null) || keyedSuggestion || supplied;
      return {field,label,choices,trusted,provisional,reason,required:required.includes(field)};
    });
    return {match,ranked,rows,sources};
  }

  return {fields,staffFields,clean,key,year,photoHints,assess,draft};
})();
if (typeof module !== 'undefined') module.exports = CatalogAutomation;
