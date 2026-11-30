/** Brazilian identifiers: phone (E.164), CPF, CEP. */

/** Normalizes a Brazilian mobile number to E.164 (+55DD9XXXXXXXX). Returns null if invalid. */
export function normalizeBrMobile(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length === 13) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length !== 11) return null;
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99 || digits[2] !== '9') return null;
  return `+55${digits}`;
}

/** "+5511987654321" → "(11) 98765-4321" */
export function formatBrPhone(e164: string): string {
  const d = e164.replace(/^\+55/, '');
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : e164;
}

/** For logs: "+55 11 9****-4321" */
export function maskPhoneForLog(e164: string): string {
  const d = e164.replace(/^\+55/, '');
  return d.length === 11 ? `+55 ${d.slice(0, 2)} ${d[2]}****-${d.slice(7)}` : '***';
}

export function isValidCpf(input: string): boolean {
  const cpf = input.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digits = cpf.split('').map(Number);
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += (digits[i] ?? 0) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return check(9) === digits[9] && check(10) === digits[10];
}

export function isValidCep(input: string): boolean {
  return /^\d{5}-?\d{3}$/.test(input.trim());
}
