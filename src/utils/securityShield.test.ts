import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isEditableOrExplicitCopyTarget,
  shouldBlockClipboardEvent,
  shouldBlockInspectShortcut,
} from './securityShield';

test('isEditableOrExplicitCopyTarget allows inputs, textareas, contentEditable, and data-allow-copy', () => {
  assert.equal(isEditableOrExplicitCopyTarget('INPUT', false, null), true);
  assert.equal(isEditableOrExplicitCopyTarget('textarea', false, null), true);
  assert.equal(isEditableOrExplicitCopyTarget('DIV', true, null), true);
  assert.equal(isEditableOrExplicitCopyTarget('PRE', false, 'true'), true);
  assert.equal(isEditableOrExplicitCopyTarget('PRE', false, null), false);
  assert.equal(isEditableOrExplicitCopyTarget('P', false, null), false);
});

test('shouldBlockClipboardEvent blocks non-owner copying on static/code elements but preserves forms and admin', () => {
  assert.equal(
    shouldBlockClipboardEvent({ tagName: 'PRE', isContentEditable: false, allowCopyAttr: null, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockClipboardEvent({ tagName: 'DIV', isContentEditable: false, allowCopyAttr: null, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockClipboardEvent({ tagName: 'INPUT', isContentEditable: false, allowCopyAttr: null, isOwner: false }),
    false
  );
  assert.equal(
    shouldBlockClipboardEvent({ tagName: 'TEXTAREA', isContentEditable: false, allowCopyAttr: 'true', isOwner: false }),
    false
  );
  assert.equal(
    shouldBlockClipboardEvent({ tagName: 'PRE', isContentEditable: false, allowCopyAttr: null, isOwner: true }),
    false
  );
});

test('shouldBlockInspectShortcut blocks DevTools and view-source shortcuts for visitors', () => {
  assert.equal(
    shouldBlockInspectShortcut({ key: 'F12', ctrlKey: false, metaKey: false, shiftKey: false, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockInspectShortcut({ key: 'I', ctrlKey: true, metaKey: false, shiftKey: true, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockInspectShortcut({ key: 'J', ctrlKey: false, metaKey: true, shiftKey: true, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockInspectShortcut({ key: 'u', ctrlKey: true, metaKey: false, shiftKey: false, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockInspectShortcut({ key: 's', ctrlKey: true, metaKey: false, shiftKey: false, isOwner: false }),
    true
  );
  assert.equal(
    shouldBlockInspectShortcut({ key: 'F12', ctrlKey: false, metaKey: false, shiftKey: false, isOwner: true }),
    false
  );
  assert.equal(
    shouldBlockInspectShortcut({ key: 'Enter', ctrlKey: false, metaKey: false, shiftKey: false, isOwner: false }),
    false
  );
});
