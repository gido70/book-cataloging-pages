'use strict';

const pdf = 'https://www.bibalex.org/Attachments/Publications/Files/201603281116003248_26.pdf';
const tunis = 'https://www.bibliotheque.nat.tn/BNTK/doc/SYRACUSE/6205358';
const faisal = 'https://libkoha.alfaisal.edu/cgi-bin/koha/opac-MARCdetail.pl?biblionumber=606736';
const isbn = '9789774521754';
const check = Review.checksum(isbn);

const decisions = {
  year: {
    title: 'سنة نشر الطبعة', tags: '264 / 008',
    description: 'ظهر تاريخان في صفحات الطبعة المطبوعة. راجع موضع كل تاريخ قبل اعتماده.',
    evidence: [
      ['2012 · صفحة العنوان', 'سنة المنشور على صفحة العنوان تدعم إثبات 2012.', pdf + '#page=5'],
      ['2010 · بيانات ما قبل النشر', 'السنة مسجلة في بيان الفهرسة أثناء النشر. تحمل الصفحة نفسها حقوق نشر 2012.', pdf + '#page=6'],
    ],
    reason: 'صفحة العنوان تحمل سنة 2012. التاريخ 2010 ورد في بيانات الفهرسة أثناء النشر.',
    button: 'اعتماد 2012 في المسوّدة', value: '2012',
  },
  isbn: {
    title: 'رقم ISBN المطبوع', tags: '020',
    description: 'يحفظ القرار الرقم الوارد في الكتاب مع بيان أنه أخفق في فحص ISBN-13.',
    evidence: [
      [isbn, 'الرقم كما ورد في ظهر صفحة العنوان.', pdf + '#page=6'],
      ['نتيجة الفحص الحسابي', 'الخانة الأخيرة المطبوعة ' + check.actual + '، والمتوقعة ' + check.expected + '.'],
    ],
    reason: 'الرقم المطبوع أخفق في فحص ISBN-13، فيُحفظ في الحقل الفرعي z.',
    button: 'حفظ الرقم في 020 |z', value: '020 |z',
  },
  agency: {
    title: 'رمز وكالة الفهرسة', tags: '040',
    description: 'أدخل رمزًا لهذه الجولة لإكمال حقلي الوكالة الأصلية والناسخة في المسوّدة التدريبية.',
    evidence: [['ملف التجربة', 'رمز DEMO متاح لإكمال الاختبار، واعتماده هنا يخص هذه النسخة التدريبية.']],
    reason: 'أُدخل الرمز لتجربة اكتمال الحقل 040.',
    button: 'حفظ رمز الوكالة',
  },
  duplicate: {
    title: 'فحص التكرار في العينة', tags: 'مطابقة التجسيد',
    description: 'راجع المرشحين المعروضين. فحص العينة يوثّق القرار التدريبي ضمن السجلين المتاحين.',
    evidence: [
      ['المطبوع · المكتبة الوطنية التونسية', 'المرشح المرجعي لهذه الطبعة المطبوعة. يُستخدم شاهدًا للمطابقة.', tunis],
      ['الإلكتروني · مكتبة جامعة الفيصل', 'مرشح لنفس العمل في تجسيد إلكتروني. يُفصل عن المسوّدة المطبوعة.', faisal],
    ],
    reason: 'طابقت المطبوع في العينة وميّزت سجل النسخة الإلكترونية. يقتصر الفحص على شاهدي التجربة.',
    button: 'تسجيل فحص العينة', value: 'fixture-only',
  },
};

const storageKey = 'cataloging-review-naini-v1';
const el = (id) => document.getElementById(id);
function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Array.isArray(saved.events) && saved.decisions) return saved;
  } catch {
    return Review.fresh();
  }
  return Review.fresh();
}
let state = loadState();
let active = Review.pending(state)[0] || 'year';
let canPersist = true;
let n8nVerified = false;

function persist(next) {
  state = next;
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    canPersist = false;
  }
}
function notice(message) {
  el('notice').textContent = message + (canPersist ? '' : ' التخزين المحلي غير متاح في هذه المعاينة.');
}
function node(tag, text) {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}
function showQueue() {
  const list = Object.entries(decisions).map(([key, decision]) => {
    const item = document.createElement('li');
    const button = node('button', decision.title);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(key === active));
    button.append(node('span', state.decisions[key] ? 'محسوم في المسوّدة' : 'يحتاج قرارًا'));
    button.addEventListener('click', () => {
      active = key;
      showQueue();
      showDecision();
      el('decision-title').focus();
    });
    item.append(button);
    return item;
  });
  el('queue').replaceChildren(...list);
}
function showDecision() {
  const entry = decisions[active];
  el('decision-title').textContent = entry.title;
  el('decision-title').tabIndex = -1;
  el('decision-tags').textContent = entry.tags;
  el('decision-description').textContent = entry.description;
  const sources = entry.evidence.map(([label, detail, url]) => {
    const block = document.createElement('div');
    const description = node('dd', detail);
    if (url) {
      const link = node('a', 'فتح المصدر');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      description.append(' ', link);
    }
    block.append(node('dt', label), description);
    return block;
  });
  el('evidence').replaceChildren(...sources);
  el('agency-control').hidden = active !== 'agency';
  el('agency').required = active === 'agency';
  el('agency').value = state.decisions.agency || '';
  const previous = state.events.filter((event) => event.key === active).at(-1);
  el('reason').value = previous?.reason || entry.reason;
  el('save-decision').textContent = entry.button;
}
function showRecord() {
  const outstanding = Review.pending(state).length;
  const approved = Boolean(state.approval) && outstanding === 0;
  el('status').textContent = approved ? 'معتمدة للتدريب' : outstanding ? 'بانتظار ' + outstanding + ' من القرارات' : 'جاهزة للاعتماد';
  el('status').dataset.tone = outstanding ? 'pending' : 'ready';
  el('mrk').textContent = Review.record(state, catalogRecord);
  el('approve').disabled = outstanding > 0 || approved;
  el('download').disabled = !approved;
  el('approval-label').textContent = approved ? 'اعتُمدت النسخة التدريبية' : 'حالة الاعتماد';
  el('approval-note').textContent = outstanding ? 'يصبح الاعتماد متاحًا بعد استكمال القرارات المطلوبة.' : approved ? 'يمكن الآن تنزيل الإصدار المعتمد.' : 'راجع معاينة MARC ثم اعتمد المسوّدة.';
  el('audit-count').textContent = '(' + state.events.length + ')';
  const entries = state.events.map(({ key, value, reason, time }) => {
    const timestamp = new Date(time).toLocaleString('ar-AE');
    if (key === 'approval') return node('li', 'اعتماد النسخة التدريبية · ' + timestamp);
    const summary = value === 'fixture-only' ? 'أُنجز فحص عينة التجربة' : value;
    return node('li', decisions[key].title + ' · ' + summary + ' · ' + reason + ' · ' + timestamp);
  });
  el('audit').replaceChildren(...(entries.length ? entries : [node('li', 'تظهر هنا القرارات بعد حفظها.')]));
}

el('use-demo').addEventListener('click', () => {
  el('agency').value = 'DEMO';
  el('agency').focus();
});
el('decision-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const value = active === 'agency' ? el('agency').value.trim() : decisions[active].value;
  try {
    const reason = el('reason').value.trim();
    const evidence = reason && active === 'isbn' && n8nVerified ? reason + ' طابقت نتيجة n8n الفحص المحلي.' : reason;
    persist(Review.decide(state, active, value, evidence, new Date().toISOString()));
    showQueue();
    showRecord();
    notice('حُفظ قرار ' + decisions[active].title + '.');
  } catch (error) {
    notice(error.message);
  }
});
el('approve').addEventListener('click', () => {
  try {
    persist(Review.approve(state, catalogRecord, new Date().toISOString()));
    showRecord();
    notice('حُفظ الاعتماد التجريبي لهذا الإصدار.');
  } catch (error) {
    notice(error.message);
  }
});
el('download').addEventListener('click', () => {
  try {
    const text = Review.exportRecord(state, catalogRecord);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Naini_2012_MARC21_Training.mrk';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    notice(error.message);
  }
});

showQueue();
showDecision();
showRecord();
