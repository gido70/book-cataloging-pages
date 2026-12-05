'use strict';

const Review = (() => {
  const steps = ['year', 'isbn', 'agency', 'duplicate'];
  const agencyPattern = /^[A-Za-z][A-Za-z0-9-]{1,19}$/;
  const fresh = () => ({ decisions: {}, events: [], approval: null });
  const pending = (state) => steps.filter((key) => !state.decisions[key]);
  const checksum = (isbn) => {
    if (!/^\d{13}$/.test(isbn)) throw new Error('رقم ISBN-13 يحتاج إلى 13 رقمًا.');
    const sum = [...isbn.slice(0, 12)].reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
    const expected = (10 - sum % 10) % 10;
    return { expected, actual: Number(isbn[12]), valid: expected === Number(isbn[12]) };
  };

  function decide(state, key, value, reason, time) {
    const valid = {
      year: value === '2012',
      isbn: value === '020 |z',
      agency: agencyPattern.test(value),
      duplicate: value === 'fixture-only',
    };
    if (!steps.includes(key) || !valid[key] || !reason.trim()) throw new Error('راجع قيمة القرار وسببه.');
    return {
      decisions: { ...state.decisions, [key]: value },
      events: [...state.events, { key, value, reason: reason.trim(), time }],
      approval: null,
    };
  }

  function record(state, original) {
    const { year, isbn, agency } = state.decisions;
    return original.flatMap((line) => {
      if (line.startsWith('=008') && !year) {
        return [line.slice(0, 12) + 'nuuuu' + line.slice(17)];
      }
      if (line.startsWith('=264  \\1') && !year) return [line.replace(/\|c2012\.$/, '')];
      if (line.startsWith('=020') && !isbn) return [];
      if (line.startsWith('=040') && agency) return ['=040  \\\\|a' + agency + '|bara|c' + agency + '|erda'];
      return [line];
    }).join('\n') + '\n';
  }

  function approve(state, original, time) {
    if (pending(state).length) throw new Error('أكمل القرارات المطلوبة قبل اعتماد المسوّدة.');
    return {
      ...state,
      events: [...state.events, { key: 'approval', time }],
      approval: { time, record: record(state, original) },
    };
  }

  function exportRecord(state, original) {
    if (pending(state).length || !state.approval || state.approval.record !== record(state, original)) {
      throw new Error('اعتمد الإصدار الحالي أولًا.');
    }
    return state.approval.record;
  }


  return { fresh, pending, checksum, decide, record, approve, exportRecord, agencyPattern };
})();
if (typeof module !== 'undefined') module.exports = Review;
