import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Instagram, Mail, Send, ShieldCheck, X } from 'lucide-react';
import {
  buildGmailComposeUrl,
  buildInstagramChatUrl,
  buildMailtoUrl,
  buildOrderMessage,
  buildOrderSubject,
  buildTelegramChatUrl,
} from '../utils/purchaseOrder';

export interface PendingPurchaseRequest {
  itemLabel: string;
  priceLabel: string;
}

interface PurchaseContactModalProps {
  open: boolean;
  request: PendingPurchaseRequest | null;
  siteName: string;
  adminEmail: string;
  instagramUrl: string;
  telegramUrl: string;
  userEmail?: string | null;
  accentButtonClass: string;
  onClose: () => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

export function PurchaseContactModal({
  open,
  request,
  siteName,
  adminEmail,
  instagramUrl,
  telegramUrl,
  userEmail,
  accentButtonClass,
  onClose,
  onNotify,
}: PurchaseContactModalProps) {
  const [buyerEmail, setBuyerEmail] = useState(userEmail ?? '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setBuyerEmail(userEmail ?? '');
      setCopied(false);
    }
  }, [open, userEmail, request?.itemLabel, request?.priceLabel]);

  if (!open || !request) return null;

  const subject = buildOrderSubject({
    siteName,
    itemLabel: request.itemLabel,
    priceLabel: request.priceLabel,
    userEmail: buyerEmail,
  });

  const orderMessage = buildOrderMessage({
    siteName,
    itemLabel: request.itemLabel,
    priceLabel: request.priceLabel,
    userEmail: buyerEmail,
  });

  const gmailComposeUrl = buildGmailComposeUrl({
    toEmail: adminEmail,
    subject,
    body: orderMessage,
  });
  const mailtoUrl = buildMailtoUrl({
    toEmail: adminEmail,
    subject,
    body: orderMessage,
  });
  const igUrl = buildInstagramChatUrl(instagramUrl);
  const tgUrl = buildTelegramChatUrl(telegramUrl, orderMessage);

  const copyMessage = async (silent = false) => {
    try {
      await navigator.clipboard?.writeText(orderMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      if (!silent) {
        onNotify('Format pesanan berhasil disalin! Tinggal tempel di chat Admin.');
      }
    } catch {
      if (!silent) {
        onNotify('Salin teks pesanan dari kotak di bawah secara manual.', 'error');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="purchase-modal-title"
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-[#141416] border border-zinc-800 p-6 space-y-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Konfirmasi Pembelian ke Admin</span>
            </p>
            <h2 id="purchase-modal-title" className="font-serif text-xl sm:text-2xl text-zinc-50">
              {request.itemLabel}
            </h2>
            <p className="text-sm font-semibold text-blue-400 tabular-nums">{request.priceLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
            aria-label="Tutup jendela pembelian"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-300 leading-relaxed">
          Untuk pembelian item, skill Arie Agen, maupun paket Full Akses, silakan kirim pesanan Anda melalui{' '}
          <strong className="text-zinc-100">Gmail</strong>, chat di{' '}
          <strong className="text-zinc-100">Instagram</strong>, atau chat di{' '}
          <strong className="text-zinc-100">Telegram</strong> Admin agar akses diaktifkan ke akun Anda.
        </p>

        <div>
          <label
            htmlFor="purchase-buyer-email"
            className="block text-xs font-medium text-zinc-400 mb-1.5"
          >
            Email Akun Google yang Akan Diaktifkan
          </label>
          <input
            id="purchase-buyer-email"
            type="email"
            value={buyerEmail}
            onChange={(e) => setBuyerEmail(e.target.value)}
            placeholder="emailanda@gmail.com"
            className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#0A0A0B] border border-zinc-800 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-zinc-500"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="purchase-order-preview"
              className="text-xs font-medium text-zinc-400"
            >
              Format Pesan Pesanan
            </label>
            <button
              type="button"
              onClick={() => void copyMessage(false)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Pesan</span>
                </>
              )}
            </button>
          </div>
          <textarea
            id="purchase-order-preview"
            readOnly
            rows={6}
            data-allow-copy="true"
            data-allow-select="true"
            value={orderMessage}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl bg-[#0A0A0B] border border-zinc-800 text-zinc-200 leading-relaxed focus:outline-none select-text"
          />
        </div>

        <div className="space-y-2.5 pt-1">
          <p className="text-xs font-medium text-zinc-400">Pilih Saluran Pembelian Resmi:</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <a
              href={gmailComposeUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                void copyMessage(true);
                onNotify(`Membuka Gmail ke ${adminEmail}...`);
              }}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${accentButtonClass}`}
            >
              <Mail className="w-4 h-4 shrink-0" />
              <span>Kirim Gmail</span>
            </a>

            <a
              href={igUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                void copyMessage(true);
                onNotify('Pesan disalin! Silakan kirim DM di Instagram Admin.');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 transition-colors"
            >
              <Instagram className="w-4 h-4 shrink-0 text-rose-400" />
              <span>Chat IG</span>
            </a>

            <a
              href={tgUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                void copyMessage(true);
                onNotify('Membuka chat Telegram Admin dengan pesan pesanan.');
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-100 transition-colors"
            >
              <Send className="w-4 h-4 shrink-0 text-sky-400" />
              <span>Chat Telegram</span>
            </a>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-zinc-500">
            <a
              href={mailtoUrl}
              className="inline-flex items-center gap-1 hover:text-zinc-300 underline underline-offset-4"
            >
              <span>Buka lewat aplikasi email bawaan ({adminEmail})</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
