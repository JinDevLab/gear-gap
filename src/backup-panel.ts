import { exportBackup, importBackup } from './backup';
import { safeLocalStorage } from './storage';

const NOTE = `<div><b></b><span></span><button class="backup-undo">되돌리기</button></div>
  <button class="backup-close" aria-label="안내 닫기" title="닫기"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg></button>`;

function download(text: string) {
  const now = new Date();
  const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = `gear-gap-${date}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/**
 * 기록 내보내기와 불러오기 버튼, 결과 안내를 맡는다. 첫 화면과 연습 화면에 하나씩 있다.
 * swap은 열린 곡을 닫고 기록을 바꾼 뒤 다시 연다. 열어 둔 채 바꾸면 그 곡이 예전 기록을 다시 저장한다.
 */
export function createBackupPanel(swap: (change: () => void) => void) {
  const store = safeLocalStorage();
  const notes = document.querySelectorAll<HTMLElement>('.backup-note');
  const picker = document.createElement('input');
  picker.type = 'file';
  picker.accept = '.json,application/json';
  let undo: (() => void) | null = null;

  function show(title: string, detail = '') {
    for (const note of notes) {
      note.hidden = !title;
      note.querySelector('b')!.textContent = title;
      note.querySelector('span')!.textContent = detail;
      note.querySelector<HTMLElement>('.backup-undo')!.hidden = !undo;
    }
  }

  function clear() {
    undo = null;
    show('');
  }

  async function load(file: File) {
    const text = await file.text().catch(() => '');
    let result: ReturnType<typeof importBackup> = 'failed';
    swap(() => (result = importBackup(store, text)));
    // swap 안에서 바뀐 값을 타입 검사가 모른다.
    const merged = result as ReturnType<typeof importBackup>;
    undo = null;
    if (merged === 'invalid') show('Gear Gap에서 내보낸 파일이 아니야', '내보내기로 받은 json 파일을 골라줘');
    else if (merged === 'failed') show('불러오지 못했어', '브라우저 저장 공간이 모자라거나 막혀 있어. 기록은 그대로야');
    else {
      undo = merged.undo;
      const parts = [merged.added && `새 곡 ${merged.added}개를 더했어`, merged.replaced && `겹치는 곡 ${merged.replaced}개는 파일 쪽으로 바꿨어`].filter(Boolean);
      show('불러왔어', parts.join('. '));
    }
  }

  for (const note of notes) {
    note.innerHTML = NOTE;
    note.querySelector('.backup-close')!.addEventListener('click', clear);
    note.querySelector('.backup-undo')!.addEventListener('click', () => {
      const restore = undo;
      if (!restore) return;
      swap(restore);
      undo = null;
      show('불러오기 전으로 되돌렸어');
    });
  }
  for (const button of document.querySelectorAll('.backup-import')) button.addEventListener('click', () => picker.click());
  document.querySelector('.backup-export')!.addEventListener('click', () => download(exportBackup(store)));
  picker.addEventListener('change', () => {
    const file = picker.files?.[0];
    // 같은 파일을 다시 골라도 알 수 있게 비운다.
    if (file) void load(file).finally(() => (picker.value = ''));
  });

  return { clear };
}
