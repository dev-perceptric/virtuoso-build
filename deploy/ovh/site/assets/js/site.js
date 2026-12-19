(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  var hdr = document.getElementById('top');
  var islandOn = false;
  function onScrollHeader() {
    var want = window.scrollY > 140;
    if (want === islandOn) return;
    islandOn = want;
    if (want) {
      hdr.classList.remove('leaving');
      hdr.classList.add('island');
    } else if (reduce) {
      hdr.classList.remove('island');
    } else {
      hdr.classList.add('leaving');
      setTimeout(function () {
        if (!islandOn) hdr.classList.remove('island', 'leaving');
      }, 180);
    }
  }
  window.addEventListener('scroll', onScrollHeader, { passive: true });
  onScrollHeader();

  var dds = Array.prototype.slice.call(document.querySelectorAll('.dd'));
  function closeDDs(except) {
    dds.forEach(function (d) {
      if (d === except) return;
      d.classList.remove('open');
      d.querySelector('.nav-link').setAttribute('aria-expanded', 'false');
    });
  }
  dds.forEach(function (d) {
    var btn = d.querySelector('.nav-link');
    var timer;
    btn.addEventListener('click', function () {
      var open = !d.classList.contains('open');
      closeDDs(d);
      d.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    });
    d.addEventListener('mouseenter', function (e) {
      if (window.matchMedia('(hover: hover)').matches) {
        clearTimeout(timer);
        closeDDs(d);
        d.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
    d.addEventListener('mouseleave', function () {
      if (!window.matchMedia('(hover: hover)').matches) return;
      timer = setTimeout(function () {
        d.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }, 120);
    });
    d.addEventListener('focusout', function (e) {
      if (!d.contains(e.relatedTarget)) {
        d.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }
    });
    d.querySelectorAll('.dd-panel a').forEach(function (a) {
      a.addEventListener('click', function () { closeDDs(); });
    });
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.dd')) closeDDs();
  });

  var burger = document.querySelector('.burger');
  function setMenu(open) {
    hdr.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    root.classList.toggle('menu-lock', open);
  }
  burger.addEventListener('click', function () { setMenu(!hdr.classList.contains('menu-open')); });
  document.querySelectorAll('#mnav a').forEach(function (a) {
    a.addEventListener('click', function () { setMenu(false); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var openDD = document.querySelector('.dd.open');
    if (openDD) {
      closeDDs();
      openDD.querySelector('.nav-link').focus();
    }
    if (hdr.classList.contains('menu-open')) {
      setMenu(false);
      burger.focus();
    }
  });

  var track = document.querySelector('.marquee-track');
  if (track && !reduce) {
    Array.prototype.slice.call(track.children).forEach(function (li) {
      var c = li.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      c.querySelector('img').alt = '';
      track.appendChild(c);
    });
  }

  document.querySelectorAll('.tiles li').forEach(function (li, i) {
    li.style.transitionDelay = (i % 12) * 40 + Math.floor(i / 12) * 60 + 'ms';
  });

  var rvs = document.querySelectorAll('.rv');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    rvs.forEach(function (el, i) {
      var sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      if (el.parentElement && (el.parentElement.classList.contains('cols3') || el.parentElement.classList.contains('bento') || el.parentElement.classList.contains('ugrid'))) {
        el.style.transitionDelay = (sib % 3) * 90 + 'ms';
      }
      io.observe(el);
    });
  } else {
    rvs.forEach(function (el) { el.classList.add('in'); });
  }

  var story = document.getElementById('story');
  var mobile = window.matchMedia('(max-width: 767px)');
  function storyPhase() {
    if (reduce || mobile.matches) {
      story.dataset.phase = '3';
      return;
    }
    var r = story.getBoundingClientRect();
    var total = r.height - window.innerHeight;
    var p = Math.min(1, Math.max(0, -r.top / total));
    story.dataset.phase = p < 0.22 ? '1' : p < 0.5 ? '2' : '3';
  }
  if (story) {
    window.addEventListener('scroll', storyPhase, { passive: true });
    window.addEventListener('resize', storyPhase);
    storyPhase();
  }

  function visibility(el, cb) {
    if (!('IntersectionObserver' in window)) return cb(true);
    new IntersectionObserver(function (en) { cb(en[0].isIntersecting); }, { threshold: 0.35 }).observe(el);
  }

  function typeInto(el, text, speed, alive) {
    var i = 0;
    return new Promise(function (res) {
      (function step() {
        if (!alive()) return res();
        el.textContent = text.slice(0, ++i);
        if (i >= text.length) return res();
        setTimeout(step, speed + Math.random() * speed * 0.6);
      })();
    });
  }

  var agentUI = document.getElementById('agent-ui');
  if (agentUI) {
    var thread = document.getElementById('agent-thread');
    var items = Array.prototype.slice.call(thread.children);
    var typed = document.getElementById('agent-typed');
    var send = agentUI.querySelector('.send');
    var approveBtn = document.getElementById('approve-btn');
    var approve = thread.querySelector('.approve');
    var TASK = 'Pay the invoice in my inbox.';
    var agentVisible = false;
    var agentRunning = false;
    var placeholder = function () { typed.innerHTML = '<span class="ph">Give the agent a task…</span>'; };
    var show = function (n) { items.forEach(function (it) { if (+it.dataset.s === n) it.classList.add('shown'); }); };
    var showAll = function () {
      items.forEach(function (it) { it.classList.add('shown'); });
      approve.classList.remove('shown');
    };
    if (reduce) {
      showAll();
    } else {
      var runAgent = async function () {
        if (agentRunning) return;
        agentRunning = true;
        var alive = function () { return agentVisible; };
        while (agentVisible) {
          items.forEach(function (it) { it.classList.remove('shown'); });
          placeholder();
          await wait(900);
          var t = document.createElement('span');
          var caret = document.createElement('i');
          caret.className = 'caret';
          typed.textContent = '';
          typed.appendChild(t);
          typed.appendChild(caret);
          await typeInto(t, TASK, 45, alive);
          if (!agentVisible) break;
          await wait(350);
          send.classList.add('pressed');
          await wait(140);
          send.classList.remove('pressed');
          placeholder();
          show(1);
          await wait(700); show(2);
          await wait(600); show(3);
          await wait(900); show(4);
          await wait(900); show(5);
          await wait(1000); show(6);
          await wait(700); show(7);
          await wait(1600);
          approveBtn.classList.add('pressed');
          await wait(220);
          approveBtn.classList.remove('pressed');
          approve.classList.remove('shown');
          show(8);
          await wait(5200);
        }
        agentRunning = false;
      };
      visibility(agentUI, function (v) {
        agentVisible = v;
        if (v) runAgent();
      });
    }
  }

  var flowUI = document.getElementById('flow-ui');
  if (flowUI) {
    var cursor = document.getElementById('flow-cursor');
    var node = document.getElementById('fn-ai');
    var cfg = document.getElementById('flow-config');
    var promptBox = cfg.querySelector('.cfg-prompt');
    var ftyped = document.getElementById('flow-typed');
    var models = Array.prototype.slice.call(cfg.querySelectorAll('.models span'));
    var PROMPT = 'Is this a hot lead or just looking?';
    var flowVisible = false;
    var flowRunning = false;
    var at = function (el, dx, dy) {
      var a = flowUI.getBoundingClientRect();
      var b = el.getBoundingClientRect();
      var s = a.width / flowUI.offsetWidth || 1;
      cursor.style.transform = 'translate(' + ((b.left - a.left) / s + dx) + 'px,' + ((b.top - a.top) / s + dy) + 'px)';
    };
    var pick = function (i) { models.forEach(function (m, k) { m.classList.toggle('sel', k === i); }); };
    if (reduce) {
      node.classList.add('is-ok');
      cursor.style.display = 'none';
    } else {
      var runFlow = async function () {
        if (flowRunning) return;
        flowRunning = true;
        var alive = function () { return flowVisible; };
        while (flowVisible) {
          node.classList.remove('is-ok', 'is-sel');
          cfg.classList.remove('open');
          promptBox.classList.remove('typing');
          ftyped.textContent = '';
          pick(1);
          at(node, -40, -36);
          await wait(1100);
          at(node, 120, 34);
          await wait(1000);
          node.classList.add('is-sel');
          cfg.classList.add('open');
          await wait(900);
          at(models[0], 22, 14);
          await wait(1000);
          pick(0);
          await wait(700);
          at(models[1], 26, 14);
          await wait(900);
          pick(1);
          await wait(600);
          at(promptBox, 150, 16);
          await wait(900);
          promptBox.classList.add('typing');
          await typeInto(ftyped, PROMPT, 40, alive);
          await wait(1200);
          cfg.classList.remove('open');
          node.classList.remove('is-sel');
          at(node, 150, 120);
          await wait(500);
          node.classList.add('is-ok');
          await wait(3800);
        }
        flowRunning = false;
      };
      visibility(flowUI, function (v) {
        flowVisible = v;
        if (v) runFlow();
      });
    }
  }

  var toast = document.getElementById('toast');
  if (toast) {
    var dismissed = false;
    try { dismissed = sessionStorage.getItem('vb-toast') === '1'; } catch (e) {}
    if (!dismissed) {
      toast.hidden = false;
      var onScrollToast = function () {
        var past = window.scrollY > window.innerHeight * 0.8;
        var nearEnd = document.getElementById('contact').getBoundingClientRect().top < window.innerHeight;
        toast.classList.toggle('show', past && !nearEnd);
      };
      window.addEventListener('scroll', onScrollToast, { passive: true });
      onScrollToast();
      toast.querySelector('.toast-x').addEventListener('click', function () {
        toast.classList.remove('show');
        setTimeout(function () { toast.hidden = true; }, 400);
        try { sessionStorage.setItem('vb-toast', '1'); } catch (e) {}
      });
    }
  }
})();
