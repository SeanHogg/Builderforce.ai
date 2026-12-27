#!/usr/bin/env node
/**
 * No browser-native dialogs.
 *
 * `window.confirm`, `window.prompt` and `window.alert` cannot be styled, cannot
 * be translated past their one string, block the whole page, and inside an
 * embedded webview may not open at all — so a destructive action behind one is
 * either dismissed by reflex or never confirmed. The app has its own doors:
 * `useConfirm()` (the one modal, reserved for destructive approvals),
 * `useToast()` for a result, and `InlineNameForm` where a prompt asked for a
 * name. The rule was stated in four comments and enforced nowhere; nine call
 * sites had slipped past it. This is a ZERO baseline, not a ratchet: the last
 * site was migrated on 2026-09-06 and none may return.
 */
import { checkOne } from './fileRules.mjs';
checkOne('check:native-dialogs');
