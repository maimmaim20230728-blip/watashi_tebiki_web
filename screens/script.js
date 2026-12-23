'use strict';
/* 画面: じぶんの だいほん(場面タグ + 題 + 本文・CRUD)
   ・「わたしのルール集」は台本の1章(タグ rule)
   ・保存キー tebiki.scripts.v1 = [{ id, tag, title, body, updated }]
   ・dict 画面からの下書き = tebiki.draft.script(読んだら消す)
   ・書きかけのフォーム = tebiki.draft.scriptForm = { id, tag, title, body }
     (下ナビ・言語切替・再読み込みでも残す。ほぞん / やめる で消す。いま電話の書きかけと同じ考え方)
   ・一覧の下の「文字で 書き出す」= いま絞っている章(タグ)だけを文字にしてコピー */
(function(){
  var KEY = 'scripts.v1';
  var FORM = 'draft.scriptForm';
  var TAGS_ALL = ['work','school','hospital','shop','family','phone','rule'];
  var filter = 'all';
  var query = '';        // ことばで さがす(保存しない)
  var SEARCH_FROM = 5;   // この本数から 検索の欄を出す
  var mode = 'list';     // list / form / detail
  var cur = null;        // 編集中・表示中の1件
  /* 戻るボタン(Play版・2026-09-29) */
  var box = null;        // いま描いている入れ物
  var formNow = null;    // 開いているフォーム { changed() }
  var fromDict = false;  // 辞典の「だいほんを 書く」から来たフォーム(戻る=辞典へ)

  /* よみこみ(バックアップ由来の欠けた項目でも落ちないよう整える。id の無い項目には付けて保存し直す) */
  function load(api){
    var v = api.load(KEY, []);
    if(!Array.isArray(v)) return [];
    var P = window.TEBIKI_PARTS, fixed = false;
    var list = v.filter(function(s){ return s && typeof s === 'object' && !Array.isArray(s); }).map(function(s){
      if(typeof s.id !== 'string' || !s.id){ s.id = P.uid(); fixed = true; }
      if(TAGS_ALL.indexOf(s.tag) < 0) s.tag = 'work';
      s.title = P.str(s.title); s.body = P.str(s.body); s.updated = P.num(s.updated);
      return s;
    });
    if(fixed) api.save(KEY, list);
    return list;
  }
  function store(api, list){ if(!api.save(KEY, list)){ api.toast(api.T('common.storageFull')); return false; } return true; }
  function shown(api){
    return load(api).filter(function(s){ return filter === 'all' || s.tag === filter; })
      .sort(function(a, b){ return b.updated - a.updated; });
  }
  /* 検索の文字をそろえる(辞典と同じ): 全角・半角(NFKC)、大文字・小文字、カタカナ→ひらがな、空白を詰める */
  function norm(t){
    t = String(t == null ? '' : t);
    try{ t = t.normalize('NFKC'); }catch(_){}
    return t.toLowerCase().replace(/[ァ-ヶ]/g, function(c){ return String.fromCharCode(c.charCodeAt(0) - 0x60); }).replace(/\s+/g, '');
  }
  function cleanForm(f){
    return { id:(typeof f.id === 'string') ? f.id : null, tag:(TAGS_ALL.indexOf(f.tag) >= 0) ? f.tag : 'work',
             title:window.TEBIKI_PARTS.str(f.title), body:window.TEBIKI_PARTS.str(f.body),
             from:(f.from === 'dict') ? 'dict' : '' };
  }

  /* 章の書き出し(いま絞っているタグだけ) */
  function exportData(api){
    var P = window.TEBIKI_PARTS;
    var head = api.T('screen.script.title') + (filter !== 'all' ? P.SEP + P.tagName(api, filter) : '');
    var text = shown(api).map(function(s){
      return '■ ' + s.title + '\n' + P.joined([P.tagName(api, s.tag), P.fmt(s.updated, api.lang)]) + (s.body ? '\n' + s.body : '');
    }).join('\n\n');
    return { head:head, text:head + '\n\n' + text };
  }

  function renderList(c, api){
    mode = 'list'; cur = null; formNow = null;
    var P = window.TEBIKI_PARTS;
    c.textContent = '';
    P.toTop();
    c.appendChild(api.el('h1', 'scr-title', api.T('screen.script.title')));
    c.appendChild(api.el('p', 'hint', api.T('screen.script.hint')));
    var add = api.el('button', 'btn primary wide', '＋ ' + api.T('screen.script.add'));
    add.id = 'script-add';
    api.Tap.bind(add, function(){ renderForm(c, api, null); });
    c.appendChild(add);
    if(load(api).length >= SEARCH_FROM){
      var find = P.field(api, { label:api.T('screen.dict.search'), value:query, id:'script-q', nodirty:true });
      find.input.addEventListener('input', function(){ query = find.input.value; draw(); });
      c.appendChild(find.wrap);
    } else query = '';
    c.appendChild(P.chips(api, { all:true, tags:TAGS_ALL, value:filter, onPick:function(t){ filter = t; draw(); } }));
    var ul = api.el('ul', 'list'); ul.id = 'script-list';
    c.appendChild(ul);
    var exp = P.exportBtn(api, 'script-export', function(){ return exportData(api); });
    c.appendChild(exp);
    function draw(){
      ul.textContent = '';
      var list = shown(api);
      exp.classList.toggle('hidden', !list.length);   // 書き出しは いま絞っている章の全部(検索には しぼられない)
      var q = norm(query);
      if(q && list.length){
        list = list.filter(function(s){ return norm(s.title + '\n' + s.body).indexOf(q) >= 0; });
        if(!list.length){ ul.appendChild(api.el('li', 'empty', api.T('screen.dict.noHit'))); return; }
      }
      if(!list.length){
        ul.appendChild(api.el('li', 'empty', filter === 'all' ? api.T('screen.script.empty') : api.T('common.emptyTag').replace('{t}', P.tagName(api, filter))));
        return;
      }
      list.forEach(function(s){
        var li = api.el('li', 'tappable');
        li.setAttribute('data-id', s.id);
        var g = api.el('div', 'grow');
        g.appendChild(api.el('div', 'dict-word', s.title));
        g.appendChild(api.el('div', 'hint', P.joined([P.tagName(api, s.tag), P.fmt(s.updated, api.lang)])));
        li.appendChild(g);
        li.appendChild(api.el('span', 'hint', '›'));
        api.Tap.bind(li, function(){ renderDetail(c, api, s); });
        ul.appendChild(li);
      });
    }
    draw();
  }

  /* vals = 書きかけ({ tag, title, body })があればそれを入れる
     base = 戻るボタンで「書いたことを すてますか」と たずねるかの比べる元(辞典から来た下書き。無ければ 元の台本 か 空) */
  function renderForm(c, api, s, vals, base){
    mode = 'form'; cur = s;
    var P = window.TEBIKI_PARTS;
    c.textContent = '';
    P.toTop();
    c.appendChild(api.el('h1', 'scr-title', s ? api.T('screen.script.edit') : api.T('screen.script.add')));
    var tagWrap = api.el('div', 'field');
    tagWrap.appendChild(api.el('label', null, api.T('screen.script.tag')));
    var sel = P.tagSelect(api, { tags:TAGS_ALL, value:vals ? vals.tag : (s ? s.tag : (filter !== 'all' ? filter : 'work')) });
    sel.id = 'script-tag';
    tagWrap.appendChild(sel);
    c.appendChild(tagWrap);
    /* 書くたびに書きかけとして残す欄なので nodirty(戻るボタンの確かめは下の formNow.changed で出す) */
    var fName = P.field(api, { label:api.T('screen.script.name'), ph:api.T('screen.script.namePh'), value:vals ? vals.title : (s ? s.title : ''), id:'script-name', nodirty:true });
    c.appendChild(fName.wrap);
    var fBody = P.field(api, { label:api.T('screen.script.body'), ph:api.T('screen.script.bodyPh'), value:vals ? vals.body : (s ? s.body : ''), multi:true, rows:6, id:'script-body', nodirty:true });
    c.appendChild(fBody.wrap);
    var b0 = base || (s ? { title:s.title, body:s.body } : { title:'', body:'' });
    formNow = { changed:function(){ return fName.input.value !== b0.title || fBody.input.value !== b0.body; } };
    c.appendChild(api.el('p', 'hint', api.T('common.optional')));
    /* 書きかけを残す(開いた時点と、書くたび・ばめんを変えるたび)
       ・あたらしく書くフォームで まだ何も書いていないときは残さない(離れて戻ったら一覧を見せる) */
    function keep(){
      if(!s && !fName.input.value && !fBody.input.value){ api.remove(FORM); return; }
      api.save(FORM, { id:s ? s.id : null, tag:sel.value, title:fName.input.value, body:fBody.input.value, from:(fromDict ? 'dict' : '') });
    }
    fName.input.addEventListener('input', keep);
    fBody.input.addEventListener('input', keep);
    sel.addEventListener('change', keep);
    keep();
    var row = api.el('div', 'btn-row');
    var save = api.el('button', 'btn primary', api.T('common.save')); save.id = 'script-save';
    var cancel = api.el('button', 'btn', api.T('common.cancel')); cancel.id = 'script-cancel';
    api.Tap.bind(save, function(){
      var title = fName.input.value.trim();
      if(!title){ api.toast(api.T('screen.script.needName')); return; }
      var list = load(api);
      var item = s ? list.filter(function(x){ return x.id === s.id; })[0] : null;
      if(!item){ item = { id:P.uid() }; list.push(item); }
      item.tag = sel.value; item.title = title; item.body = fBody.input.value; item.updated = Date.now();
      if(store(api, list)){ api.remove(FORM); fromDict = false; api.toast(api.T('common.saved')); renderDetail(c, api, item); }
    });
    api.Tap.bind(cancel, function(){ api.remove(FORM); fromDict = false; if(s) renderDetail(c, api, s); else renderList(c, api); });
    row.appendChild(save); row.appendChild(cancel);
    c.appendChild(row);
  }

  function renderDetail(c, api, s){
    mode = 'detail'; cur = s; formNow = null;
    var P = window.TEBIKI_PARTS;
    c.textContent = '';
    P.toTop();
    var back = api.el('button', 'btn', '‹ ' + api.T('common.back')); back.id = 'script-back';
    api.Tap.bind(back, function(){ renderList(c, api); });
    c.appendChild(back);
    c.appendChild(api.el('h1', 'scr-title', s.title));
    c.appendChild(api.el('p', 'hint', P.joined([P.tagName(api, s.tag), P.fmt(s.updated, api.lang)])));
    var card = api.el('div', 'card');
    card.appendChild(api.el('p', 'pre dict-text', s.body || ''));
    c.appendChild(card);
    var row = api.el('div', 'btn-row');
    var show = api.el('button', 'btn primary', api.T('screen.script.show')); show.id = 'script-show';
    api.Tap.bind(show, function(){ P.overlay(api, { head:s.title, blocks:[{ label:P.tagName(api, s.tag), value:s.body || '' }] }); });
    var edit = api.el('button', 'btn', api.T('common.edit')); edit.id = 'script-edit';
    api.Tap.bind(edit, function(){ renderForm(c, api, s); });
    row.appendChild(show); row.appendChild(edit);
    c.appendChild(row);
    c.appendChild(P.confirmRow(api, { id:'script-del', onYes:function(){
      store(api, load(api).filter(function(x){ return x.id !== s.id; }));
      api.toast(api.T('common.deleted'));
      renderList(c, api);
    } }));
  }

  window.SCREENS.register('script', {
    /* 戻るボタン(Play版・2026-09-29): 画面の中の段を1つ戻す
       ・「けす」の確かめ中 → いいえ と同じ
       ・フォーム → やめる と同じ(書きかけを消して 元の台本 か 一覧へ)。書いたことがあれば先に たずねる(やめる=そのまま)。
         辞典から来たフォームは 辞典へ戻る
       ・台本を見ている → 「‹ もどる」と同じ(一覧へ) / 一覧 → 来た画面へ */
    back: function(api){
      var P = window.TEBIKI_PARTS;
      if(!box) return false;
      if(P.disarm(box)) return true;
      if(mode === 'form' && formNow){
        /* 書いたことがあれば、アプリの中の確かめの窓(api.ask)で たずねてから(はい=すてる)。いいえ=そのまま */
        if(formNow.changed()){
          P.askDiscard(api, function(ok){
            if(!ok) return;
            api.remove(FORM);
            var s2 = cur;
            formNow = null;
            if(fromDict){ fromDict = false; mode = 'list'; cur = null; api.backDefault(); return; }
            if(s2) renderDetail(box, api, s2); else renderList(box, api);
          });
          return true;
        }
        api.remove(FORM);
        var s = cur;
        formNow = null;
        if(fromDict){ fromDict = false; mode = 'list'; cur = null; return false; }
        if(s) renderDetail(box, api, s); else renderList(box, api);
        return true;
      }
      if(mode === 'detail'){ renderList(box, api); return true; }
      return false;
    },
    render: function(c, api){
      box = c;
      fromDict = false;
      /* 辞典からの下書き(読んだら消して、書きかけとして持ち直す) */
      var draft = api.load('draft.script', null);
      if(draft && typeof draft === 'object'){
        api.remove('draft.script');
        var d = cleanForm(draft);
        fromDict = true;
        renderForm(c, api, null, d, { title:d.title, body:d.body });
        return;
      }
      /* 書きかけのフォーム(下ナビ・言語切替・再読み込みのあとも同じ中身で開く) */
      var form = api.load(FORM, null);
      if(form && typeof form === 'object' && !Array.isArray(form)){
        var f = cleanForm(form);
        var s = f.id ? (load(api).filter(function(x){ return x.id === f.id; })[0] || null) : null;
        fromDict = (f.from === 'dict');
        renderForm(c, api, s, f);
        return;
      }
      if(mode === 'detail' && cur){
        var still = load(api).filter(function(x){ return x.id === cur.id; })[0];
        if(still){ renderDetail(c, api, still); return; }
      }
      renderList(c, api);
    }
  });
})();
