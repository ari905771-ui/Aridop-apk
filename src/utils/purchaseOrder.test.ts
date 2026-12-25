import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGmailComposeUrl,
  buildInstagramChatUrl,
  buildMailtoUrl,
  buildOrderMessage,
  buildOrderSubject,
  buildTelegramChatUrl,
  normalizeExternalUrl,
  sanitizeHttpUrl,
} from './purchaseOrder';

test('buildOrderSubject and buildOrderMessage include item, price, and user email', () => {
  const subject = buildOrderSubject({
    siteName: 'Web Aridop',
    itemLabel: 'Full Akses Bulanan',
    priceLabel: 'Rp 500.000 / bulan',
    userEmail: 'buyer@gmail.com',
  });
  assert.equal(subject, '[Web Aridop] Pembelian: Full Akses Bulanan (Rp 500.000 / bulan)');

  const body = buildOrderMessage({
    siteName: 'Web Aridop',
    itemLabel: 'Full Akses Bulanan',
    priceLabel: 'Rp 500.000 / bulan',
    userEmail: 'buyer@gmail.com',
  });
  assert.match(body, /Item: Full Akses Bulanan/);
  assert.match(body, /Harga: Rp 500\.000 \/ bulan/);
  assert.match(body, /Akun Google saya: buyer@gmail\.com/);
});

test('buildOrderMessage provides placeholder when guest email is empty', () => {
  const body = buildOrderMessage({
    siteName: 'Web Aridop',
    itemLabel: 'Skill Python Tanpa Batas',
    priceLabel: 'Rp 75.000',
    userEmail: null,
  });
  assert.match(body, /isi email Google Anda di sini/);
});

test('buildGmailComposeUrl and buildMailtoUrl encode recipient, subject, and body', () => {
  const gmailUrl = buildGmailComposeUrl({
    toEmail: 'ari905771@gmail.com',
    subject: 'Beli Item',
    body: 'Halo Admin',
  });
  const parsed = new URL(gmailUrl);
  assert.equal(parsed.origin, 'https://mail.google.com');
  assert.equal(parsed.searchParams.get('to'), 'ari905771@gmail.com');
  assert.equal(parsed.searchParams.get('su'), 'Beli Item');
  assert.equal(parsed.searchParams.get('body'), 'Halo Admin');

  const mailto = buildMailtoUrl({
    toEmail: 'ari905771@gmail.com',
    subject: 'Beli Item',
    body: 'Halo Admin',
  });
  assert.equal(
    mailto,
    'mailto:ari905771%40gmail.com?subject=Beli%20Item&body=Halo%20Admin'
  );
});

test('buildTelegramChatUrl appends pre-filled text query parameter', () => {
  const tgUrl = buildTelegramChatUrl('t.me/Ari1927Ahoy', 'Halo Admin saya mau beli');
  const parsed = new URL(tgUrl);
  assert.equal(parsed.origin, 'https://t.me');
  assert.equal(parsed.pathname, '/Ari1927Ahoy');
  assert.equal(parsed.searchParams.get('text'), 'Halo Admin saya mau beli');
});

test('normalizeExternalUrl and sanitizeHttpUrl enforce http/https and block dangerous schemes', () => {
  assert.equal(
    normalizeExternalUrl('instagram.com/rvlsiari', 'https://instagram.com'),
    'https://instagram.com/rvlsiari'
  );
  assert.equal(
    buildInstagramChatUrl(''),
    'https://www.instagram.com/rvlsiari?dmpr=MTEyNTY2NGxudDJ3dw=='
  );
  assert.equal(sanitizeHttpUrl('javascript:alert(1)', '#'), '#');
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>', '#'), '#');
  assert.equal(sanitizeHttpUrl('vbscript:msgbox(1)', 'https://t.me/Ari1927Ahoy'), 'https://t.me/Ari1927Ahoy');
  assert.equal(sanitizeHttpUrl('https://github.com/aridop', '#'), 'https://github.com/aridop');
});
