import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileArchive,
  FileImage,
  FileText,
  FileType2,
  FolderPlus,
  Search,
  Trash2,
  Upload,
  X,
  Check,
} from 'lucide-react';
import { FileKind, ThemeAccent, UploadedFile } from '../types';
import { THEME_MAP } from '../data/defaults';
import JSZip from 'jszip';
import {
  MAX_SESSION_FILE_BYTES,
  MAX_SINGLE_FILE_BYTES,
  compressImageIfNeeded,
  detectFileKind,
  estimateStorageBytes,
  formatBytes,
  isTextReadable,
  readFileAsText,
  triggerDownload,
} from '../utils/storage';

interface FileVaultProps {
  files: UploadedFile[];
  cvFileId: string | null;
  theme: ThemeAccent;
  onAddFiles: (newFiles: UploadedFile[]) => boolean;
  onDeleteFile: (id: string) => void;
  onSetCvFile: (id: string | null) => void;
  onPromoteToProject: (file: UploadedFile) => void;
  onNotify: (message: string, kind?: 'success' | 'error') => void;
}

const KIND_LABELS: Record<FileKind, string> = {
  image: 'Gambar',
  pdf: 'PDF',
  document: 'Dokumen',
  archive: 'Arsip',
  other: 'Lainnya',
};

function renderFileIcon(kind: FileKind) {
  switch (kind) {
    case 'image':
      return <FileImage className="w-5 h-5 text-zinc-300" />;
    case 'pdf':
      return <FileType2 className="w-5 h-5 text-zinc-300" />;
    case 'archive':
      return <FileArchive className="w-5 h-5 text-zinc-300" />;
    default:
      return <FileText className="w-5 h-5 text-zinc-300" />;
  }
}

export function FileVault({
  files,
  cvFileId,
  theme,
  onAddFiles,
  onDeleteFile,
  onSetCvFile,
  onPromoteToProject,
  onNotify,
}: FileVaultProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [filterKind, setFilterKind] = useState<'all' | FileKind>('all');
  const [query, setQuery] = useState('');
  const [previewFile, setPreviewFile] = useState<UploadedFile | null>(null);

  const accent = THEME_MAP[theme];

  const storageBytes = useMemo(() => estimateStorageBytes(), [files]);

  const filteredFiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files.filter((file) => {
      if (filterKind !== 'all' && file.kind !== filterKind) return false;
      if (q && !file.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [files, filterKind, query]);

  const processFiles = async (selected: FileList | null) => {
    if (!selected || selected.length === 0) return;
    const fileArray = Array.from(selected);
    if (inputRef.current) inputRef.current.value = '';
    setUploading(true);

    try {
      const prepared: UploadedFile[] = [];
      let sessionOnlyCount = 0;

      for (const file of fileArray) {
        if (file.size > MAX_SESSION_FILE_BYTES) {
          onNotify(
            `Berkas "${file.name}" (${formatBytes(file.size)}) melebihi batas maksimal 500 MB.`,
            'error'
          );
          continue;
        }

        const kind = detectFileKind(file.name, file.type);
        const lower = file.name.toLowerCase();
        const isZip = lower.endsWith('.zip');
        let dataUrl = '';
        let approxSize = file.size;
        let textPreview: string | undefined;

        if (isZip) {
          if (file.size <= 50 * 1024 * 1024) {
            try {
              const zip = await JSZip.loadAsync(await file.arrayBuffer());
              const names = Object.values(zip.files)
                .filter((e) => !e.dir && !e.name.includes('__MACOSX/'))
                .map((e) => e.name);
              textPreview = `Isi arsip ZIP (${names.length} file):\n` + names.slice(0, 120).join('\n');
            } catch {
              textPreview = 'Tidak dapat membaca daftar isi arsip ZIP ini.';
            }
          } else {
            textPreview = `Arsip ZIP besar (${formatBytes(file.size)}) aktif di sesi ini dan siap diunduh atau dibuka di Studio 3D.`;
          }
        }

        if (file.size > MAX_SINGLE_FILE_BYTES) {
          // Read large files (up to 500 MB) in session memory via object URL without blowing localStorage quota
          dataUrl = URL.createObjectURL(file);
          sessionOnlyCount++;
        } else if (kind === 'image') {
          try {
            const result = await compressImageIfNeeded(file);
            dataUrl = result.dataUrl;
            approxSize = result.approxSize;
          } catch {
            // Fallback to object URL if image format (e.g. TGA/DDS/RAW) cannot be decoded by canvas
            dataUrl = URL.createObjectURL(file);
            sessionOnlyCount++;
          }
        } else {
          const reader = new FileReader();
          dataUrl = await new Promise<string>((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(new Error(`Gagal membaca berkas "${file.name}".`));
            reader.readAsDataURL(file);
          });
          if (!textPreview && isTextReadable(file.name, file.type)) {
            try {
              textPreview = await readFileAsText(file);
            } catch {
              textPreview = undefined;
            }
          }
        }

        prepared.push({
          id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: approxSize,
          kind,
          uploadedAt: new Date().toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
          dataUrl,
          textPreview,
        });
      }

      if (prepared.length > 0) {
        const persisted = onAddFiles(prepared);
        if (persisted) {
          if (sessionOnlyCount > 0) {
            onNotify(
              `${prepared.length} berkas dimuat (${sessionOnlyCount} file besar > 2.8 MB aktif selama sesi ini).`
            );
          } else {
            onNotify(
              prepared.length === 1
                ? `"${prepared[0].name}" berhasil diunggah.`
                : `${prepared.length} berkas berhasil diunggah.`
            );
          }
        } else {
          onNotify(
            `${prepared.length} berkas berhasil dimuat di sesi ini (penyimpanan browser penuh untuk simpan permanen).`
          );
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Terjadi kendala saat membaca berkas yang dipilih.';
      onNotify(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void processFiles(e.dataTransfer.files);
  };

  return (
    <section className="space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-800/80 pb-6">
        <div className="max-w-xl">
          <h2 className="font-serif text-3xl md:text-4xl font-medium tracking-tight text-zinc-50">
            Berkas &amp; Unggahan
          </h2>
          <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
            Unggah gambar, PDF, dokumen, atau arsip langsung dari perangkat. Semua berkas tersimpan otomatis di browser dan siap dipakai untuk CV maupun portofolio.
          </p>
        </div>
        <div className="text-xs text-zinc-400 font-mono tabular-nums whitespace-nowrap shrink-0">
          {files.length} berkas · {formatBytes(storageBytes)} terpakai
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border border-dashed p-10 text-center transition-colors ${
          dragging
            ? 'border-zinc-300 bg-zinc-900/90'
            : 'border-zinc-800 bg-[#141416] hover:border-zinc-600'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          onChange={(e) => void processFiles(e.target.files)}
          className="sr-only"
        />
        <div className="mx-auto w-12 h-12 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mb-4">
          <Upload className="w-5 h-5 text-zinc-200" />
        </div>
        <h3 className="text-base font-semibold text-zinc-100">
          {uploading ? 'Memproses berkas...' : 'Tarik berkas ke sini atau pilih dari perangkat'}
        </h3>
        <p className="text-xs text-zinc-400 mt-1.5">
          Mendukung ZIP, PNG, JPG, WebP, PDF, dokumen, serta model 3D (XPS, FBX, GLB, OBJ, STL, PLY) hingga <span className="text-zinc-200 font-medium">500 MB</span>
        </p>
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className={`mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${accent.button}`}
        >
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Mengunggah...' : 'Pilih Berkas'}</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#141416] rounded-lg border border-zinc-800/80">
          {(['all', 'image', 'pdf', 'document', 'archive'] as const).map((kind) => {
            const active = filterKind === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => setFilterKind(kind)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {kind === 'all' ? 'Semua' : KIND_LABELS[kind]}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama berkas..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-[#141416] border border-zinc-800 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-zinc-500"
          />
        </div>
      </div>

      {/* File List */}
      {filteredFiles.length === 0 ? (
        <div className="rounded-2xl border border-zinc-800/70 bg-[#141416]/50 px-6 py-16 text-center">
          <p className="text-sm font-medium text-zinc-200">
            {files.length === 0
              ? 'Belum ada berkas yang diunggah.'
              : 'Tidak ada berkas yang cocok dengan pencarian.'}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {files.length === 0
              ? 'Klik tombol Pilih Berkas di atas untuk mengunggah dokumen pertama Anda.'
              : 'Ubah kata kunci pencarian atau pilih kategori lain.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredFiles.map((file) => {
            const isCv = cvFileId === file.id;
            return (
              <article
                key={file.id}
                className="flex flex-col rounded-2xl bg-[#141416] border border-zinc-800/80 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setPreviewFile(file)}
                  className="relative aspect-[4/3] w-full bg-zinc-900 overflow-hidden text-left group"
                >
                  {file.kind === 'image' ? (
                    <img
                      src={file.dataUrl}
                      alt={file.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-6">
                      <div className="w-12 h-12 rounded-xl bg-zinc-800/80 flex items-center justify-center">
                        {renderFileIcon(file.kind)}
                      </div>
                      <span className="text-xs text-zinc-400 font-mono truncate max-w-full">
                        {KIND_LABELS[file.kind]}
                      </span>
                    </div>
                  )}
                </button>

                <div className="p-5 flex-1 flex flex-col gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-zinc-100 truncate" title={file.name}>
                      {file.name}
                    </h3>
                    <div className="mt-1 flex items-center gap-2 text-xs text-zinc-400 tabular-nums">
                      <span>{KIND_LABELS[file.kind]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatBytes(file.size)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{file.uploadedAt}</span>
                    </div>
                    {isCv && (
                      <p className={`mt-2 text-xs font-medium flex items-center gap-1.5 ${accent.text}`}>
                        <Check className="w-3.5 h-3.5" />
                        <span>Terpasang sebagai CV Utama</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-auto pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewFile(file)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                        title="Pratinjau"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => triggerDownload(file.dataUrl, file.name)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                        title="Unduh"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPromoteToProject(file)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
                        title="Jadikan Proyek Portofolio"
                      >
                        <FolderPlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteFile(file.id)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 transition-colors"
                        title="Hapus Berkas"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {(file.kind === 'pdf' || file.kind === 'document') && (
                      <button
                        type="button"
                        onClick={() => onSetCvFile(isCv ? null : file.id)}
                        className={`text-xs font-medium px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                          isCv
                            ? 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                            : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                        }`}
                      >
                        {isCv ? 'Lepas CV' : 'Jadikan CV'}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Preview Modal */}
      {previewFile && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewFile(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-[#141416] border border-zinc-800 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-800">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-zinc-100 truncate">
                  {previewFile.name}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                  {KIND_LABELS[previewFile.kind]} · {formatBytes(previewFile.size)} · {previewFile.uploadedAt}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerDownload(previewFile.dataUrl, previewFile.name)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                  aria-label="Tutup pratinjau"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-5 bg-[#0A0A0B]">
              {previewFile.kind === 'image' && (
                <img
                  src={previewFile.dataUrl}
                  alt={previewFile.name}
                  referrerPolicy="no-referrer"
                  className="max-h-[68vh] mx-auto rounded-lg object-contain"
                />
              )}

              {previewFile.kind === 'pdf' &&
                (previewFile.dataUrl.startsWith('data:application/pdf') ||
                previewFile.dataUrl.startsWith('blob:') ? (
                  <iframe
                    src={previewFile.dataUrl}
                    title={previewFile.name}
                    className="w-full h-[68vh] rounded-lg border border-zinc-800 bg-white"
                  />
                ) : (
                  <div className="py-12 text-center text-xs text-zinc-400">
                    Pratinjau PDF diblokir karena sumber berkas bukan format PDF yang aman.
                  </div>
                ))}

              {previewFile.kind !== 'image' &&
                previewFile.kind !== 'pdf' &&
                previewFile.textPreview !== undefined && (
                  <pre className="text-xs font-mono text-zinc-200 whitespace-pre-wrap leading-relaxed p-4 rounded-xl bg-[#141416] border border-zinc-800 overflow-x-auto">
                    {previewFile.textPreview}
                  </pre>
                )}

              {previewFile.kind !== 'image' &&
                previewFile.kind !== 'pdf' &&
                previewFile.textPreview === undefined && (
                  <div className="py-16 text-center space-y-4">
                    <div className="mx-auto w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center">
                      {renderFileIcon(previewFile.kind)}
                    </div>
                    <p className="text-sm text-zinc-300">
                      Pratinjau langsung tidak tersedia untuk format ini.
                    </p>
                    <button
                      type="button"
                      onClick={() => triggerDownload(previewFile.dataUrl, previewFile.name)}
                      className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium ${accent.button}`}
                    >
                      <Download className="w-4 h-4" />
                      <span>Unduh Berkas</span>
                    </button>
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
