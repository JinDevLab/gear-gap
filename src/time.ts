/** 71.25 → "1:11", 소수 첫째 자리까지면 "1:11.2" */
export function formatTime(seconds: number, withTenths = false): string {
  // 부동소수점 오차로 1:10.0이 1:09.9가 되지 않게 아주 작은 값을 더한다.
  const tenths = Math.floor(Math.max(0, seconds) * 10 + 1e-6);
  const whole = Math.floor(tenths / 10);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor(whole / 60) % 60;
  const rest = String(whole % 60).padStart(2, '0');
  const head = hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}` : String(minutes);
  return `${head}:${rest}${withTenths ? `.${tenths % 10}` : ''}`;
}
