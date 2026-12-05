'use strict';

const AutoLookup = (() => {
  const {clean,year} = CatalogAutomation;
  const json = async url => {
    const response = await fetch(url, {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
    if (response.status === 404) return null;
    if (!response.ok) throw Error('HTTP '+response.status);
    return response.json();
  };
  const printFormat = value => {
    const format = clean(value);
    if (/ebook|e-book|digital|electronic|audio|kindle/iu.test(format)) return 'electronic';
    if (/paperback|hardcover|hardback|print|mass market/iu.test(format)) return 'print';
    return '';
  };
  const list = values => Array.isArray(values) ? values.filter(value=>typeof value==='string') : [];

  async function openLibrary(hints) {
    const urls = [];
    if (hints.isbn) urls.push(new URL('https://openlibrary.org/isbn/'+hints.isbn+'.json'));
    if (hints.titles.length) {
      const url = new URL('https://openlibrary.org/search.json');
      url.search = new URLSearchParams({title:hints.titles[0],limit:'3',fields:'key,title,author_name,edition_key'}).toString();
      urls.push(url);
    }
    if (!urls.length) return [];
    const results = await Promise.allSettled(urls.map(json));
    if (results.every(result=>result.status==='rejected')) throw Error('تعذّر البحث');
    const items = new Map();
    const ids = new Map();
    for (const result of results) {
      if (result.status!=='fulfilled' || !result.value) continue;
      if (result.value.key && /^\/books\/OL\d+M$/.test(result.value.key)) items.set(result.value.key,result.value);
      for (const work of result.value.docs || []) {
        for (const id of list(work.edition_key).slice(0,2)) {
          if (/^OL\d+M$/.test(id)) ids.set('/books/'+id, {name:list(work.author_name)[0],workTitle:work.title});
        }
      }
    }
    const details = await Promise.allSettled([...ids.keys()].filter(id=>!items.has(id)).slice(0,3)
      .map(async id=>[id,await json('https://openlibrary.org'+id+'.json')]));
    for (const result of details) {
      if (result.status==='fulfilled' && result.value[1]) items.set(...result.value);
    }
    return Promise.all([...items.entries()].map(async ([id,raw])=>{
      let creator = ids.get(id)?.name || '';
      const authorKey = raw.authors?.[0]?.key || raw.authors?.[0]?.author?.key;
      if (!creator && /^\/authors\/OL\d+A$/.test(authorKey || '')) {
        try { creator = (await json('https://openlibrary.org'+authorKey+'.json'))?.name || ''; } catch {}
      }
      const language = raw.languages?.[0]?.key?.match(/^\/languages\/([a-z]{3})$/u)?.[1] || '';
      const pages = typeof raw.number_of_pages==='number' && raw.number_of_pages>0 ? raw.number_of_pages : 0;
      return {source:'Open Library · تسجيلة طبعة',url:'https://openlibrary.org'+id,title:clean(raw.title),
        subtitle:clean(raw.subtitle),creator:clean(creator),year:year(raw.publish_date),publisher:clean(list(raw.publishers)[0]),
        place:clean(list(raw.publish_places)[0]),extent:clean(raw.pagination)||(pages?pages+' صفحة':''),
        language,edition:clean(raw.edition_name),lcc:clean(list(raw.lc_classifications)[0]),
        ddc:clean(list(raw.dewey_decimal_class)[0]),format:printFormat(raw.physical_format),
        options:{lcc:list(raw.lc_classifications),ddc:list(raw.dewey_decimal_class)},
        isbns:[...list(raw.isbn_13),...list(raw.isbn_10)].map(value=>value.replace(/[\s-]/gu,''))};
    }));
  }

  async function digitalCollections(hints) {
    // This endpoint describes digitized items and collections. Its results stay contextual.
    const title = hints.titles[0];
    if (!title) return [];
    const url = new URL('https://www.loc.gov/books/');
    url.search = new URLSearchParams({fo:'json',q:title,c:'3'}).toString();
    const response = await json(url);
    return (response?.results || []).flatMap(item=>{
      const id = typeof item.id==='string' && /^https:\/\/www\.loc\.gov\/item\/[\w-]+\/$/u.test(item.id) ? item.id : '';
      return id && clean(item.title) ? [{title:clean(item.title),url:id}] : [];
    }).slice(0,3);
  }

  async function search(hints, onStatus=()=>{}) {
    const sources = [
      {name:'Open Library · طبعات',run:openLibrary,type:'edition',enabled:Boolean(hints.isbn || hints.titles.length)},
      {name:'مكتبة الكونغرس · المجموعات الرقمية',run:digitalCollections,type:'context',enabled:Boolean(hints.titles.length)},
    ];
    const results = await Promise.all(sources.map(async source=>{
      if (!source.enabled) return {name:source.name,type:source.type,status:'skipped',items:[]};
      try {
        const items=await source.run(hints);
        onStatus(source.name);
        return {name:source.name,type:source.type,status:items.length?'results':'empty',items};
      } catch {
        onStatus(source.name);
        return {name:source.name,type:source.type,status:'failed',items:[]};
      }
    }));
    return {editions:results.filter(item=>item.type==='edition').flatMap(item=>item.items),sources:results};
  }

  return {search};
})();
