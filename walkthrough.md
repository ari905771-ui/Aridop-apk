# Security Summary

- **Akses Pembelian & Entitlement Firestore Terkendali Admin**: Memperketat `firestore.rules` sehingga pengguna biasa tidak dapat memodifikasi `fullAccessExpiresAtMs`, `fullAccessOrderRef`, atau membuat dokumen `/users/{userUid}/unlockedSkills/{skillId}` secara langsung melalui SDK klien; hanya akun Admin terverifikasi (`ari905771@gmail.com`) yang berwenang mengaktifkan akses berbayar setelah konfirmasi lewat Gmail, Instagram, atau Telegram.
- **Anti Copy-Paste & Perlindungan Kode Web/APK**: Menonaktifkan source map produksi (`sourcemap: false`), menambahkan CSS `user-select: none` serta `-webkit-touch-callout: none` pada antarmuka dan blok kode (`HiddenTerminal` & `PopGamePanel` menyembunyikan tombol salin bebas untuk non-Admin), serta memasang `securityShield` untuk memblokir `contextmenu`, `copy`/`cut`, `selectstart`, `dragstart`, dan pintasan inspeksi (`F12`, `Ctrl/Cmd+Shift+I/J/C`, `Ctrl/Cmd+U`, `Ctrl/Cmd+S`) sambil mempertahankan input formulir dan tombol salin pesan pesanan resmi tetap berfungsi.
- **Pengerasan Android APK (`com.apk.heckking`)**: Mematikan `android:allowBackup` dan `android:usesCleartextTraffic` di `AndroidManifest.xml`, menonaktifkan `allowMixedContent` di `capacitor.config.json`, mengaktifkan `FLAG_SECURE`, mematikan `WebView.setWebContentsDebuggingEnabled(false)`, menonaktifkan akses file/content URI serta long-press WebView di `MainActivity.java`, mewajibkan HTTPS pada Custom Tabs & DownloadManager dengan sanitasi nama berkas, serta mengaktifkan `minifyEnabled true` + `shrinkResources true` pada build rilis Gradle.
- **Backend CORS Allowlist, Header Keamanan & Validasi Input**: Mengganti `Access-Control-Allow-Origin: *` di `server.ts` dengan allowlist origin resmi (Cloud Run, localhost, Capacitor WebView), menyematkan `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, dan `Cross-Origin-Opener-Policy`, membatasi laju permintaan per akun/IP, memvalidasi tipe MIME serta ukuran lampiran gambar, serta menyaring skema tautan berbahaya (`javascript:`/`data:`) pada `sanitizeHttpUrl` dan pratinjau PDF di `FileVault`.

## PoC Verification

1. **Perlindungan Aturan Database (`firestore.rules`)**
   - *Skenario Uji*: Pengguna terautentikasi non-admin mencoba menulis langsung ke `/users/{uid}/unlockedSkills/secdef` atau memperbarui `fullAccessExpiresAtMs > 0` pada `/users/{uid}`.
   - *Verifikasi*: Dicegah oleh aturan `isOwner()` di `firestore.rules` (lolos validasi `npx eslint firestore.rules` dan di-deploy ke Firebase project `project-ad39c1c3-7f93-42bc-b45`).

2. **Sanitasi URL & Anti-XSS (`src/utils/purchaseOrder.test.ts`, `src/components/FileVault.tsx`)**
   - *Skenario Uji*: Memasukkan skema `javascript:alert(1)`, `data:text/html,...`, dan `vbscript:...` ke helper tautan proyek/sosial serta payload non-PDF ke pratinjau PDF.
   - *Verifikasi*: `sanitizeHttpUrl` menolak seluruh skema selain `http:`/`https:` (terverifikasi 8/8 unit test `tsx --test` lulus), dan `FileVault` hanya merender `<iframe>` untuk `data:application/pdf` atau `blob:`.

3. **Anti Copy-Paste & Inspeksi Kode (`src/utils/securityShield.test.ts`, Verifikasi Browser Playwright)**
   - *Skenario Uji*: Memicu `contextmenu`, `copy`, dan pintasan `F12` / `Ctrl+Shift+I` / `Ctrl+U` sebagai pengunjung non-admin, lalu menguji input form dan `Salin Pesan` pada `PurchaseContactModal`.
   - *Verifikasi*: `shouldBlockClipboardEvent` & `shouldBlockInspectShortcut` memblokir penyalinan teks/kode maupun inspeksi pengunjung biasa, sementara `<input>`, `<textarea data-allow-copy="true">`, dan akun Admin tetap berfungsi.

4. **Keamanan Paket ZIP, Build Produksi & Konfigurasi APK**
   - *Skenario Uji*: Memeriksa isi `public/app.zip`, folder `dist/assets/`, dan aset WebView `android/app/src/main/assets/public/` setelah `npm run build:zip && npm run build && npx cap sync android`.
   - *Verifikasi*: `public/app.zip` memuat 50 file termasuk folder `apk/` (`apk/LINK_DOWNLOAD_APK.txt` & `apk/download-apk.html`) tanpa `.env`/kunci rahasia/`*.map`; `dist/assets/` bebas berkas `.map`; dan biner `.apk` bersarang tidak ikut tersalin ke aset WebView Android.
