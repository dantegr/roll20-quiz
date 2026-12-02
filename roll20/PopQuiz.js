/* PopQuiz for Roll20. Paste this entire file into the Mod Scripts editor. */
(function () {
  'use strict';
  var letters = ['A', 'B', 'C', 'D'];
  var colors = ['#9f2036', '#2352a2', '#f2ce58', '#15704e'];
  var safeId = /^[a-zA-Z0-9_-]{1,80}$/;
  var handoutName = 'PopQuiz — Live Quiz';
  var modes = ['handout','hybrid','chat'];
  var timer, db;
  function escape(value) {
    var entities = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
    return String(value).replace(/[&<>"']/g, function (c) { return entities[c]; })
      .replace(/[\[\]{}@%~`\r\n]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; });
  }
  function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
  function playerName(id) {
    var player = getObj('player', id);
    return player ? String(player.get('_displayname') || id).trim().slice(0, 160) || id : id;
  }
  function gm(message) { sendChat('PopQuiz', '/w gm ' + message, null, {noarchive:true}); }
  function whisper(id, message) {
    var name = playerName(id);
    // Name-based whispers are ambiguous when players share a display name.
    if (/["\\\r\n\[\]{}@%<>]/.test(name) || /^gm$/i.test(name)
        || findObjs({_type:'character'}).some(function (character) {
          return String(character.get('name')).trim().toLowerCase() === name.toLowerCase();
        }) || findObjs({_type:'player'}).filter(function (player) {
      return String(player.get('_displayname')).trim().toLowerCase() === name.toLowerCase();
    }).length !== 1) return;
    sendChat('PopQuiz', '/w "' + name + '" ' + message, null, {noarchive:true});
  }
  function publicChat(html) { sendChat('PopQuiz', '/direct ' + html); }
  function button(label, command, style) {
    return '<a style="' + (style || '') + '" href="!quiz ' + command + '">' + escape(label) + '</a>';
  }
  function id() {
    db.counter += 1;
    return 'pq-' + Date.now().toString(36) + '-' + db.counter.toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function text(value, max, required) {
    return typeof value === 'string' && value.length <= max && (!required || Boolean(value.trim()));
  }
  function number(value, min, max) {
    return Number.isInteger(value) && value >= min && value <= max;
  }
  function checksum(value) {
    var hash = 2166136261;
    for (var i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
    return ('00000000' + (hash >>> 0).toString(16)).slice(-8);
  }
  function validate(quiz) {
    if (!quiz || !safeId.test(quiz.id) || typeof quiz.id !== 'string' || !text(quiz.title,120,true)
        || !Array.isArray(quiz.questions) || !number(quiz.questions.length,1,40)) return false;
    var settings = quiz.settings, seen = new Set();
    if (!settings || ['classic','speed','streak','team'].indexOf(settings.mode) < 0
        || !number(settings.minPercent,0,100) || !number(settings.maxPercent,settings.minPercent,200)
        || !number(settings.streakBonus,0,10000) || !number(settings.participation,0,10000)
        || !number(settings.xp,0,100000) || !number(settings.gold,0,100000) || !text(settings.reward,250)
        || ['revealOnTimeout','revealWhenAllAnswered','countdownNotice'].some(function (key) {
          return own(settings,key) && typeof settings[key] !== 'boolean';
        })
        || typeof settings.autoAdvance !== 'boolean' || typeof settings.showScores !== 'boolean'
        || !Array.isArray(settings.teams) || settings.teams.length > 100 || !settings.teams.every(function (t) {
          return t && typeof t.playerId === 'string' && safeId.test(t.playerId) && text(t.name,60,true);
        })) return false;
    return quiz.questions.every(function (q) {
      if (!q || typeof q.id !== 'string' || !safeId.test(q.id) || seen.has(q.id)) return false;
      seen.add(q.id);
      return text(q.text,500,true) && Array.isArray(q.options) && q.options.length === 4
        && q.options.every(function (o) { return text(o,160,true); })
        && new Set(q.options.map(function (o) { return o.trim().toLowerCase(); })).size === 4
        && letters.indexOf(q.correct) >= 0 && text(q.explanation,600) && number(q.seconds,5,600)
        && number(q.points,1,10000) && text(q.image,512)
        && (!q.image || /^https:\/\/[^\s<>"{}\[\]@]+$/i.test(q.image));
    });
  }
  function sendSnapshot(tag, saved) {
    if (!db.session && !saved) { gm('POPQUIZ1 EMPTY ' + tag); return; }
    var payload = encodeURIComponent(JSON.stringify(saved || snapshot())).replace(/[!'()*_~]/g, function (c) {
      return '%' + c.charCodeAt(0).toString(16);
    });
    var chunks = payload.match(/.{1,1400}/g), hash = checksum(payload);
    chunks.forEach(function (part, i) {
      gm('POPQUIZ1 RESULT ' + tag + ' ' + (i + 1) + ' ' + chunks.length + ' ' + hash + ' ' + part);
    });
  }
  function changed() {
    db.sequence += 1;

  }
  function session() { return db.session; }
  function question() { return session().quiz.questions[session().index]; }
  function roster() {
    var s = session();
    findObjs({_type:'player', _online:true}).forEach(function (p) {
      if (!playerIsGM(p.id)) register(s, p.id);
    });
  }
  function eligible(playerId) {
    return typeof playerId === 'string' && safeId.test(playerId) && getObj('player',playerId) && !playerIsGM(playerId);
  }
  function register(s, playerId) {
    if (!eligible(playerId) || own(s.players, '$' + playerId) || Object.keys(s.players).length >= 100) return;
    var team = s.quiz.settings.teams.find(function (item) { return item.playerId === playerId; });
    s.players['$' + playerId] = {id:playerId, name:playerName(playerId), accountId:String(getObj('player',playerId).get('_d20userid') || ''), team:team ? team.name : ''};
  }
  function onlineParticipants() {
    return findObjs({_type:'player', _online:true}).filter(function (p) {return eligible(p.id);});
  }
  function scores() {
    var s = session(), settings = s.quiz.settings;
    return Object.keys(s.players).map(function (key) {
      var p = s.players[key], total = 0, correct = 0, incorrect = 0, unanswered = 0, sum = 0, streak = 0, longest = 0;
      s.rounds.forEach(function (round) {
        if (!round.closed || round.skipped || (s.phase === 'closed' && s.index === round.index)) return;
        var q = s.quiz.questions[round.index], answer = round.answers[key];
        if (!answer) { unanswered++; streak = 0; return; }
        sum += answer.elapsed;
        total += settings.participation;
        if (answer.choice !== q.correct) { incorrect++; streak = 0; return; }
        correct++; streak++; longest = Math.max(longest, streak);
        var points = q.points;
        if (settings.mode === 'speed') {
          var fraction = Math.max(0, 1 - answer.elapsed / (q.seconds * 1000));
          points = Math.round(points * (settings.minPercent + fraction * (settings.maxPercent - settings.minPercent)) / 100);
        }
        if (settings.mode === 'streak') points += (streak - 1) * settings.streakBonus;
        total += points;
      });
      var count = correct + incorrect;
      return {id:p.id,name:p.name,team:p.team,points:total,correct:correct,incorrect:incorrect,
        unanswered:unanswered,averageMs:count ? Math.round(sum / count) : 0,longest:longest,
        accuracy:count ? Math.round(correct * 10000 / count) / 100 : 0};
    }).sort(function (a,b) { return b.points - a.points || b.correct - a.correct || a.averageMs - b.averageMs || a.id.localeCompare(b.id); });
  }
  function snapshot() {
    var s = session(), q = question(), round = s.rounds[s.index];
    var show = round.closed && !round.skipped && s.phase !== 'closed', distribution = [0,0,0,0];
    var online = onlineParticipants();
    if (show) Object.keys(round.answers).forEach(function (key) { distribution[letters.indexOf(round.answers[key].choice)]++; });
    var result = {id:s.id,quizId:s.quiz.id,title:s.quiz.title,sequence:db.sequence,phase:s.phase,index:s.index,
      onlinePlayers:online.filter(function (p) {return safeId.test(p.id);}).slice(0,100)
        .map(function (p) {return {id:p.id,name:playerName(p.id)};}),
      total:s.quiz.questions.length,deadline:s.deadline,remaining:s.remaining,connected:online.length,
      answered:Object.keys(round.answers).length,unanswered:online.filter(function (p) {return !own(round.answers,'$'+p.id);}).length,
      question:q.text,options:q.options,correct:show ? q.correct : null,distribution:show ? distribution : null,
      scores:scores(),startedAt:s.startedAt,endedAt:s.endedAt};
    if (s.phase === 'completed') result.answers = s.rounds.filter(function (round) { return !round.skipped; })
      .flatMap(function (round) {
        return Object.keys(round.answers).map(function (key) {
          var a = round.answers[key];
          return {playerId:key.slice(1),questionId:s.quiz.questions[round.index].id,choice:a.choice,at:a.at,elapsedMs:a.elapsed};
        });
      });
    return result;
  }
  function scoreboard(final) {
    var rows = scores(), teams = Object.create(null);
    rows.forEach(function (p) { if (p.team) teams[p.team] = (teams[p.team] || 0) + p.points; });
    function row(p,i) {return '<li>' + (i+1) + '. ' + escape(p.name) + ' · ' + p.points + ' pts' + (final ? ' · ' + p.accuracy + '% accuracy' : '') + '</li>';}
    return '<b>' + (final ? 'Final podium' : 'Leaderboard') + '</b><ul>' + (final ? rows.slice(0,3) : rows.slice(0,10)).map(row).join('')
      + '</ul>' + (final ? '<b>Full leaderboard</b><ul>' + rows.map(row).join('') + '</ul>' : '')
      + (Object.keys(teams).length ? '<b>Teams</b><ul>' + Object.keys(teams).sort(function(a,b){return teams[b]-teams[a];})
        .map(function(t){return '<li>' + escape(t) + ' · ' + teams[t] + ' pts</li>';}).join('') + '</ul>' : '');
  }
  function answerCommand(s, q, choice) {
    if (!safeId.test(s.id) || !safeId.test(q.id) || letters.indexOf(choice) < 0) throw new Error('Invalid answer link');
    return 'answer ' + s.id + ' ' + q.id + ' ' + choice;
  }
  function journalButton(label, command, style) {
    // Roll20's Journal editor uses a leading backtick in the hyperlink URL.
    return '<a style="' + style + '" href="`!quiz ' + command + '">' + escape(label) + '</a>';
  }
  function questionBody() {
    var s = session(), q = question();
    return '<h3>' + escape(s.quiz.title) + '</h3><p>Question ' + (s.index + 1) + ' of ' + s.quiz.questions.length + '</p>'
      + '<p style="font-size:16px"><strong>' + escape(q.text) + '</strong></p>'
      + (q.image ? '<img alt="Question image" style="max-width:100%;height:auto" src="' + escape(q.image) + '">' : '')
      + '<p>' + q.seconds + ' seconds · ' + q.points + ' points</p>';
  }
  function options(renderButton) {
    var s = session(), q = question();
    return q.options.map(function (option, i) {
      return '<p style="margin:5px 0">' + renderButton(letters[i] + ' — ' + option, answerCommand(s,q,letters[i]),
        'display:block;padding:9px;border-radius:5px;background:' + colors[i] + ';color:' + (i === 2 ? '#221804' : '#fff')) + '</p>';
    }).join('');
  }
  function chatMode() { return db.mode !== 'handout'; }
  function card() {
    if (chatMode()) publicChat('<div style="background:#181421;color:#fff;padding:14px;border:1px solid #975de8;border-radius:10px">'
      + '<b>POP QUIZ</b>' + questionBody() + options(button) + '</div>');
  }
  function handout() {
    var entry = db.handoutId && getObj('handout',db.handoutId);
    if (!entry) {
      var existing = findObjs({_type:'handout',name:handoutName});
      entry = existing.find(function (item) {return String(item.get('tags')).indexOf('popquiz-live-managed') !== -1;});
      if (!entry) entry = createObj('handout',{name:handoutName,inplayerjournals:'all',controlledby:'',archived:false,
        tags:'["popquiz-live-managed"]'});
      if (!entry) throw new Error('Roll20 could not create the quiz handout');
      db.handoutId = entry.id;
    }
    var permissions = {};
    if (entry.get('name') !== handoutName) permissions.name = handoutName;
    if (entry.get('inplayerjournals') !== 'all') permissions.inplayerjournals = 'all';
    if (entry.get('controlledby')) permissions.controlledby = '';
    if (entry.get('archived')) permissions.archived = false;
    if (Object.keys(permissions).length) entry.set(permissions);
    return entry;
  }
  function revealBody(q) {
    return '<strong>Correct answer · ' + q.correct + ' — ' + escape(q.options[letters.indexOf(q.correct)]) + '</strong>'
      + (q.explanation ? '<p>' + escape(q.explanation) + '</p>' : '');
  }
  function handoutNotes() {
    var s = session(), body;
    if (db.mode === 'chat') body = '<p>Chat mode is active. Open Text Chat to play.</p>';
    else if (!s) body = '<p>Welcome to PopQuiz! Waiting for the GM to start a quiz.</p>';
    else if (s.phase === 'completed') body = '<h3>' + escape(s.quiz.title) + '</h3><p>Quiz completed · '
      + s.quiz.questions.length + ' total questions · ' + (s.index + 1) + ' reached</p>' + scoreboard(true);
    else {
      body = questionBody();
      if (s.phase === 'open') body += '<p><strong>Answers open</strong></p>' + options(journalButton);
      if (s.phase === 'paused') body += '<p><strong>Paused</strong> · ' + Math.ceil(s.remaining / 1000) + ' seconds remaining</p>';
      if (s.phase === 'closed') body += '<p><strong>Time is up! Waiting for results.</strong></p>';
      if (s.phase === 'revealed') {
        var q = question(), current = snapshot();
        if (!current.distribution) body += '<p>Question skipped.</p>';
        else {
          var count = current.answered, correct = current.distribution[letters.indexOf(q.correct)];
          body += '<p><strong>Answer revealed</strong></p>' + revealBody(q)
            + '<p>' + Object.keys(s.players).length + ' participants · ' + count + ' submitted · '
            + (count ? Math.round(correct * 100 / count) : 0) + '% correct among submissions</p>'
            + '<p>' + letters.map(function (letter, i) {return letter + ': ' + current.distribution[i];}).join(' · ') + '</p>'
            + (s.quiz.settings.showScores || s.showLeaderboard ? scoreboard(false) : '');
        }
      }
    }
    return '<div style="padding:12px;border:1px solid #9364bb;border-radius:8px;overflow-wrap:anywhere"><h2>PopQuiz</h2>'
      + body + '<p><small>If this view is out of date, close it and reopen PopQuiz — Live Quiz from the Journal.</small></p></div>';
  }
  function updateHandout(force) {
    if (db.mode === 'chat' && !db.handoutId && !force) return;
    try {
      var entry = handout();
      entry.set('notes',handoutNotes());
      db.handoutError = '';
    } catch (error) {
      if (!db.handoutError || force) gm('Quiz handout unavailable. Try !quiz handout repair or select !quiz mode chat.');
      db.handoutError = 'unavailable';
    }
  }
  function allAnswered() {
    var s = session();
    if (!s || s.phase !== 'open' || !s.quiz.settings.revealWhenAllAnswered) return;
    var eligibleOnline = onlineParticipants().filter(function (p) {return own(s.players,'$'+p.id);});
    if (eligibleOnline.length && eligibleOnline.every(function (p) {return own(s.rounds[s.index].answers,'$'+p.id);})) close(false,true);
  }
  function schedule() {
    clearTimeout(timer);
    var s = session();
    if (!s || !s.deadline || (s.phase !== 'open' && s.phase !== 'revealed')) return;
    if (s.deadline <= Date.now()) {
      if (s.phase !== 'open') next();
      else if (s.quiz.settings.revealOnTimeout === false) {
        s.rounds[s.index].closed = true; s.phase = 'closed'; s.deadline = 0;
        if (chatMode()) publicChat('Time is up! Waiting for results.');
        changed(); updateHandout();
      } else close(false, true);
      return;
    }
    var remaining = s.deadline - Date.now();
    var round = s.rounds[s.index];
    if (s.phase === 'open' && s.quiz.settings.countdownNotice && !round.notice && remaining > 10000) {
      timer = setTimeout(schedule,remaining - 10000);
    } else {
      if (s.phase === 'open' && s.quiz.settings.countdownNotice && !round.notice && remaining <= 10000) {
        round.notice = true;
        publicChat('PopQuiz: ' + Math.ceil(remaining / 1000) + ' seconds remaining.');
      }
      timer = setTimeout(schedule,remaining);
    }
  }
  function openRound() {
    var s = session();
    roster();
    s.rounds.push({index:s.index,answers:{},closed:false,skipped:false});
    s.phase = 'open'; s.remaining = 0; s.deadline = Date.now() + question().seconds * 1000;
    s.showLeaderboard = false; card(); changed(); updateHandout(); schedule();
  }
  function close(skip, auto) {
    var s = session(), q = question(), round = s.rounds[s.index];
    round.closed = true; round.skipped = skip;
    s.phase = 'revealed'; s.remaining = 0;
    s.deadline = auto && s.quiz.settings.autoAdvance ? Date.now() + 5000 : 0;
    if (!skip && chatMode()) publicChat(revealBody(q) + (s.quiz.settings.showScores ? scoreboard(false) : ''));
    changed(); updateHandout(); schedule();
  }
  function finish() {
    var s = session(), rules = s.quiz.settings;
    if (['open','paused','closed'].indexOf(s.phase) >= 0) close(false,false);
    s.phase = 'completed'; s.deadline = 0; s.endedAt = Date.now(); changed(); updateHandout(); schedule();
    db.history = (db.history || []).concat(snapshot()).slice(-10);
    var rewards = (rules.xp || rules.gold || rules.reward
      ? '<p>GM rewards · ' + rules.xp + ' XP · ' + rules.gold + ' gold · ' + escape(rules.reward) + '</p>' : '');
    if (chatMode()) publicChat(scoreboard(true) + rewards);
    else if (rewards) gm(rewards);
  }
  function next() {
    var s = session();
    if (['open','paused','closed'].indexOf(s.phase) >= 0) close(false,false);
    if (s.index + 1 >= s.quiz.questions.length) { finish(); return; }
    s.index++; openRound();
  }
  function answer(msg, args) {
    var s = session(), choice = args[2], key = '$' + msg.playerid;
    if (!eligible(msg.playerid)) { whisper(msg.playerid,'Only participating Roll20 players can answer.'); return; }
    if (!s || args.length !== 3 || s.id !== args[0] || question().id !== args[1] || letters.indexOf(choice) < 0) {
      whisper(msg.playerid, 'That answer button is no longer valid.'); return;
    }
    if (s.phase !== 'open' || Date.now() >= s.deadline) { whisper(msg.playerid,'Answers are closed.'); return; }
    var round = s.rounds[s.index];
    if (own(round.answers,key)) { whisper(msg.playerid,'Your answer is already locked.'); return; }
    register(s,msg.playerid);
    if (!own(s.players,key)) { whisper(msg.playerid,'This session is full.'); return; }
    round.answers[key] = {choice:choice,at:Date.now(),elapsed:Math.max(0,question().seconds*1000-(s.deadline-Date.now()))};
    whisper(msg.playerid,'Your answer ' + choice + ' — ' + escape(question().options[letters.indexOf(choice)]) + ' has been submitted.');
    changed(); allAnswered();
  }
  function receive(args) {
    var tag = args[1], key = '$' + tag;
    if (!safeId.test(tag || '')) throw new Error('Invalid transfer ID');
    if (args[0] === 'commit') {
      if (own(db.receipts,key)) { gm('POPQUIZ1 IMPORTED ' + tag); return; }
      var item = db.transfers[key];
      if (!item || Object.keys(item.parts).length !== item.total) throw new Error('Transfer incomplete');
      var payload = Array.from({length:item.total},function(_,i){return item.parts[i+1];}).join('');
      if (checksum(payload) !== item.hash) throw new Error('Checksum mismatch');
      var quiz = JSON.parse(decodeURIComponent(payload));
      if (!validate(quiz)) throw new Error('Invalid quiz payload');
      if (!own(db.quizzes,'$'+quiz.id) && Object.keys(db.quizzes).length >= 100) throw new Error('Quiz library is full');
      db.quizzes['$'+quiz.id] = quiz; db.receipts[key] = Date.now(); delete db.transfers[key];
      gm('POPQUIZ1 IMPORTED ' + tag + ' · ' + escape(quiz.title)); return;
    }
    var index = Number(args[2]), total = Number(args[3]), hash = args[4], part = args[5];
    if (args.length !== 6 || args[0] !== '1' || !number(total,1,300) || !number(index,1,total)
        || !/^[a-f0-9]{8}$/.test(hash) || !/^[%\w.~*-]{1,1400}$/.test(part)) throw new Error('Invalid transfer chunk');
    if (own(db.receipts,key)) return;
    if (!own(db.transfers,key)) {
      if (Object.keys(db.transfers).length >= 5) throw new Error('Too many transfers in progress');
      db.transfers[key] = {total:total,hash:hash,parts:{},at:Date.now()};
    }
    var transfer = db.transfers[key];
    if (transfer.total !== total || transfer.hash !== hash || (transfer.parts[index] && transfer.parts[index] !== part)) throw new Error('Conflicting transfer');
    transfer.parts[index] = part; transfer.at = Date.now();
  }
  function menu() {
    gm('<b>PopQuiz GM controls</b><p>' + ['list','next','reveal','skip','pause','resume','scores','status','stop','reset','export','handout setup','handout refresh','handout status','mode handout','mode hybrid','mode chat'].map(function(c){return button(c,c);}).join(' ') + '</p>');
  }
  function command(action, args) {
    var s = session();
    if (action === 'handout') {
      if (args[0] === 'status') {
        var available = db.handoutId && getObj('handout',db.handoutId) && !db.handoutError;
        return gm('Presentation: ' + db.mode + (available ? ' · Open PopQuiz — Live Quiz from the Journal.' : ' · Run !quiz handout setup to create or repair the handout.'));
      }
      if (['setup','refresh','repair'].indexOf(args[0]) < 0) throw new Error('Use !quiz handout setup, refresh, status or repair');
      updateHandout(true);
      if (db.handoutError) throw new Error('Handout unavailable');
      return gm('PopQuiz — Live Quiz is ready. Open it from the Journal and click Show to Players.');
    }
    if (action === 'mode') {
      if (modes.indexOf(args[0]) < 0) throw new Error('Choose handout, hybrid or chat');
      var previous = db.mode;
      db.mode = args[0];
      updateHandout(); changed();
      if (s && s.phase === 'open' && previous === 'handout' && chatMode()) card();
      return gm('PopQuiz presentation · ' + db.mode);
    }
    if (action === 'bridge') {
      if (!safeId.test(args[0] || '')) throw new Error('Invalid bridge request');
      if (args[1] === 'probe') {
        gm('POPQUIZ1 PROBE ' + args[0] + ' ' + (s ? s.id : 'none') + ' ' + db.sequence + ' ' + (s ? s.phase : 'empty'));
      } else if (args[1] === 'handout') {
        var entry = db.handoutId && getObj('handout',db.handoutId);
        gm('POPQUIZ1 HANDOUT ' + args[0] + ' ' + (entry && !db.handoutError && safeId.test(entry.id) ? entry.id : 'none') + ' ' + db.mode);
      } else if (args[1] === 'history') {
        gm('POPQUIZ1 HISTORY ' + args[0] + ' ' + (db.history || []).map(function (item) {return item.id;}).join(','));
      } else {
        var saved = args[1] && (db.history || []).find(function (item) {return item.id === args[1];});
        if (args[1] && !saved) gm('POPQUIZ1 EMPTY ' + args[0]); else sendSnapshot(args[0], saved);
      }
      return;
    }
    if (action === 'control') {
      var tag = args[0], control = args[1], guard = args[2];
      if (!safeId.test(tag || '') || ['start','next','reveal','skip','pause','resume','status','stop','reset','scores','handout-setup','handout-refresh','mode-handout','mode-hybrid','mode-chat'].indexOf(control) < 0) throw new Error('Invalid control');
      if (!safeId.test(guard || '')) throw new Error('Invalid session guard');
      if (!own(db.controls,'$'+tag)) {
        try {
          if (guard !== '-' && (!s || s.id !== guard)) throw new Error('Stale session control');
          if (control.indexOf('handout-') === 0) command('handout',[control.slice(8)]);
          else if (control.indexOf('mode-') === 0) command('mode',[control.slice(5)]);
          else command(control,args.slice(3));
          db.controls['$'+tag] = {ok:true,at:Date.now()};
        }
        catch (error) { db.controls['$'+tag] = {ok:false,at:Date.now()}; }
      }
      gm('POPQUIZ1 ACK ' + tag + ' ' + (db.controls['$'+tag].ok ? 'ok' : 'error'));
      sendSnapshot(tag); return;
    }
    if (action === 'menu') return menu();
    if (action === 'import') return args.length ? receive(args) : gm('Paste the import commands from the dashboard, followed by the commit command.');
    if (action === 'list') return gm(Object.keys(db.quizzes).map(function(k){
      var quiz = db.quizzes[k]; return button(quiz.title,'start '+quiz.id) + ' ' + button('Delete','delete '+quiz.id);
    }).join('<br>') || 'No imported quizzes.');
    if (action === 'delete' && safeId.test(args[0] || '')) { delete db.quizzes['$'+args[0]]; return gm('Quiz removed from library.'); }
    if (action === 'start') {
      if (s && s.phase !== 'completed') throw new Error('Finish the current session first');
      var quiz = db.quizzes['$'+args[0]];
      if (!quiz) throw new Error('Unknown quiz. Use !quiz list');
      db.session = {id:id(),quiz:quiz,index:0,rounds:[],players:{},startedAt:Date.now(),endedAt:0};
      openRound();
      if (db.mode !== 'chat') gm('Players can open PopQuiz — Live Quiz from the Journal. To open it for them, use the handout’s Show to Players control.');
      return;
    }
    if (action === 'reset') {
      if (s && s.phase !== 'completed') finish();
      db.session = null; changed(); updateHandout(); schedule(); return;
    }
    if (action === 'export') {
      var history = db.history || [], saved = args[0] ? history.find(function (item) { return item.id === args[0]; }) : history[history.length - 1];
      if (!saved) throw new Error('No completed session to export');
      sendSnapshot(id(), saved); return;
    }
    if (!s) throw new Error('No current session');
    if (action === 'scores') {
      if (s.phase === 'revealed') { s.showLeaderboard = true; updateHandout(); }
      return gm(scoreboard(s.phase === 'completed'));
    }
    if (action === 'status') return gm(escape(s.quiz.title) + ' · ' + s.phase + ' · question ' + (s.index+1));
    if (s.phase === 'completed') throw new Error('Session is complete');
    if (action === 'stop') return finish();
    if (action === 'next') return next();
    if (action === 'skip' && (['open','paused','closed'].indexOf(s.phase) >= 0)) { close(true,false); next(); return; }
    if (action === 'reveal' && (['open','paused','closed'].indexOf(s.phase) >= 0)) return close(false,true);
    if (action === 'pause' && s.phase === 'open') {
      s.remaining = Math.max(0,s.deadline-Date.now()); s.deadline = 0; s.phase = 'paused';
      if (chatMode()) publicChat('Quiz paused.');
      changed(); updateHandout(); schedule(); return;
    }
    if (action === 'resume' && s.phase === 'paused') {
      s.deadline = Date.now()+s.remaining; s.remaining = 0; s.phase = 'open';
      if (chatMode()) publicChat('Quiz resumed.');
      changed(); updateHandout(); allAnswered(); schedule(); return;
    }
    throw new Error('Command unavailable. Use !quiz menu');
  }
  on('ready', function () {
    db = state.PopQuizV1 || (state.PopQuizV1 = {quizzes:{},transfers:{},receipts:{},controls:{},sequence:0,counter:0});
    if (modes.indexOf(db.mode) < 0) db.mode = 'handout';
    updateHandout(); schedule();
  });
  on('destroy:handout',function (entry) {
    if (db && entry.id === db.handoutId) {
      db.handoutId = null;
      if (db.mode !== 'chat') updateHandout(true);
    }
  });
  on('chat:message', function (msg) {
    if (!db || msg.type !== 'api' || !/^!quiz(?:\s|$)/.test(msg.content) || msg.playerid === 'API') return;
    var args = msg.content.trim().split(/\s+/).slice(1), action = args.shift() || 'help';
    if (action === 'help') return whisper(msg.playerid,'Open PopQuiz — Live Quiz in the Journal or use the current chat card. GMs can use !quiz menu.');
    if (action === 'answer') return answer(msg,args);
    if (!playerIsGM(msg.playerid)) return whisper(msg.playerid,'This command requires a GM.');
    if (session() && session().phase === 'open' && Date.now() >= session().deadline) schedule();
    Object.keys(db.transfers).forEach(function(k){ if (Date.now()-db.transfers[k].at > 1800000) delete db.transfers[k]; });
    Object.keys(db.receipts).forEach(function(k){ if (Date.now()-db.receipts[k] > 86400000) delete db.receipts[k]; });
    Object.keys(db.controls).forEach(function(k){ if (Date.now()-db.controls[k].at > 86400000) delete db.controls[k]; });
    try { command(action,args); }
    catch (error) { gm('PopQuiz · ' + escape(error instanceof SyntaxError ? 'Malformed transfer payload' : error.message)); }
  });
  on('change:player:_online',function () { if (db && session() && session().phase !== 'completed') {
    if (session().phase === 'open') roster();
    changed(); allAnswered();
  } });
}());
