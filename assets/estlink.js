/*
 * Rigbook estimate links (no server).
 *
 * The estimate the customer sees travels inside the link itself, after the "#".
 * Browsers never send that part to a web server, so nothing is stored anywhere:
 *   https://<site>/approve/#<packed estimate>
 * The customer approves or declines on that page, and the page builds a reply link
 * they text or email back to the contractor:
 *   https://<site>/r/#<packed reply>   ->   opens Rigbook (rigbook://reply#<packed reply>)
 *
 * Used by the app (app/index.html) and by the website (site/). Needs fflate (vendor/fflate.js).
 */
(function (root) {
  'use strict';
  var VERSION = 1;

  function b64urlFromBytes(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function bytesFromB64url(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function ff() {
    var f = root.fflate;
    if (!f) throw new Error('fflate is not loaded');
    return f;
  }
  function pack(obj) {
    var f = ff();
    var raw = f.strToU8(JSON.stringify(obj));
    return b64urlFromBytes(f.deflateSync(raw, { level: 9 }));
  }
  function unpack(str) {
    var f = ff();
    return JSON.parse(f.strFromU8(f.inflateSync(bytesFromB64url(str))));
  }
  function clip(s, n) { return String(s == null ? '' : s).slice(0, n); }
  function cents(n) { n = Math.round(Number(n)); return isFinite(n) ? n : 0; }

  // ---- Estimate (what the customer sees) ----
  // est: {token, num, title, sentTs, cname, address, planned, items:[{desc,qty,unit,price,total}],
  //       sub, taxLabel, tax, total, notes, biz:{name, phone, email}}
  function packEstimate(est) {
    var b = est.biz || {};
    return pack({
      v: VERSION,
      t: clip(est.token, 24),
      n: clip(est.num, 24),
      ti: clip(est.title, 160),
      d: est.sentTs || Date.now(),
      c: clip(est.cname, 120),
      ad: clip(est.address, 200),
      pl: clip(est.planned, 120),
      it: (est.items || []).slice(0, 200).map(function (it) {
        return [clip(it.desc, 200), Number(it.qty) || 0, clip(it.unit, 20), cents(it.price), cents(it.total)];
      }),
      s: cents(est.sub),
      tl: clip(est.taxLabel, 60),
      x: cents(est.tax),
      T: cents(est.total),
      no: clip(est.notes, 1500),
      b: { n: clip(b.name, 120), p: clip(b.phone, 40), e: clip(b.email, 120) }
    });
  }
  function unpackEstimate(str) {
    var o = unpack(str);
    if (!o || o.v !== VERSION || !o.t) throw new Error('bad estimate link');
    var b = o.b || {};
    return {
      token: String(o.t), num: String(o.n || ''), title: String(o.ti || ''), sentTs: o.d,
      cname: String(o.c || ''), address: String(o.ad || ''), planned: String(o.pl || ''),
      items: (o.it || []).map(function (r) {
        return { desc: String(r[0] || ''), qty: Number(r[1]) || 0, unit: String(r[2] || ''), price: cents(r[3]), total: cents(r[4]) };
      }),
      sub: cents(o.s), taxLabel: String(o.tl || ''), tax: cents(o.x), total: cents(o.T), notes: String(o.no || ''),
      biz: { name: String(b.n || ''), phone: String(b.p || ''), email: String(b.e || '') }
    };
  }

  // ---- Reply (what comes back to the contractor) ----
  // reply: {token, num, answer:'approve'|'decline', name, note, ts, total}
  function packReply(r) {
    return pack({
      v: VERSION, t: clip(r.token, 24), n: clip(r.num, 24), a: r.answer === 'approve' ? 'y' : 'n',
      nm: clip(r.name, 120), no: clip(r.note, 300), ts: r.ts || Date.now(), T: cents(r.total)
    });
  }
  function unpackReply(str) {
    var o = unpack(str);
    if (!o || o.v !== VERSION || !/^[a-z0-9]{6,24}$/.test(String(o.t || '')) || (o.a !== 'y' && o.a !== 'n')) {
      throw new Error('bad reply link');
    }
    return {
      token: String(o.t), num: String(o.n || ''), answer: o.a === 'y' ? 'approve' : 'decline',
      name: String(o.nm || '').replace(/\s+/g, ' ').trim(), note: String(o.no || ''),
      ts: Number(o.ts) || Date.now(), total: cents(o.T)
    };
  }
  // Finds a packed reply in anything the owner pastes or taps: an https reply link, a rigbook:// link, or a whole text message.
  function findReply(text) {
    var m = /(?:\/r\/|rigbook:\/\/reply\/?)#([A-Za-z0-9_-]{8,})/.exec(String(text || ''));
    if (!m) return null;
    try { return unpackReply(m[1]); } catch (e) { return null; }
  }

  root.RigbookLink = {
    packEstimate: packEstimate, unpackEstimate: unpackEstimate,
    packReply: packReply, unpackReply: unpackReply, findReply: findReply
  };
})(typeof self !== 'undefined' ? self : this);
