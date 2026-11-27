import { TestBed } from '@angular/core/testing';
import { FileDownloadService, REVOKE_DELAY_MS } from './file-download.service';

describe('FileDownloadService', () => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  let createUrl: ReturnType<typeof vi.fn<(blob: Blob) => string>>;
  let revokeUrl: ReturnType<typeof vi.fn<(url: string) => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    createUrl = vi.fn<(blob: Blob) => string>(() => 'blob:fake');
    revokeUrl = vi.fn<(url: string) => void>();
    URL.createObjectURL = createUrl;
    URL.revokeObjectURL = revokeUrl;
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('clicks a temporary link to a blob URL and cleans up', async () => {
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    TestBed.inject(FileDownloadService).downloadText('report.md', '# Hi');

    const clicked = click.mock.contexts[0] as HTMLAnchorElement;
    const blob = createUrl.mock.calls[0][0];
    expect(await blob.text()).toBe('# Hi');
    expect(blob.type).toBe('text/markdown;charset=utf-8');
    expect(clicked.download).toBe('report.md');
    expect(clicked.href).toBe('blob:fake');
    expect(document.body.contains(clicked)).toBe(false);

    vi.advanceTimersByTime(REVOKE_DELAY_MS - 1);
    expect(revokeUrl).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revokeUrl).toHaveBeenCalledWith('blob:fake');
  });
});
