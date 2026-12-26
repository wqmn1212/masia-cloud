// PDF 읽는 도구(pdfjs)는 PDF 를 여는 화면에서만 받는다
let pdfjsPromise = null;
export const loadPdfjs = () => {
  // legacy 빌드: 오래된 휴대폰 브라우저(Safari 16 등)에서도 열리게. 4.2.67 미만은 악성 PDF 코드 실행 취약점(CVE-2024-4367)이 있다
  pdfjsPromise ||= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]).then(([lib, worker]) => {
    lib.GlobalWorkerOptions.workerSrc = worker.default;
    return lib;
  });
  return pdfjsPromise;
};
