// Client-only: renders PDF pages to upload-ready image blobs via pdf.js.
// Shared by vision-test and case-note PDF uploads so page rendering stays identical.
const MAX_PDF_PAGES = 10;

export async function renderPdfPages(
  pdfFile: File,
  onProgress: (done: number, total: number) => void
): Promise<{ blob: Blob; preview: string }[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const data = new Uint8Array(await pdfFile.arrayBuffer());
  const pdf = await pdfjs.getDocument({ data }).promise;
  if (pdf.numPages > MAX_PDF_PAGES) {
    throw new Error(`PDF has ${pdf.numPages} pages. Import up to ${MAX_PDF_PAGES} pages at a time.`);
  }
  const pages: { blob: Blob; preview: string }[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(`Could not render page ${i}`))), "image/png")
    );
    pages.push({ blob, preview: URL.createObjectURL(blob) });
    onProgress(i, pdf.numPages);
  }
  await pdf.destroy();
  return pages;
}
