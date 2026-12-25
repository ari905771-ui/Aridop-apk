export interface ClipboardGuardParams {
  tagName?: string | null;
  isContentEditable?: boolean;
  allowCopyAttr?: string | null;
  isOwner: boolean;
}

export interface ShortcutGuardParams {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  isOwner: boolean;
}

export function isEditableOrExplicitCopyTarget(
  tagName?: string | null,
  isContentEditable?: boolean,
  allowCopyAttr?: string | null
): boolean {
  if (allowCopyAttr === 'true') return true;
  if (isContentEditable) return true;
  const tag = (tagName ?? '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

export function shouldBlockClipboardEvent(params: ClipboardGuardParams): boolean {
  if (params.isOwner) return false;
  return !isEditableOrExplicitCopyTarget(
    params.tagName,
    params.isContentEditable,
    params.allowCopyAttr
  );
}

export function shouldBlockInspectShortcut(params: ShortcutGuardParams): boolean {
  if (params.isOwner) return false;
  const key = params.key.toLowerCase();
  const mod = params.ctrlKey || params.metaKey;

  if (key === 'f12') return true;
  if (mod && params.shiftKey && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) {
    return true;
  }
  if (mod && (key === 'u' || key === 's')) {
    return true;
  }
  return false;
}

function extractElementGuardInfo(target: EventTarget | null): {
  tagName: string | null;
  isContentEditable: boolean;
  allowCopyAttr: string | null;
  isCodeSurface: boolean;
} {
  if (!target || typeof Element === 'undefined' || !(target instanceof Element)) {
    return {
      tagName: null,
      isContentEditable: false,
      allowCopyAttr: null,
      isCodeSurface: false,
    };
  }

  const allowEl = target.closest('[data-allow-copy="true"], [data-allow-select="true"]');
  const editableEl = target.closest('input, textarea, [contenteditable="true"]');
  const codeEl = target.closest('pre, code, [data-protected-code="true"]');

  return {
    tagName: editableEl ? editableEl.tagName : target.tagName,
    isContentEditable:
      editableEl instanceof HTMLElement ? editableEl.isContentEditable : false,
    allowCopyAttr: allowEl ? 'true' : null,
    isCodeSurface: Boolean(codeEl),
  };
}

export function installSecurityShield(isOwner: boolean): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  const onContextMenu = (event: MouseEvent) => {
    const info = extractElementGuardInfo(event.target);
    if (
      shouldBlockClipboardEvent({
        tagName: info.tagName,
        isContentEditable: info.isContentEditable,
        allowCopyAttr: info.allowCopyAttr,
        isOwner,
      })
    ) {
      event.preventDefault();
    }
  };

  const onCopyOrCut = (event: ClipboardEvent) => {
    const info = extractElementGuardInfo(event.target);
    if (
      shouldBlockClipboardEvent({
        tagName: info.tagName,
        isContentEditable: info.isContentEditable,
        allowCopyAttr: info.allowCopyAttr,
        isOwner,
      })
    ) {
      event.preventDefault();
      if (event.clipboardData) {
        event.clipboardData.setData('text/plain', '');
      }
    }
  };

  const onSelectStart = (event: Event) => {
    const info = extractElementGuardInfo(event.target);
    if (
      shouldBlockClipboardEvent({
        tagName: info.tagName,
        isContentEditable: info.isContentEditable,
        allowCopyAttr: info.allowCopyAttr,
        isOwner,
      })
    ) {
      event.preventDefault();
    }
  };

  const onDragStart = (event: DragEvent) => {
    const info = extractElementGuardInfo(event.target);
    if (
      info.isCodeSurface ||
      shouldBlockClipboardEvent({
        tagName: info.tagName,
        isContentEditable: info.isContentEditable,
        allowCopyAttr: info.allowCopyAttr,
        isOwner,
      })
    ) {
      event.preventDefault();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      shouldBlockInspectShortcut({
        key: event.key,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        isOwner,
      })
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && (key === 'c' || key === 'x' || key === 'a')) {
      const info = extractElementGuardInfo(event.target);
      if (
        shouldBlockClipboardEvent({
          tagName: info.tagName,
          isContentEditable: info.isContentEditable,
          allowCopyAttr: info.allowCopyAttr,
          isOwner,
        })
      ) {
        event.preventDefault();
      }
    }
  };

  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('copy', onCopyOrCut, true);
  document.addEventListener('cut', onCopyOrCut, true);
  document.addEventListener('selectstart', onSelectStart, true);
  document.addEventListener('dragstart', onDragStart, true);
  window.addEventListener('keydown', onKeyDown, true);

  return () => {
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('copy', onCopyOrCut, true);
    document.removeEventListener('cut', onCopyOrCut, true);
    document.removeEventListener('selectstart', onSelectStart, true);
    document.removeEventListener('dragstart', onDragStart, true);
    window.removeEventListener('keydown', onKeyDown, true);
  };
}
