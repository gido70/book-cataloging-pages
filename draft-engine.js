'use strict';

const DraftEngine = (() => {
  // An optional authenticated relay can bind a model without exposing its credentials to the browser.
  async function propose(endpoint, evidence, candidates, signal) {
    if (!endpoint) return {status:'disconnected',proposals:[]};
    const target=new URL(endpoint,location.origin);
    if (target.origin!==location.origin || target.pathname!=='/api/cataloging/draft' || target.search || target.hash) {
      return {status:'unavailable',proposals:[]};
    }
    try {
      const response=await fetch(target,{method:'POST',credentials:'same-origin',redirect:'error',
        headers:{'Content-Type':'application/json','Accept':'application/json'},
        body:JSON.stringify({evidence,candidates}),signal});
      if (!response.ok) return {status:'unavailable',proposals:[]};
      const result=await response.json();
      if (!Array.isArray(result.proposals)) return {status:'unavailable',proposals:[]};
      const witnesses=new Map(evidence.map(item=>[item.id,item]));
      const proposals=result.proposals.slice(0,60).flatMap(item=>{
        if (!item || !Object.hasOwn(CatalogAutomation.fields,item.field) ||
          CatalogAutomation.staffFields.includes(item.field) || item.field==='isbn' ||
          typeof item.value!=='string' || !Array.isArray(item.evidence)) return [];
        const witness=item.evidence.map(id=>witnesses.get(id)).find(item=>item?.text);
        const value=CatalogAutomation.clean(item.value);
        if (!witness || !value || value.length>200 || /[|\uFFFD]/u.test(value)) return [];
        return [{field:item.field,value,source:witness.label,role:witness.role,url:witness.url,model:true}];
      });
      return {status:'ready',proposals};
    } catch {
      return {status:'unavailable',proposals:[]};
    }
  }

  return {propose};
})();
