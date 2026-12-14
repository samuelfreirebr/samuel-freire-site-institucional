/* Mostra um PDF (ou imagem) como páginas empilhadas, uma embaixo da outra,
   para rolar a página inteira e circular qualquer ponto. Usa o pdf.js (Mozilla,
   licença Apache 2.0) guardado em /js/pdfjs, sem depender de site de fora. */
export async function mostrarPdf(caixa, url, ehImagem) {
  caixa.replaceChildren();
  if (ehImagem) { const i = new Image(); i.src = url; i.alt = ''; caixa.append(i); return; }
  caixa.dataset.estado = 'lendo';
  try {
    const pdfjs = await import('/js/pdfjs/pdf.min.js?v=4.10.38');
    pdfjs.GlobalWorkerOptions.workerSrc = '/js/pdfjs/pdf.worker.min.js?v=4.10.38';
    const doc = await pdfjs.getDocument({ url, withCredentials: true }).promise;
    const dpr = Math.min(2, devicePixelRatio || 1);
    for (let n = 1; n <= doc.numPages; n++) {
      const pag = await doc.getPage(n);
      const base = pag.getViewport({ scale: 1 });
      const vp = pag.getViewport({ scale: Math.max(1, (caixa.clientWidth || 800) / base.width) * dpr });
      const c = document.createElement('canvas');
      c.width = vp.width; c.height = vp.height; c.setAttribute('aria-label', `Página ${n} de ${doc.numPages}`);
      caixa.append(c);
      await pag.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    }
    delete caixa.dataset.estado;
  } catch { caixa.dataset.estado = 'erro'; caixa.textContent = 'Não deu para mostrar o arquivo aqui. Use "Abrir em outra aba".'; }
}
