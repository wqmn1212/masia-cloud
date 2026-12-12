// 서버 함수의 예상하지 못한 오류 응답. 우리가 일부러 던진 한국어·중국어 안내 문구는 그대로 보여 주고,
// 라이브러리·플랫폼 내부 오류 문구(경로·쿼리·스택이 섞일 수 있음)는 로그에만 남기고 일반 문구로 바꾼다.
const FRIENDLY = /[가-힣一-鿿]/;
export function serverError(error: unknown, status = 500) {
  const message = String((error as any)?.message ?? error ?? '');
  console.error('[server-error]', message, (error as any)?.stack || '');
  return Response.json({ error: FRIENDLY.test(message) ? message : '처리 중 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요' }, { status });
}
