import { DOCUMENT, inject, Injectable } from '@angular/core';

/** Delay before the blob URL is released; some browsers drop downloads revoked immediately. */
export const REVOKE_DELAY_MS = 1000;

/** Lets the browser save generated text as a file. */
@Injectable({ providedIn: 'root' })
export class FileDownloadService {
  private readonly document = inject(DOCUMENT);

  downloadText(fileName: string, content: string, mimeType = 'text/markdown;charset=utf-8'): void {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    this.document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
    }
  }
}
