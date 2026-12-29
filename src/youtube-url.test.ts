import { expect, test } from 'vitest';
import { parseVideoId } from './youtube-url';

const ID = 'M7lc1UVf-VE';

test.each([
  `https://www.youtube.com/watch?v=${ID}`,
  `https://www.youtube.com/watch?list=PL123&v=${ID}&t=30s`,
  `https://youtu.be/${ID}?si=abc`,
  `youtu.be/${ID}`,
  `  m.youtube.com/watch?v=${ID}  `,
  `https://music.youtube.com/watch?v=${ID}`,
  `https://www.youtube.com/shorts/${ID}`,
  `https://www.youtube.com/live/${ID}?feature=share`,
  `https://www.youtube.com/embed/${ID}`,
])('영상 ID를 꺼낸다: %s', (link) => {
  expect(parseVideoId(link)).toBe(ID);
});

test.each([
  '',
  '기타 연습',
  'https://www.youtube.com/',
  'https://www.youtube.com/@channel',
  'https://www.youtube.com/watch?v=short',
  `https://example.com/watch?v=${ID}`,
  `https://youtube.com.example.com/watch?v=${ID}`,
  `javascript:alert('${ID}')`,
])('영상 링크가 아니면 거절한다: %s', (link) => {
  expect(parseVideoId(link)).toBeNull();
});
