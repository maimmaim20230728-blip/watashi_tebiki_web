'use strict';
/* 画面: いま電話(だれから・ようけん・いつまで・おりかえし先 の4欄・大きな字・直近5件だけ保存)
   ・保存キー tebiki.calls.v1 = [{ id, f:[4], at }](新しい順・5件まで) / 書きかけ = tebiki.call.draft
   ・「欄を からにする」は二段階(電話中の押し間違いで聞き取ったメモを消さない)
   ・さいきんの電話は、大きく見る画面の下で1件ずつ けせる(二段階)
   ・聞き返しの言い方は、タップで大きく見せる(相手に見せる文なので漢字) */
(function(){
  var KEY = 'calls.v1';
  var DRAFT = 'call.draft';
  var MAX = 5;

  /* よみこみ(バックアップ由来の欠けた項目でも落ちないよう整える。id の無い項目には付けて保存し直す) */
  function load(api){
    var v = api.load(KEY, []);
    if(!Array.isArray(v)) return [];
    var P = window.TEBIKI_PARTS, fixed = false;
    var list = v.filter(function(h){ return h && typeof h === 'object' && !Array.isArray(h); }).map(function(h){
      if(typeof h.id !== 'string' || !h.id){ h.id = P.uid(); fixed = true; }
      h.f = P.strs(h.f, 4); h.at = P.num(h.at);
      return h;
    });
    if(fixed) api.save(KEY, list);
    return list;
  }

  var box = null;   // いま描いている入れ物(戻るボタン用)

  /* メモ4欄を「あとで 書く」か だいほんの書きかけに写す(元のメモは そのまま)。書きかけがあれば たずねてから。
     after: draft.afterForm の「なにが あった」へ / script: draft.script(だいほん画面が読んで書きかけにする) */
  function copyTo(api, to, fv, done){
    if(!fv.some(function(x){ return x; })){ api.toast(api.T('screen.call.needAny')); return; }
    var labels = api.T('screen.call.f');
    /* ar(右から左)は、書いた値を1つずつ囲む(U+2068〜U+2069)。電話番号の数字の並びが入れ替わって見えないように */
    function iso(v){ return api.rtl ? '\u2068' + v + '\u2069' : v; }
    var text = labels.map(function(l, i){ return fv[i] ? l + ': ' + iso(fv[i]) : ''; }).filter(function(x){ return x; }).join('\n');
    var key = (to === 'after') ? 'draft.afterForm' : 'draft.scriptForm';
    function go(){
      if(to === 'after'){
        if(!api.save(key, { id:null, tag:'phone', f:[text, '', '', ''] })){ api.toast(api.T('common.storageFull')); return; }
      } else {
        var title = [fv[0], fv[1]].filter(function(x){ return x; }).join(window.TEBIKI_PARTS.SEP) || api.T('screen.call.title');
        if(!api.save('draft.script', { tag:'phone', title:title, body:text })){ api.toast(api.T('common.storageFull')); return; }
      }
      if(done) done();
      api.go(to);
    }
    var form = api.load(key, null);
    var writing = form && typeof form === 'object' && (to === 'after'
      ? window.TEBIKI_PARTS.strs(form.f, 4).join('').trim()
      : (String(form.title || '').trim() || String(form.body || '').trim()));
    if(!writing){ go(); return; }
    api.ask(api.T(to === 'after' ? 'screen.call.afterAsk' : 'screen.call.scriptAsk'), function(ok){ if(ok) go(); }, false);
  }
  function copyRow(api, id, get, done){
    var row = api.el('div', 'btn-row call-copy');
    ['after','script'].forEach(function(to){
      var b = api.el('button', 'btn', api.T(to === 'after' ? 'screen.call.toAfter' : 'screen.call.toScript'));
      b.id = id + '-' + to;
      api.Tap.bind(b, function(){ copyTo(api, to, get(), done); });
      row.appendChild(b);
    });
    return row;
  }

  window.SCREENS.register('call', {
    /* 戻るボタン(Play版・2026-09-29): 「欄を からにする」の確かめ中なら いいえ と同じ。そうでなければ来た画面へ
       (4つの欄は入れるたびに書きかけとして残すので、離れても消えない=確かめない) */
    back: function(api){ return !!(box && window.TEBIKI_PARTS.disarm(box)); },
    render: function(c, api){
      var P = window.TEBIKI_PARTS;
      box = c;
      function again(){ c.textContent = ''; window.SCREENS.get('call').render(c, api); }
      c.appendChild(api.el('h1', 'scr-title', api.T('screen.call.title')));
      c.appendChild(api.el('p', 'hint', api.T('screen.call.hint')));

      var draft = api.load(DRAFT, null);
      var vals = (draft && typeof draft === 'object') ? P.strs(draft.f, 4) : ['', '', '', ''];
      var labels = api.T('screen.call.f'), phs = api.T('screen.call.fPh');
      var inputs = [];
      for(var i = 0; i < 4; i++){
        var f = P.field(api, { label:labels[i], ph:phs[i], value:vals[i], id:'call-f' + i, cls:'call-input', nodirty:true });   // 入れるたびに書きかけとして残す
        inputs.push(f.input);
        f.input.addEventListener('input', function(){ api.save(DRAFT, { f:inputs.map(function(x){ return x.value; }) }); });
        c.appendChild(f.wrap);
      }
      function current(){ return inputs.map(function(x){ return x.value.trim(); }); }
      function blocks(fv){ return labels.map(function(l, i){ return { label:l, value:fv[i] }; }); }

      var row = api.el('div', 'btn-row');
      var show = api.el('button', 'btn primary', api.T('screen.call.show')); show.id = 'call-show';
      api.Tap.bind(show, function(){
        var fv = current();
        /* 欄が全部空のまま見せると、見出しと「とじる」だけの白い画面になる(2026-10-30)。ほぞんと同じ案内を出す */
        if(!fv.some(function(x){ return x; })){ api.toast(api.T('screen.call.needAny')); return; }
        P.overlay(api, { head:api.T('screen.call.title'), blocks:blocks(fv) });
      });
      var save = api.el('button', 'btn primary', api.T('screen.call.save')); save.id = 'call-save';
      api.Tap.bind(save, function(){
        var fv = current();
        if(!fv.some(function(x){ return x; })){ api.toast(api.T('screen.call.needAny')); return; }
        var list = load(api);
        list.unshift({ id:P.uid(), f:fv, at:Date.now() });
        if(list.length > MAX) list.length = MAX;
        if(!api.save(KEY, list)){ api.toast(api.T('common.storageFull')); return; }
        api.remove(DRAFT);
        api.toast(api.T('common.saved'));
        again();
      });
      row.appendChild(show); row.appendChild(save);
      c.appendChild(row);
      /* 欄を からにする(二段階) */
      c.appendChild(P.confirmRow(api, { id:'call-clear', cls:'btn', label:api.T('screen.call.clear'), ask:api.T('screen.call.clearConfirm'), onYes:function(){
        api.remove(DRAFT);
        again();
      } }));
      /* いまの4欄を 打ち直さずに写す */
      c.appendChild(copyRow(api, 'call-to', current));
      c.appendChild(api.el('p', 'hint', api.T('screen.call.copyNote')));

      /* 聞き返しの言い方(相手に見せる文なので漢字。タップで大きく) */
      c.appendChild(api.el('h2', 'sec-h', api.T('screen.call.askBack')));
      var phrases = api.T('screen.call.askPhrases');
      var pul = api.el('ul', 'list'); pul.id = 'call-phrases';
      phrases.forEach(function(p, i){
        var li = api.el('li', 'tappable');
        li.setAttribute('data-i', String(i));
        li.appendChild(api.el('div', 'grow', p));
        api.Tap.bind(li, function(){ P.overlay(api, { blocks:[{ value:p }] }); });
        pul.appendChild(li);
      });
      c.appendChild(pul);

      /* 直近5件(タップで大きく見る。その下で けせる) */
      c.appendChild(api.el('h2', 'sec-h', api.T('screen.call.recent')));
      var ul = api.el('ul', 'list'); ul.id = 'call-recent';
      var list = load(api);
      if(!list.length) ul.appendChild(api.el('li', 'empty', api.T('screen.call.empty')));
      /* 5件そろったら、次の ほぞんで いちばん古い電話が消えることを 先に知らせる(2026-12-23) */
      if(list.length >= MAX){ var fn = api.el('p', 'note', api.T('screen.call.full')); fn.id = 'call-full'; c.appendChild(fn); }
      list.forEach(function(h){
        var li = api.el('li', 'tappable');
        li.setAttribute('data-id', h.id);
        var g = api.el('div', 'grow');
        g.appendChild(api.el('div', 'dict-word', h.f[0] + (h.f[1] ? P.SEP + h.f[1] : '')));
        var sub = P.joined([P.fmt(h.at, api.lang), h.f[2] ? labels[2] + ': ' + h.f[2] : '']);
        if(sub) g.appendChild(api.el('div', 'hint', sub));
        li.appendChild(g);
        li.appendChild(api.el('span', 'hint', '›'));
        api.Tap.bind(li, function(){
          var ov = P.overlay(api, { head:P.fmt(h.at, api.lang), blocks:blocks(h.f) });
          var del = P.confirmRow(api, { id:'call-del', onYes:function(){
            api.save(KEY, load(api).filter(function(x){ return x.id !== h.id; }));
            ov.remove();
            api.toast(api.T('common.deleted'));
            again();
          } });
          ov.insertBefore(copyRow(api, 'call-memo', function(){ return h.f.slice(); }, function(){ ov.remove(); }), ov.querySelector('#tebiki-ov-close'));
          ov.insertBefore(del, ov.querySelector('#tebiki-ov-close'));
        });
        ul.appendChild(li);
      });
      c.appendChild(ul);
    }
  });
})();
