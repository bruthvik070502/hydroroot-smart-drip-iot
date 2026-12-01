import React, { useEffect } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import { Button } from './Primitives';

export function Modal({
  isOpen,
  onClose,
  title,
  size = 'md',
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const maxW = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl' }[size];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F1916]/45 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxW} max-h-[90vh] overflow-y-auto rounded-2xl border border-[#E6DCD0] bg-[#FFFDFA] text-[#1F1916] shadow-2xl page-enter`}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#EFE6DA] px-6 py-4">
          <h2 className="text-lg font-bold text-[#1F1916]">{title}</h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6E635B] hover:bg-[#F3ECE2] hover:text-[#1F1916]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = 'Confirm',
  loading = false,
  danger = true,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmText?: string;
  loading?: boolean;
  danger?: boolean;
}) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      <div className="flex items-start gap-3">
        <div className={`rounded-xl p-2.5 ${danger ? 'bg-rose-100 text-rose-700' : 'bg-[#F9EAE5] text-[#C2593F]'}`}>
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="text-sm text-[#4A403A] leading-relaxed">{description}</p>
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="outline" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmText}
        </Button>
      </div>
    </Modal>
  );
}
