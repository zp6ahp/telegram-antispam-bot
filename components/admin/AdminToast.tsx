'use client';
import type { AsbToastData } from '@/types/ui.ts';

export interface AdminToastProps {
  toast: AsbToastData | null;
}

export default function AdminToast({ toast }: AdminToastProps) {
  if (!toast) return null;
  return (
    <div className={`toast toast-${toast.kind}`} role="status">
      {toast.message}
    </div>
  );
}
