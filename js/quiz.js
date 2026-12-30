// Lit: "What should I read next?" quiz.
// Public: Quiz.open(), Quiz.close(), Quiz.isOpen(), Quiz.interests(),
// Quiz.topicQueries(), hook Quiz.onGetFree({title, author, gutenbergId}).
// Answers are saved to Store 'interests' as {topics, mood, length, fiction, era, goal, at}.
'use strict';

const Quiz = (() => {
  const reduce = () => {
    try { if (typeof Settings !== 'undefined' && Settings.reduce()) return true; } catch {}
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  };
  const buzz = ms => { try { typeof haptic === 'function' && haptic(ms); } catch {} };

  // ---------- curated books ----------
  // B(title, author, tags, length, era, fiction, gutenbergId) — free = has a Gutenberg id (public domain).
  const B = (title, author, tags, length, era, fiction, gutenbergId = null) =>
    ({ title, author, tags: tags.split(',').map(s => s.trim()), length, era, fiction, gutenbergId, free: gutenbergId != null });
  const BOOKS = [
    B('Pride and Prejudice', 'Jane Austen', 'romance, humour, cosy, relax, moved', 'medium', 'classic', true, 1342),
    B('Frankenstein', 'Mary Shelley', 'horror, science fiction, philosophy, reflective, moved', 'medium', 'classic', true, 84),
    B('Dracula', 'Bram Stoker', 'horror, adventure, thrilled, relax', 'long', 'classic', true, 345),
    B('Alice\'s Adventures in Wonderland', 'Lewis Carroll', 'fantasy, humour, adventure, curious, cosy, laugh, relax', 'short', 'classic', true, 11),
    B('The Adventures of Sherlock Holmes', 'Arthur Conan Doyle', 'mystery, adventure, curious, thrilled, relax', 'medium', 'classic', true, 1661),
    B('The Hound of the Baskervilles', 'Arthur Conan Doyle', 'mystery, horror, thrilled, relax', 'short', 'classic', true, 2852),
    B('Moby-Dick', 'Herman Melville', 'adventure, philosophy, reflective, moved', 'long', 'classic', true, 2701),
    B('The Picture of Dorian Gray', 'Oscar Wilde', 'philosophy, horror, psychology, reflective, moved', 'medium', 'classic', true, 174),
    B('Strange Case of Dr Jekyll and Mr Hyde', 'Robert Louis Stevenson', 'horror, mystery, psychology, thrilled', 'short', 'classic', true, 43),
    B('Treasure Island', 'Robert Louis Stevenson', 'adventure, thrilled, relax', 'medium', 'classic', true, 120),
    B('The Time Machine', 'H. G. Wells', 'science fiction, adventure, curious, reflective', 'short', 'classic', true, 35),
    B('The War of the Worlds', 'H. G. Wells', 'science fiction, horror, thrilled', 'short', 'classic', true, 36),
    B('The Great Gatsby', 'F. Scott Fitzgerald', 'romance, reflective, moved', 'short', 'classic', true, 64317),
    B('Jane Eyre', 'Charlotte Brontë', 'romance, mystery, moved, inspired', 'long', 'classic', true, 1260),
    B('Little Women', 'Louisa May Alcott', 'cosy, romance, moved, inspired, relax', 'long', 'classic', true, 514),
    B('The Count of Monte Cristo', 'Alexandre Dumas', 'adventure, history, thrilled, moved', 'long', 'classic', true, 1184),
    B('Metamorphosis', 'Franz Kafka', 'philosophy, psychology, horror, reflective, curious', 'short', 'classic', true, 5200),
    B('The Importance of Being Earnest', 'Oscar Wilde', 'humour, romance, laugh, relax, cosy', 'short', 'classic', true, 844),
    B('Crime and Punishment', 'Fyodor Dostoevsky', 'psychology, philosophy, mystery, reflective, moved', 'long', 'classic', true, 2554),
    B('The Odyssey', 'Homer', 'adventure, fantasy, poetry, history, thrilled', 'long', 'classic', true, 1727),
    B('Leaves of Grass', 'Walt Whitman', 'poetry, inspired, reflective, moved', 'medium', 'classic', true, 1322),
    B('Three Men in a Boat', 'Jerome K. Jerome', 'humour, adventure, cosy, laugh, relax', 'short', 'classic', true, 308),
    B('Siddhartha', 'Hermann Hesse', 'philosophy, reflective, inspired, moved', 'short', 'classic', true, 2500),
    B('The Turn of the Screw', 'Henry James', 'horror, mystery, psychology, thrilled', 'short', 'classic', true, 209),
    B('Around the World in Eighty Days', 'Jules Verne', 'adventure, humour, thrilled, relax', 'medium', 'classic', true, 103),
    B('Meditations', 'Marcus Aurelius', 'philosophy, self-improvement, reflective, inspired, learn', 'short', 'classic', false, 2680),
    B('The Art of War', 'Sun Tzu', 'philosophy, history, self-improvement, curious, learn', 'short', 'classic', false, 132),
    B('Walden', 'Henry David Thoreau', 'philosophy, self-improvement, reflective, learn', 'medium', 'classic', false, 205),
    B('The Autobiography of Benjamin Franklin', 'Benjamin Franklin', 'history, self-improvement, inspired, learn', 'medium', 'classic', false, 20203),
    B('As a Man Thinketh', 'James Allen', 'self-improvement, psychology, inspired, learn', 'short', 'classic', false, 4507),
    B('Narrative of the Life of Frederick Douglass', 'Frederick Douglass', 'history, inspired, moved, learn', 'short', 'classic', false, 23),
    B('A Christmas Carol', 'Charles Dickens', 'cosy, fantasy, moved, inspired, relax', 'short', 'classic', true, 46),
    B('Gulliver\'s Travels', 'Jonathan Swift', 'adventure, humour, fantasy, curious, laugh', 'medium', 'classic', true, 829),
    B('Candide', 'Voltaire', 'humour, philosophy, curious, laugh', 'short', 'classic', true, 19942),
    B('The Mysterious Affair at Styles', 'Agatha Christie', 'mystery, cosy, curious, relax', 'medium', 'classic', true, 863),
    B('The Thirty-Nine Steps', 'John Buchan', 'adventure, mystery, thrilled, relax', 'short', 'classic', true, 558),
    B('The Prophet', 'Kahlil Gibran', 'poetry, philosophy, inspired, reflective, moved', 'short', 'classic', false, 58585),
    B('The Diary of a Nobody', 'George and Weedon Grossmith', 'humour, cosy, laugh, relax', 'short', 'classic', true, 1026),
    B('Carmilla', 'Joseph Sheridan Le Fanu', 'horror, romance, thrilled', 'short', 'classic', true, 10007),

    B('Project Hail Mary', 'Andy Weir', 'science fiction, adventure, humour, thrilled, curious, inspired', 'long', 'modern', true),
    B('The Hobbit', 'J. R. R. Tolkien', 'fantasy, adventure, cosy, relax', 'medium', 'classic', true),
    B('Dune', 'Frank Herbert', 'science fiction, adventure, philosophy, thrilled', 'long', 'modern', true),
    B('The Hitchhiker\'s Guide to the Galaxy', 'Douglas Adams', 'science fiction, humour, adventure, laugh, curious', 'short', 'modern', true),
    B('The Alchemist', 'Paulo Coelho', 'philosophy, adventure, inspired, reflective', 'short', 'modern', true),
    B('The Night Circus', 'Erin Morgenstern', 'fantasy, romance, cosy, relax', 'long', 'modern', true),
    B('The Silent Patient', 'Alex Michaelides', 'mystery, psychology, thrilled', 'medium', 'modern', true),
    B('Gone Girl', 'Gillian Flynn', 'mystery, psychology, thrilled', 'long', 'modern', true),
    B('Kindred', 'Octavia E. Butler', 'science fiction, history, thrilled, moved', 'medium', 'modern', true),
    B('Circe', 'Madeline Miller', 'fantasy, history, romance, moved, reflective', 'medium', 'modern', true),
    B('Mexican Gothic', 'Silvia Moreno-Garcia', 'horror, mystery, thrilled', 'medium', 'modern', true),
    B('The Shining', 'Stephen King', 'horror, psychology, thrilled', 'long', 'modern', true),
    B('Good Omens', 'Terry Pratchett and Neil Gaiman', 'fantasy, humour, laugh, relax', 'medium', 'modern', true),
    B('The Remains of the Day', 'Kazuo Ishiguro', 'history, romance, reflective, moved', 'medium', 'modern', true),
    B('The Old Man and the Sea', 'Ernest Hemingway', 'adventure, reflective, moved, inspired', 'short', 'classic', true),
    B('The Thursday Murder Club', 'Richard Osman', 'mystery, humour, cosy, laugh, relax', 'medium', 'modern', true),
    B('Devotions', 'Mary Oliver', 'poetry, reflective, cosy, inspired, moved', 'medium', 'modern', false),
    B('Educated', 'Tara Westover', 'psychology, inspired, moved, learn', 'medium', 'modern', false),
    B('Sapiens', 'Yuval Noah Harari', 'history, psychology, curious, learn', 'long', 'modern', false),
    B('A Short History of Nearly Everything', 'Bill Bryson', 'history, humour, curious, learn, laugh', 'long', 'modern', false),
    B('Cosmos', 'Carl Sagan', 'philosophy, history, curious, inspired, learn', 'long', 'modern', false),
    B('Atomic Habits', 'James Clear', 'self-improvement, psychology, inspired, learn', 'medium', 'modern', false),
    B('Deep Work', 'Cal Newport', 'self-improvement, psychology, learn', 'medium', 'modern', false),
    B('Thinking, Fast and Slow', 'Daniel Kahneman', 'psychology, curious, learn', 'long', 'modern', false),
    B('Man\'s Search for Meaning', 'Viktor E. Frankl', 'psychology, philosophy, history, reflective, inspired, moved, learn', 'short', 'modern', false),
    B('The Four Agreements', 'don Miguel Ruiz', 'self-improvement, philosophy, inspired, reflective', 'short', 'modern', false),
    B('The Mastery of Love', 'don Miguel Ruiz', 'self-improvement, romance, psychology, inspired, reflective', 'short', 'modern', false),
    B('The Psychology of Money', 'Morgan Housel', 'psychology, self-improvement, learn', 'medium', 'modern', false),
    B('Quiet', 'Susan Cain', 'psychology, self-improvement, curious, learn', 'medium', 'modern', false),
  ];

  // ---------- questions ----------
  const TOPICS = ['adventure', 'mystery', 'science fiction', 'romance', 'philosophy', 'history', 'self-improvement', 'poetry', 'horror', 'fantasy', 'humour', 'psychology'];
  const GUTENDEX = {
    adventure: 'adventure', mystery: 'detective', 'science fiction': 'science fiction', romance: 'love stories',
    philosophy: 'philosophy', history: 'history', 'self-improvement': 'conduct of life', poetry: 'poetry',
    horror: 'horror', fantasy: 'fantasy', humour: 'humor', psychology: 'psychology',
  };
  const STEPS = [
    { key: 'mood', type: 'one', q: 'How do you want to feel?', sub: 'Pick the mood for your next book.', opts: [
      ['curious', 'Curious', 'Show me something new'], ['cosy', 'Cosy', 'Warm, gentle, comforting'],
      ['thrilled', 'Thrilled', 'Keep my heart racing'], ['reflective', 'Reflective', 'Give me something to think about'],
      ['inspired', 'Inspired', 'Lift me up']] },
    { key: 'topics', type: 'many', q: 'What pulls you in?', sub: 'Choose as many as you like.', opts: TOPICS.map(t => [t, t[0].toUpperCase() + t.slice(1)]) },
    { key: 'length', type: 'one', q: 'How much time have you got?', sub: 'We\'ll match the length.', opts: [
      ['short', 'A short evening read', 'Done in a sitting or two'], ['medium', 'A weekend', 'Something to settle into'],
      ['long', 'A long journey', 'A big book to live inside']] },
    { key: 'era', type: 'one', q: 'Classic or modern?', sub: 'Classics are often free to download.', opts: [
      ['classic', 'Classic', 'Timeless and often free'], ['modern', 'Modern', 'Written in recent decades'], ['any', 'Doesn\'t matter', 'Surprise me']] },
    { key: 'fiction', type: 'one', q: 'Stories or real life?', sub: 'Fiction, non-fiction, or both.', opts: [
      ['fiction', 'Fiction', 'Characters and stories'], ['nonfiction', 'Non-fiction', 'Ideas and true stories'], ['either', 'Either', 'Whatever fits best']] },
    { key: 'goal', type: 'one', q: 'What is the reading for?', sub: 'Last one.', opts: [
      ['relax', 'To relax', 'Switch off and unwind'], ['learn', 'To learn', 'Come away knowing more'],
      ['moved', 'To be moved', 'Something that stays with me'], ['laugh', 'To laugh', 'Make me smile']] },
  ];
  const MOOD_WORD = { curious: 'a curious mood', cosy: 'a cosy mood', thrilled: 'a thrill', reflective: 'a reflective mood', inspired: 'to feel inspired' };
  const LEN_WORD = { short: 'a short read', medium: 'a weekend read', long: 'a long journey' };
  const GOAL_WORD = { relax: 'reading to relax', learn: 'reading to learn', moved: 'to be moved', laugh: 'a good laugh' };
  const LEN_I = { short: 0, medium: 1, long: 2 };

  const P = {
    back: '<path d="M15 5l-7 7 7 7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', redo: '<path d="M4 12a8 8 0 1 0 2.3-5.6L4 9"/><path d="M4 4v5h5"/>',
    down: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
    store: '<path d="M4 9h16l-1 11H5z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',
  };
  const ic = (n, cls = '') => `<svg class="qz-ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

  // ---------- scoring ----------
  function score(b, a) {
    let s = 0;
    const why = [];
    const hitTopics = (a.topics || []).filter(t => b.tags.includes(t));
    s += hitTopics.length * 3;
    hitTopics.slice(0, 2).forEach(t => why.push([3, t]));
    if (a.mood && b.tags.includes(a.mood)) { s += 2; why.push([2, MOOD_WORD[a.mood]]); }
    if (a.goal && b.tags.includes(a.goal)) { s += 2; why.push([1.9, GOAL_WORD[a.goal]]); }
    if (a.length) {
      const d = Math.abs(LEN_I[a.length] - LEN_I[b.length]);
      if (d === 0) { s += 2; why.push([2.1, LEN_WORD[a.length]]); } else if (d === 1) s += 0.5; else s -= 1;
    }
    if (a.era === 'classic' || a.era === 'modern') {
      if (b.era === a.era) { s += 1.5; why.push([1, a.era === 'classic' ? 'a classic' : 'something modern']); } else s -= 1.5;
    }
    if (a.fiction === true || a.fiction === false) {
      if (b.fiction === a.fiction) { s += 1.5; why.push([0.9, a.fiction ? 'fiction' : 'non-fiction']); } else s -= 5;
    }
    if (b.free) s += 0.2;
    why.sort((x, y) => y[0] - x[0]);
    const parts = why.slice(0, 2).map(x => x[1]);
    const reason = parts.length ? `Because you picked ${parts.join(' and ')}` : 'A well-loved book worth a try';
    return { s, reason };
  }
  function recommend(a, n = 8) {
    return BOOKS.map((b, k) => ({ b, k, ...score(b, a) }))
      .sort((x, y) => y.s - x.s || x.k - y.k)
      .slice(0, n);
  }

  // ---------- state ----------
  let Q = null; // { el, step, ans, prevFocus, busy }

  function toStored(ans) {
    return {
      topics: ans.topics.slice(), mood: ans.mood || null, length: ans.length || null,
      fiction: ans.fiction === 'fiction' ? true : ans.fiction === 'nonfiction' ? false : null,
      era: ans.era || 'any', goal: ans.goal || null, at: Date.now(),
    };
  }
  function fromStored(s) {
    return {
      mood: s.mood || null, topics: Array.isArray(s.topics) ? s.topics.filter(t => TOPICS.includes(t)) : [], length: s.length || null,
      era: s.era || null, fiction: s.fiction === true ? 'fiction' : s.fiction === false ? 'nonfiction' : s.fiction === null && s.at ? 'either' : null, goal: s.goal || null,
    };
  }
  const scoreAns = ans => ({ ...ans, fiction: ans.fiction === 'fiction' ? true : ans.fiction === 'nonfiction' ? false : null });

  function open() {
    if (Q) return;
    const el = document.createElement('div');
    el.className = 'qz' + (reduce() ? ' qz-rm' : '');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'What should I read next?');
    el.innerHTML = `<div class="qz-bg" aria-hidden="true"><i></i><i></i><i></i></div>
      <header class="qz-top">
        <button class="qz-ib" data-act="back" aria-label="Back">${ic('back')}</button>
        <div class="qz-bar" aria-hidden="true"><i></i></div>
        <span class="qz-count" aria-live="polite"></span>
        <button class="qz-ib" data-act="close" aria-label="Close quiz">${ic('close')}</button>
      </header>
      <main class="qz-stage"></main>`;
    document.body.appendChild(el);
    const saved = Store.get('interests', null);
    Q = { el, step: -1, ans: saved ? fromStored(saved) : { mood: null, topics: [], length: null, era: null, fiction: null, goal: null }, prevFocus: document.activeElement, busy: false, hasSaved: !!(saved && saved.at) };
    el.addEventListener('click', onClick);
    show(-1, 0);
    if (!reduce()) el.animate([{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.05,.7,.1,1)' });
    buzz(8);
  }

  function close() {
    if (!Q) return false;
    const q = Q; Q = null;
    q.el.style.pointerEvents = 'none';
    const done = () => { q.el.remove(); try { q.prevFocus && q.prevFocus.isConnected && q.prevFocus.focus({ preventScroll: true }); } catch {} };
    if (reduce()) { const a = q.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); a.onfinish = done; }
    else { const a = q.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.98) translateY(12px)' }], { duration: 240, easing: 'cubic-bezier(.3,0,.8,.15)', fill: 'forwards' }); a.onfinish = done; }
    return true;
  }

  // Render a step (-1 intro, 0..5 questions, 6 results) with a slide/scale transition.
  function show(step, dir) {
    const stage = $('.qz-stage', Q.el);
    const old = $('.qz-card:not(.leaving)', stage);
    const card = document.createElement('section');
    card.className = 'qz-card';
    card.innerHTML = stepHTML(step);
    Q.step = step;
    Q.el.dataset.step = step;
    updateTop();
    stage.appendChild(card);
    const rm = reduce();
    if (old) {
      old.classList.add('leaving');
      const a = rm ? old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' })
        : old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-48 * dir}px) scale(.96)` }], { duration: 200, easing: 'cubic-bezier(.3,0,.8,.15)', fill: 'forwards' });
      a.onfinish = () => old.remove();
    }
    if (dir || !old) {
      if (rm) card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: old ? 80 : 0, fill: 'backwards' });
      else card.animate([{ opacity: 0, transform: `translateX(${56 * (dir || 0)}px) scale(${dir ? .96 : .98})` }, { opacity: 1, transform: 'none' }], { duration: 380, delay: old ? 90 : 0, easing: 'cubic-bezier(.05,.7,.1,1)', fill: 'backwards' });
    }
    // stagger the options / results
    const items = $$('.qz-opt, .qz-chip, .qz-res', card);
    if (!rm) items.forEach((x, k) => x.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
      { duration: 360, delay: (old ? 140 : 60) + Math.min(k, 8) * (step === STEPS.length ? 45 : 30), easing: 'cubic-bezier(.05,.7,.1,1)', fill: 'backwards' }));
    if (step === STEPS.length) {
      $$('.qz-match i', card).forEach((x, k) => { x.style.transitionDelay = `${300 + Math.min(k, 8) * 45}ms`; });
      requestAnimationFrame(() => requestAnimationFrame(() => card.classList.add('in')));
    }
    const f = $('.qz-opt.on, .qz-opt, .qz-chip, .qz-go, .qz-res-btn', card);
    setTimeout(() => { try { (step < 0 ? $('.qz-go', card) : step === STEPS.length ? $('h2', card) : f || card).focus({ preventScroll: true }); } catch {} }, 60);
  }

  function updateTop() {
    const s = Q.step, n = STEPS.length;
    $('.qz-bar i', Q.el).style.transform = `scaleX(${s < 0 ? 0 : Math.min(1, (s + 1) / (n + 1))})`;
    $('.qz-count', Q.el).textContent = s < 0 ? '' : s >= n ? 'Your picks' : `${s + 1} / ${n}`;
    const back = $('[data-act="back"]', Q.el);
    back.style.visibility = s < 0 ? 'hidden' : '';
    back.setAttribute('aria-label', s >= n ? 'Change answers' : 'Back');
  }

  function stepHTML(step) {
    if (step < 0) {
      return `<div class="qz-intro">
        <span class="qz-orb" aria-hidden="true">${ic('spark')}</span>
        <h2 tabindex="-1">What should I read next?</h2>
        <p>Six quick questions about your mood and taste. We'll suggest books you're likely to love, many of them free.</p>
        <div class="qz-row">
          <button class="qz-go primary" data-act="start">Start ${ic('arrow')}</button>
          ${Q.hasSaved ? '<button class="qz-go" data-act="last">See my last picks</button>' : ''}
        </div>
        <small>Your answers stay on this device.</small>
      </div>`;
    }
    if (step >= STEPS.length) return resultsHTML();
    const st = STEPS[step], a = Q.ans[st.key];
    const head = `<div class="qz-q"><span class="qz-over">Question ${step + 1}</span><h2 tabindex="-1">${esc(st.q)}</h2><p>${esc(st.sub)}</p></div>`;
    if (st.type === 'many') {
      return head + `<div class="qz-chips" role="group" aria-label="${esc(st.q)}">${st.opts.map(([v, l]) =>
        `<button class="qz-chip${a.includes(v) ? ' on' : ''}" data-v="${esc(v)}" aria-pressed="${a.includes(v)}"><span class="qz-tick" aria-hidden="true">${ic('check')}</span>${esc(l)}</button>`).join('')}</div>
        <div class="qz-foot"><button class="qz-go primary" data-act="next">${a.length ? 'Next' : 'Skip'} ${ic('arrow')}</button></div>`;
    }
    return head + `<div class="qz-opts" role="radiogroup" aria-label="${esc(st.q)}">${st.opts.map(([v, l, d]) =>
      `<button class="qz-opt${a === v ? ' on' : ''}" role="radio" aria-checked="${a === v}" data-v="${esc(v)}">
        <span class="qz-opt-t">${esc(l)}</span>${d ? `<span class="qz-opt-d">${esc(d)}</span>` : ''}
        <span class="qz-radio" aria-hidden="true">${ic('check')}</span></button>`).join('')}</div>`;
  }

  function resultsHTML() {
    const a = scoreAns(Q.ans);
    const list = recommend(a, 8);
    const top = list[0] ? list[0].s : 1;
    const sum = [a.mood && MOOD_WORD[a.mood] && a.mood, ...a.topics.slice(0, 3), a.length && LEN_WORD[a.length]].filter(Boolean);
    return `<div class="qz-results">
      <div class="qz-q"><span class="qz-over">Made for you</span><h2 tabindex="-1">Your next reads</h2>
      ${sum.length ? `<p class="qz-sum">${sum.map(s => `<span>${esc(s)}</span>`).join('')}</p>` : ''}</div>
      <ol class="qz-list">${list.map((r, k) => {
        const b = r.b, hue = typeof hashHue === 'function' ? hashHue(b.title) : (k * 47) % 360;
        const pct = Math.max(.25, Math.min(1, r.s / Math.max(1, top)));
        return `<li class="qz-res" style="--h:${hue}">
          <span class="qz-cv" aria-hidden="true"><b>${esc(b.title)}</b></span>
          <div class="qz-res-m">
            <span class="qz-rank">${k + 1}</span>
            <b class="qz-res-t">${esc(b.title)}</b>
            <span class="qz-res-a">${esc(b.author)}</span>
            <span class="qz-why">${esc(r.reason)}</span>
            <span class="qz-match" aria-hidden="true"><i style="--p:${pct.toFixed(3)}"></i></span>
            ${b.free ? `<button class="qz-res-btn" data-free="${r.k}">${ic('down')}<span>Get it free</span></button>`
              : `<span class="qz-store">${ic('store')} Look for it in a bookstore</span>`}
          </div>
        </li>`;
      }).join('')}</ol>
      <div class="qz-row qz-end">
        <button class="qz-go" data-act="retake">${ic('redo')} Retake</button>
        <button class="qz-go primary" data-act="close">Done</button>
      </div>
    </div>`;
  }

  function next() {
    if (!Q || Q.busy) return;
    Q.busy = true; setTimeout(() => { if (Q) Q.busy = false; }, 260);
    const s = Q.step + 1;
    if (s === STEPS.length) Store.set('interests', toStored(Q.ans));
    show(s, 1);
  }
  function back() {
    if (!Q || Q.step < 0) return false;
    if (Q.busy) return true;
    Q.busy = true; setTimeout(() => { if (Q) Q.busy = false; }, 260);
    show(Q.step - 1, -1);
    return true;
  }

  function pop(el) {
    if (reduce()) return;
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(.94)', offset: .3 }, { transform: 'scale(1)' }], { duration: 300, easing: 'cubic-bezier(.2,.9,.25,1.12)' });
  }

  function onClick(e) {
    if (!Q) return;
    const t = e.target;
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'close') close();
      else if (a === 'back') back();
      else if (a === 'start') { Q.busy = false; next(); }
      else if (a === 'next') next();
      else if (a === 'last') show(STEPS.length, 1);
      else if (a === 'retake') { Q.ans = { mood: null, topics: [], length: null, era: null, fiction: null, goal: null }; show(0, -1); }
      return;
    }
    const chip = t.closest('.qz-chip');
    if (chip) {
      const v = chip.dataset.v, arr = Q.ans.topics, i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      const on = i < 0;
      chip.classList.toggle('on', on); chip.setAttribute('aria-pressed', on);
      pop(chip); buzz(on ? 6 : 4);
      const go = $('.qz-card:not(.leaving) [data-act="next"]', Q.el);
      if (go) go.firstChild.textContent = arr.length ? 'Next ' : 'Skip ';
      return;
    }
    const opt = t.closest('.qz-opt');
    if (opt && !Q.busy) {
      const st = STEPS[Q.step];
      Q.ans[st.key] = opt.dataset.v;
      $$('.qz-opt', opt.parentElement).forEach(o => { const on = o === opt; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
      pop(opt); buzz(8);
      Q.busy = true;
      setTimeout(() => { if (Q) { Q.busy = false; next(); } }, reduce() ? 120 : 300);
      return;
    }
    const free = t.closest('[data-free]');
    if (free) {
      const b = BOOKS[+free.dataset.free];
      const info = { title: b.title, author: b.author, gutenbergId: b.gutenbergId };
      pop(free); buzz(8);
      close();
      setTimeout(() => { try { api.onGetFree(info); } catch (err) { console.warn(err); } }, 0);
    }
  }

  document.addEventListener('keydown', e => {
    if (!Q) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const f = $$('button:not([disabled])', Q.el).filter(x => x.offsetParent !== null && !x.closest('.leaving') && x.style.visibility !== 'hidden');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      return;
    }
    const opts = $$('.qz-card:not(.leaving) .qz-opt', Q.el);
    const i = opts.indexOf(document.activeElement);
    if (i >= 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      opts[(i + (e.key === 'ArrowDown' ? 1 : opts.length - 1)) % opts.length].focus();
    }
  });

  const api = {
    open,
    close,
    back,
    isOpen: () => !!Q,
    interests: () => Store.get('interests', null),
    topicQueries: () => {
      const s = Store.get('interests', null);
      return [...new Set((s && Array.isArray(s.topics) ? s.topics : []).map(t => GUTENDEX[t]).filter(Boolean))];
    },
    recommend: (answers, n) => recommend(answers || {}, n).map(r => ({ ...r.b, reason: r.reason })),
    books: () => BOOKS.slice(),
    onGetFree: () => {},
  };
  return api;
})();
