// Base64 to and from UTF-8 text and raw bytes.
(function () {
  'use strict';
  const FL = (globalThis.FormatLab = globalThis.FormatLab || {});

  function encode(text, { urlSafe = false } = {}) {
    const bytes = new TextEncoder().encode(text);
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 0x8000) chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)));
    const out = btoa(chunks.join(''));
    return {
      output: urlSafe ? out.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : out,
      bytes: bytes.length,
    };
  }

  // Accepts standard and URL-safe Base64, line breaks, missing padding and data: URLs.
  // text is null when the bytes are not valid UTF-8.
  function decode(input) {
    const prefix = /^\s*data:[^,]*;base64,/i.exec(input);
    const from = prefix ? prefix[0].length : 0;
    const bad = /[^A-Za-z0-9+/_=\s-]/u.exec(input.slice(from));
    if (bad) throw new Error(`"${bad[0]}" at character ${from + bad.index + 1} is not a Base64 character.`);
    const compact = input.slice(from).replace(/\s+/g, '');
    const body = compact.replace(/=+$/, '');
    if (body.includes('=')) throw new Error('"=" can only appear at the end. This may be several Base64 values joined together.');
    if (compact.length - body.length > 2) throw new Error('There can be at most two "=" at the end.');
    if (body.length % 4 === 1) throw new Error('The length is not possible for Base64. A character is missing or extra.');
    const binary = atob(body.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    let text = null;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes); } catch { /* not text */ }
    return { bytes, text };
  }

  function hex(bytes, limit = 4096) {
    const lines = [];
    for (let i = 0; i < Math.min(bytes.length, limit); i += 16) {
      const row = Array.from(bytes.subarray(i, Math.min(i + 16, limit)));
      const codes = row.map((x) => x.toString(16).padStart(2, '0')).join(' ').padEnd(47);
      const chars = row.map((x) => (x > 31 && x < 127 ? String.fromCharCode(x) : '.')).join('');
      lines.push(`${i.toString(16).padStart(8, '0')}  ${codes}  ${chars}`);
    }
    return lines.join('\n');
  }

  FL.base64 = { encode, decode, hex };
})();
