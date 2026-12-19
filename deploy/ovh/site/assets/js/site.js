(function () {
  var header = document.querySelector('.top');
  var menuBtn = document.querySelector('.menu-btn');
  if (header && menuBtn) {
    var closeMenu = function () {
      header.classList.remove('open');
      menuBtn.setAttribute('aria-expanded', 'false');
    };
    menuBtn.addEventListener('click', function () {
      var open = !header.classList.contains('open');
      header.classList.toggle('open', open);
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    document.querySelectorAll('#mobile-menu a').forEach(function (a) {
      a.addEventListener('click', closeMenu);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.classList.contains('open')) {
        closeMenu();
        menuBtn.focus();
      }
    });
  }

  var QUESTION = 'Which deals over $10k went quiet this month?';
  var PLACEHOLDER = 'Ask about your deals or tickets';
  var el = {
    typed: document.getElementById('chat-typed'),
    send: document.getElementById('chat-send'),
    q: document.getElementById('chat-q'),
    think: document.getElementById('chat-think'),
    a: document.getElementById('chat-a'),
    offer: document.getElementById('chat-offer'),
    draft: document.getElementById('chat-draft'),
    done: document.getElementById('chat-done'),
    replay: document.getElementById('chat-replay')
  };
  if (!el.typed) return;

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var timers = [];
  var later = function (fn, ms) { timers.push(setTimeout(fn, ms)); };
  var clearTimers = function () { timers.forEach(clearTimeout); timers = []; };
  var show = function (node) {
    node.hidden = false;
    if (!reduce.matches) {
      node.classList.remove('step-in');
      void node.offsetWidth;
      node.classList.add('step-in');
    }
  };

  function reset() {
    clearTimers();
    [el.q, el.think, el.a, el.offer].forEach(function (n) { n.hidden = true; });
    el.done.textContent = '';
    el.draft.disabled = false;
    el.draft.hidden = false;
    el.replay.hidden = true;
    el.typed.textContent = PLACEHOLDER;
    el.typed.classList.add('ph');
    el.send.classList.add('idle');
  }

  function finalState() {
    reset();
    el.q.hidden = false;
    el.a.hidden = false;
    el.offer.hidden = false;
    el.replay.hidden = true;
  }

  function play() {
    reset();
    if (reduce.matches) { finalState(); return; }
    var i = 0;
    later(function typeNext() {
      if (i === 0) { el.typed.classList.remove('ph'); el.send.classList.remove('idle'); }
      i += 1;
      el.typed.innerHTML = '';
      el.typed.appendChild(document.createTextNode(QUESTION.slice(0, i)));
      var caret = document.createElement('span');
      caret.className = 'caret';
      el.typed.appendChild(caret);
      if (i < QUESTION.length) {
        later(typeNext, 38 + Math.random() * 50);
      } else {
        later(submit, 520);
      }
    }, 900);
  }

  function submit() {
    el.typed.textContent = PLACEHOLDER;
    el.typed.classList.add('ph');
    el.send.classList.add('idle');
    show(el.q);
    later(function () { show(el.think); }, 450);
    later(function () {
      el.think.hidden = true;
      show(el.a);
    }, 1900);
    later(function () { show(el.offer); el.replay.hidden = false; }, 2600);
  }

  el.draft.addEventListener('click', function () {
    el.draft.disabled = true;
    el.draft.hidden = true;
    el.done.textContent = 'Four drafts are waiting in Gmail for you to review.';
    el.replay.hidden = false;
  });

  el.replay.addEventListener('click', play);

  var stage = document.getElementById('product');
  if ('IntersectionObserver' in window && stage) {
    var io = new IntersectionObserver(function (entries) {
      if (entries.some(function (e) { return e.isIntersecting; })) {
        io.disconnect();
        play();
      }
    }, { threshold: 0.3 });
    io.observe(stage);
  } else {
    play();
  }

  reduce.addEventListener && reduce.addEventListener('change', function () {
    if (reduce.matches) finalState();
  });
})();
