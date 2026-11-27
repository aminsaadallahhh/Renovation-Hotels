'use client';
import type { ReactNode } from 'react';
import { Button } from './ui/button';
import { Dialog, DialogActions } from './ui/dialog';
import { t } from '@/lib/i18n';

export function Confirm({ open, onClose, onConfirm, title, text, okLabel, danger = true, pending, children }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; text?: ReactNode; okLabel?: string; danger?: boolean; pending?: boolean; children?: ReactNode;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      {text ? <p>{text}</p> : null}
      {children}
      <DialogActions>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} disabled={pending}>{okLabel || t('common.confirm')}</Button>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
      </DialogActions>
    </Dialog>
  );
}
