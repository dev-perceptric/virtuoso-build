(function () {
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  var hdr = document.getElementById('top');
  var strip = document.querySelector('.works .strip');
  if (strip && !reduce) {
    var more = strip.querySelector('.more');
    var mask = document.createElement('div');
    mask.className = 'drift-mask';
    strip.parentNode.insertBefore(mask, strip);
    mask.appendChild(strip);
    if (more) {
      var tail = document.createElement('ul');
      tail.className = 'strip';
      tail.appendChild(more);
      mask.parentNode.insertBefore(tail, mask.nextSibling);
    }
    Array.prototype.slice.call(strip.children).forEach(function (li) {
      var c = li.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      c.querySelectorAll('img').forEach(function (im) { im.alt = ''; });
      strip.appendChild(c);
    });
    strip.classList.add('drifting');
  }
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
    var hover = window.matchMedia('(hover: hover)');
    btn.addEventListener('click', function () {
      var open = !d.classList.contains('open');
      closeDDs(d);
      d.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', String(open));
    });
    d.addEventListener('mouseenter', function () {
      if (!hover.matches) return;
      clearTimeout(timer);
      closeDDs(d);
      d.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
    });
    d.addEventListener('mouseleave', function () {
      if (!hover.matches) return;
      timer = setTimeout(function () {
        d.classList.remove('open');
        btn.setAttribute('aria-expanded', 'false');
      }, 140);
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

  var menuBtn = document.querySelector('.menu-btn');
  function setMenu(open) {
    hdr.classList.toggle('open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    root.classList.toggle('menu-lock', open);
  }
  menuBtn.addEventListener('click', function () { setMenu(!hdr.classList.contains('open')); });
  document.querySelectorAll('#mobile-menu a').forEach(function (a) {
    a.addEventListener('click', function () { setMenu(false); });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var openDD = document.querySelector('.dd.open');
    if (openDD) {
      closeDDs();
      openDD.querySelector('.nav-link').focus();
    }
    if (hdr.classList.contains('open')) {
      setMenu(false);
      menuBtn.focus();
    }
  });

  var grid = document.getElementById('apps-grid');
  if (grid) {
    grid.querySelectorAll('.app').forEach(function (li, i) {
      li.style.transitionDelay = Math.min(i * 18, 700) + 'ms';
    });
    grid.classList.add('rv-plain');
  }

  var rvs = document.querySelectorAll('.rv, .rv-plain');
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
      if (el.parentElement && /\b(three|cards|depts|plans|points|mini-points)\b/.test(el.parentElement.className)) {
        el.style.transitionDelay = (sib % 4) * 80 + 'ms';
      }
      io.observe(el);
    });
  } else {
    rvs.forEach(function (el) { el.classList.add('in'); });
  }

  var story = document.getElementById('story');
  var mobile = window.matchMedia('(max-width: 760px)');
  var CUTS = [0.1, 0.3, 0.5, 0.72];
  function storyCenter() {
    var pin = story.querySelector('.story-pin');
    var cx = pin.clientWidth / 2, cy = pin.clientHeight / 2;
    story.querySelectorAll('.win').forEach(function (w) {
      w.style.setProperty('--cx', (cx - (w.offsetLeft + w.offsetWidth / 2)).toFixed(0) + 'px');
      w.style.setProperty('--cy', (cy - (w.offsetTop + w.offsetHeight / 2)).toFixed(0) + 'px');
    });
  }
  function storyPhase() {
    if (reduce || mobile.matches) {
      story.dataset.phase = '5';
      return;
    }
    var r = story.getBoundingClientRect();
    var total = r.height - window.innerHeight;
    var p = Math.min(1, Math.max(0, -r.top / total));
    var phase = 1;
    CUTS.forEach(function (c) { if (p >= c) phase++; });
    if (story.dataset.phase !== String(phase)) {
      story.dataset.phase = String(phase);
      story.querySelectorAll('.story-rail li').forEach(function (li) {
        var s = +li.dataset.s, next = li.nextElementSibling ? +li.nextElementSibling.dataset.s : 6;
        li.classList.toggle('on', phase >= s && phase < next);
        li.classList.toggle('done', phase >= next);
      });
    }
    story.style.setProperty('--p', p.toFixed(3));
    story.style.setProperty('--p2', ((p - CUTS[0]) / (CUTS[2] - CUTS[0])).toFixed(3));
  }
  if (story) {
    window.addEventListener('scroll', storyPhase, { passive: true });
    window.addEventListener('resize', function () { storyCenter(); storyPhase(); });
    storyCenter();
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

  var tryIt = document.getElementById('try');
  if (tryIt) {
    var LOGOS = '/assets/img/logos/';
    var EXAMPLES = [
      { me: "Sort today's support tickets and draft replies to the easy ones.", say: "I'm on it. I'll draft the easy replies and send you the ones that need a person.", when: 'Hard ones go to you',
        steps: [['zendesk', "Read today's tickets", 'Zendesk'], ['notion', 'Look up the answers', 'Notion'], ['zendesk', 'Draft replies to the easy ones', 'Zendesk'], ['slack', 'Send you the hard ones', 'Slack']] },
      { me: 'Match new invoices in my inbox to orders in QuickBooks, and ask me before paying.', say: "I'm on it. I'll stop and wait for your yes before any money moves.", when: 'Waits for your approval',
        steps: [['gmail', 'Find the new invoices', 'Gmail'], ['quickbooks', 'Match them to orders', 'QuickBooks'], ['slack', 'Ask you to approve', 'Slack']] },
      { me: 'Check my new leads and tell the right rep in Slack.', say: "I'm on it. Each rep will hear about the leads that fit them.", when: 'Every lead gets checked',
        steps: [['hubspot', 'Read the new leads', 'HubSpot'], ['openai', 'Score each one', 'OpenAI'], ['slack', 'Tell the right rep', 'Slack']] },
      { me: "Gather this week's numbers from Stripe and Zendesk and write one short report.", say: "I'm on it. You'll find the report in Slack when it's done.", when: 'One short report',
        steps: [['stripe', 'Get the sales numbers', 'Stripe'], ['zendesk', 'Count the open tickets', 'Zendesk'], ['openai', 'Write a short summary', 'OpenAI'], ['slack', 'Post the report', 'Slack']] }
    ];
    var q = function (sel) { return tryIt.querySelector(sel); };
    var tabs = Array.prototype.slice.call(tryIt.querySelectorAll('.asks button'));
    var pauseBtn = q('.try-pause');
    var box = q('.try-typed');
    var sendBtn = q('.try-box b');
    var tryVisible = false, paused = false, turn = 0, now = 0;
    var fill = function (i) {
      var ex = EXAMPLES[i];
      now = i;
      tabs.forEach(function (t, k) { t.setAttribute('aria-pressed', String(k === i)); });
      q('.try-me').textContent = ex.me;
      q('.try-say').textContent = ex.say;
      q('.try-out ol').innerHTML = ex.steps.map(function (s) {
        return '<li><img src="' + LOGOS + s[0] + '.png" alt="" width="22" height="22"><b>' + s[1] + '</b><small>' + s[2] + '</small></li>';
      }).join('');
      q('.chips').innerHTML = '<span class="pchip"><i></i>' + ex.steps.length + ' steps</span><span class="pchip b"><i></i>' + ex.when + '</span>';
    };
    var parts = function () {
      return [q('.try-me'), q('.try-ai')].concat(Array.prototype.slice.call(tryIt.querySelectorAll('.try-out li, .chips')));
    };
    var rest = function () {
      box.innerHTML = '<span class="ph">Describe what you want done</span>';
      sendBtn.classList.remove('on');
      parts().forEach(function (el) { el.classList.remove('off'); });
    };
    var play = async function (i) {
      var mine = ++turn;
      var alive = function () { return mine === turn && tryVisible && !paused; };
      while (alive()) {
        fill(i);
        parts().forEach(function (el) { el.classList.add('off'); });
        var t = document.createElement('span');
        var c = document.createElement('i');
        c.className = 'caret';
        box.replaceChildren(t, c);
        await wait(400);
        sendBtn.classList.add('on');
        await typeInto(t, EXAMPLES[i].me, 24, alive);
        await wait(350);
        if (!alive()) break;
        box.innerHTML = '<span class="ph">Describe what you want done</span>';
        sendBtn.classList.remove('on');
        var list = parts();
        for (var n = 0; n < list.length && alive(); n++) {
          list[n].classList.remove('off');
          await wait(n === 0 ? 700 : 380);
        }
        await wait(5000);
        i = (i + 1) % EXAMPLES.length;
      }
      if (mine === turn) rest();
    };
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () {
        if (reduce || paused) { turn++; fill(i); rest(); } else play(i);
      });
    });
    if (!reduce) {
      pauseBtn.hidden = false;
      pauseBtn.addEventListener('click', function () {
        paused = !paused;
        pauseBtn.setAttribute('aria-label', paused ? 'Play the demo' : 'Pause the demo');
        pauseBtn.querySelector('path').setAttribute('d', paused ? 'M5.5 3.5l6 4.5-6 4.5z' : 'M5.5 4v8M10.5 4v8');
        if (paused) { turn++; fill(now); rest(); } else play(now);
      });
      visibility(tryIt, function (v) {
        tryVisible = v;
        if (v && !paused) play(now);
      });
    }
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
    var ring = function () {
      var r = document.createElement('span');
      r.className = 'click-ring';
      r.style.transform = cursor.style.transform;
      r.appendChild(document.createElement('i'));
      flowUI.appendChild(r);
      setTimeout(function () { r.remove(); }, 520);
    };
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
          ring();
          node.classList.add('is-sel');
          cfg.classList.add('open');
          await wait(900);
          at(models[0], 22, 14);
          await wait(1000);
          ring();
          pick(0);
          await wait(700);
          at(models[1], 26, 14);
          await wait(900);
          ring();
          pick(1);
          await wait(600);
          at(promptBox, 150, 16);
          await wait(900);
          ring();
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
        var endEl = document.getElementById('contact') || document.querySelector('footer');
        var nearEnd = endEl ? endEl.getBoundingClientRect().top < window.innerHeight : false;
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

  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
  if (tocLinks.length && 'IntersectionObserver' in window) {
    var heads = tocLinks.map(function (a) { return document.getElementById(a.hash.slice(1)); });
    var mark = function () {
      var now = 0;
      heads.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < 140) now = i; });
      tocLinks.forEach(function (a, i) { a.classList.toggle('on', i === now); });
    };
    var seen = new IntersectionObserver(mark, { rootMargin: '-100px 0px -60% 0px' });
    heads.forEach(function (h) { if (h) seen.observe(h); });
    mark();
  }
})();
