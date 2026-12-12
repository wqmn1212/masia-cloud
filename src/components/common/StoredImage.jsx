import React, { useEffect, useState } from 'react';
import { isPublicUrl, storedFileUrl } from '@/lib/storedFile';

// 예전 공개 주소든 비공개 파일 URI든 그대로 받아 이미지로 보여준다.
// 비공개면 1시간짜리 서명 주소를 만들어 쓴다.
export default function StoredImage({ value, alt = '', ...rest }) {
  const [src, setSrc] = useState(isPublicUrl(value) ? value : '');
  useEffect(() => {
    let alive = true;
    if (!value || isPublicUrl(value)) { setSrc(value || ''); return undefined; }
    storedFileUrl(value, 3600).then((u) => { if (alive) setSrc(u); }).catch(() => { if (alive) setSrc(''); });
    return () => { alive = false; };
  }, [value]);
  if (!src) return <div aria-label={alt} className={rest.className} />;
  return <img src={src} alt={alt} {...rest} />;
}
