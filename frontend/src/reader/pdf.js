import { getDocument, GlobalWorkerOptions, PDFDataRangeTransport } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export async function openPdf(source, fail) {
  const { signal, read, size } = source
  const initial = await read(0, Math.min(size, 65536))
  const transport = new PDFDataRangeTransport(size, initial, true)
  transport.requestDataRange = (begin, end) => {
    read(begin, end).then(bytes => {
      if (!signal.aborted) transport.onDataRange(begin, bytes)
    }).catch(fail)
  }
  const task = getDocument({
    range: transport, disableAutoFetch: true, disableStream: true,
    useWasm: false, stopAtErrors: true,
  })
  signal.addEventListener('abort', () => { void task.destroy() }, { once: true })
  const pdf = await task.promise
  return { type: 'pdf', count: pdf.numPages, load: index => pdf.getPage(index + 1), release: page => page.cleanup() }
}
